import { after } from 'next/server';
import { encounterByToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { addEvent, insertSource, putBlob, raiseAlert } from '@/lib/repo';
import { DRUGS, matchUrgent } from '@/lib/data';
import { processAnswerText } from '@/lib/speech/answer';
import { transcribeLocal, translateClipInBackground, type SpeechLang } from '@/lib/speech/asr';
import { cleanSpokenTranscript, extractLearnedDictionaryTerms } from '@/lib/speech/flow-edit';
import { ProviderError } from '@/lib/pipeline/errors';
import { HttpError, json, readJson, route } from '@/lib/http';
import type { Source } from '@/lib/types';

export const maxDuration = 120;
const AUDIO_TYPES = /^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac)/;
const MAX_AUDIO = 4_000_000;

/**
 * Patient answer: typed (JSON {text, question_id?, supersedes_id?}) or voice (multipart: audio,
 * question_id?, supersedes_id?, duration_ms?, language?). Everything is stored first; the
 * urgent-word check is deterministic and runs before any model call. Voice: the original clip is
 * always kept, even when transcription fails, and English translation runs asynchronously so
 * patient read-back returns quickly.
 */
export const POST = route(async (req: Request, ctx: { params: Promise<{ token: string }> }) => {
  const enc = await encounterByToken((await ctx.params).token);
  const d = await db();
  const isMultipart = (req.headers.get('content-type') ?? '').startsWith('multipart/');
  let text = '';
  let questionIdRaw: string | null = null;
  let supersedesRaw: string | null = null;
  let audio: File | null = null;
  let durationMs: number | null = null;
  let requestedLang: SpeechLang = enc.language ?? 'hi';

  if (isMultipart) {
    const form = await req.formData().catch(() => { throw new HttpError(400, 'Expected an audio upload.'); });
    const f = form.get('audio');
    if (!(f instanceof File) || f.size === 0) throw new HttpError(400, 'No audio received. Please try again or type your answer.');
    if (!AUDIO_TYPES.test(f.type)) throw new HttpError(415, `Unsupported audio type ${f.type || '(none)'}.`);
    if (f.size > MAX_AUDIO) throw new HttpError(413, 'Recording too long. Please keep it under 25 seconds.');
    audio = f;
    questionIdRaw = (form.get('question_id') as string) || null;
    supersedesRaw = (form.get('supersedes_id') as string) || null;
    durationMs = Number(form.get('duration_ms')) || null;
    const rawLang = (form.get('language') as string) || enc.language;
    if (rawLang === 'en' || rawLang === 'hinglish' || rawLang === 'hi') requestedLang = rawLang;
  } else {
    const b = await readJson<{ text?: string; question_id?: string | null; supersedes_id?: string | null }>(req);
    text = (b.text ?? '').trim();
    if (!text) throw new HttpError(400, 'Please type something first.');
    if (text.length > 2000) throw new HttpError(400, 'That is too long (2000 characters max).');
    questionIdRaw = b.question_id ?? null;
    supersedesRaw = b.supersedes_id ?? null;
  }

  let supersedes: string | null = null;
  if (supersedesRaw) {
    const prev = await d.query<Pick<Source, 'id'>>(`select id from sources where id = $1 and encounter_id = $2 and kind in ('typed','clip')`, [supersedesRaw, enc.id]);
    if (!prev[0]) throw new HttpError(404, 'Unknown answer to correct.');
    supersedes = prev[0].id;
  }
  let questionId: string | null = null;
  let questionCandidate: string | null = null;
  if (questionIdRaw) {
    const qrow = await d.query<{ id: string; candidate_id: string }>('select id, candidate_id from questions where id = $1 and encounter_id = $2', [questionIdRaw, enc.id]);
    if (!qrow[0]) throw new HttpError(404, 'Unknown question.');
    questionId = qrow[0].id;
    questionCandidate = qrow[0].candidate_id;
  }

  let src: Source;
  let asrError: string | null = null;
  let audioBytes: Buffer | null = null;
  let flowMeta: { raw: string; changed: boolean; backtrackDetected: boolean; dictionaryCount: number } | null = null;

  if (audio) {
    audioBytes = Buffer.from(await audio.arrayBuffer());
    const blobId = await putBlob(d, enc.id, audio.type.split(';')[0], audioBytes);
    src = await insertSource(d, {
      encounter_id: enc.id, kind: 'clip', label_prefix: 'q', blob_id: blobId, mime: audio.type,
      mode: 'live', status: 'processing', question_id: questionId, supersedes_id: supersedes, duration_ms: durationMs,
    });

    // Context-aware custom dictionary: documented meds + encounter-scoped active corrections + drug seed list.
    const docNames = (await d.query<{ value: string }>(`select distinct value from facts where encounter_id = $1 and kind = 'med_name' and superseded_by is null`, [enc.id])).map((r) => r.value);
    const priorAnswers = await d.query<Pick<Source, 'id' | 'supersedes_id' | 'typed_text' | 'transcript_hi'>>(
      `select id, supersedes_id, typed_text, transcript_hi from sources where encounter_id = $1 and kind in ('typed','clip') and status = 'done'`, [enc.id],
    );
    const supersededSet = new Set(priorAnswers.map((p) => p.supersedes_id).filter(Boolean) as string[]);
    const learnedTerms: string[] = [];
    for (const s of priorAnswers) {
      if (!s.supersedes_id || supersededSet.has(s.id)) continue; // active confirmed corrections only
      const old = priorAnswers.find((p) => p.id === s.supersedes_id);
      const oldTxt = old ? (old.typed_text ?? old.transcript_hi) : null;
      const newTxt = s.typed_text ?? s.transcript_hi;
      learnedTerms.push(...extractLearnedDictionaryTerms(oldTxt, newTxt));
    }
    const vocab = [...docNames, ...learnedTerms, ...DRUGS.map((x) => x.name)];

    try {
      const r = await transcribeLocal(audioBytes, vocab, { language: requestedLang, questionCandidate, mime: audio.type });
      const rawText = r.hi.text.trim();
      const edited = cleanSpokenTranscript(rawText);
      text = edited.cleaned;
      flowMeta = {
        raw: edited.raw,
        changed: edited.changed,
        backtrackDetected: edited.backtrackDetected,
        dictionaryCount: r.dictionaryCount,
      };
      const alreadyEnglish = requestedLang === 'en' || r.hi.fallback_task === 'translate';
      const stepsWithRaw = {
        ...r.steps,
        asr: {
          ...r.steps.asr,
          ...(edited.changed && rawText ? { raw_transcript: rawText } : {}),
          ...(r.hi.fallback_task ? { fallback_task: r.hi.fallback_task } : {}),
        },
      };
      await d.query(
        `update sources set status = 'done', transcript_hi = $2, transcript_en = $3, translation_by = $4, provider_info = $5, timings = $6, error = $7 where id = $1`,
        [
          src.id,
          text || null,
          alreadyEnglish ? (text || null) : null,
          r.hi.fallback_task === 'translate' ? 'whisper' : null,
          JSON.stringify(stepsWithRaw),
          JSON.stringify({
            asr_ms: r.hi.ms,
            audio_s: r.hi.duration_s,
            language_probability: r.hi.language_probability,
            flow_edited: edited.changed ? 1 : 0,
            backtrack: edited.backtrackDetected ? 1 : 0,
          }),
          text ? null : 'No speech was recognised in this recording.',
        ],
      );
      if (r.hi.fallback_task === 'translate') audioBytes = null;
      if (!text) asrError = 'No speech was recognised. Please speak again or type your answer.';
    } catch (e) {
      asrError = e instanceof ProviderError
        ? `${e.message} Your recording is saved; please type your answer or try again.`
        : 'Speech recognition failed. Your recording is saved; please type your answer.';
      await d.query(`update sources set status = 'failed', error = $2 where id = $1`, [src.id, asrError]);
    }
    await addEvent(d, {
      encounter_id: enc.id, actor: 'patient', role: 'patient',
      type: supersedes ? 'answer_rerecorded' : 'answer_recorded',
      payload: { source_id: src.id, supersedes_id: supersedes, transcribed: !!text, language: requestedLang },
    });
  } else {
    src = await insertSource(d, {
      encounter_id: enc.id, kind: 'typed', label_prefix: 'a', mode: 'manual',
      status: 'done', typed_text: text, question_id: questionId, supersedes_id: supersedes,
    });
    await addEvent(d, {
      encounter_id: enc.id, actor: 'patient', role: 'patient',
      type: supersedes ? 'answer_corrected' : 'answer_typed',
      payload: { source_id: src.id, supersedes_id: supersedes },
    });
  }

  if (questionId && text) await d.query(`update questions set state = 'answered', answer_source_id = $2 where id = $1`, [questionId, src.id]);

  const urgent = matchUrgent(text);
  let paused = false;
  if (urgent) {
    await raiseAlert(enc.id, 'words', urgent.phrase, src.id);
    paused = true;
  }

  if (text) {
    const srcId = src.id;
    const bytesForBg = audioBytes;
    const needBgTranslate = !!bytesForBg && requestedLang !== 'en';
    after(async () => {
      await processAnswerText(srcId);
      if (needBgTranslate && bytesForBg) {
        const tr = await translateClipInBackground(bytesForBg);
        if (tr) {
          const enText = tr.en.text.trim();
          const database = await db();
          await database.query(
            `update sources set transcript_en = $2, translation_by = 'whisper',
               provider_info = coalesce(provider_info, '{}'::jsonb) || $3::jsonb where id = $1`,
            [srcId, enText, JSON.stringify({ translate: tr.step })],
          ).catch(() => {});
          if (!paused) {
            const bgUrgent = matchUrgent(enText);
            if (bgUrgent) await raiseAlert(enc.id, 'words', bgUrgent.phrase, srcId).catch(() => {});
          }
        }
      }
    });
  }

  return json({
    source: { id: src.id, label: src.label, kind: src.kind, text: text || null },
    flow: flowMeta,
    paused,
    error: asrError,
  }, 201);
});
