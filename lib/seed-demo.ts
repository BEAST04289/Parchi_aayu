import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { db } from './db';
import { newKioskToken } from './auth';
import { addEvent, insertSource, putBlob } from './repo';
import { parseDocDate } from './verify/dates';
import { verifyPageItems } from './verify/page';
import { DRUGS } from './data';
import type { OcrPage } from './types';

const LABEL = 'hand-authored fixture (not a provider output)';
const KIND: Record<string, string> = {
  medicine_name: 'med_name', medicine_strength: 'med_strength', medicine_frequency: 'med_frequency', medicine_form: 'med_form',
  allergy_substance: 'allergy', allergy_reaction: 'allergy_reaction',
  lab_name: 'lab_name', lab_value: 'lab_value', lab_unit: 'lab_unit', lab_reference_range: 'lab_range',
};

function readFixtures() {
  const root = process.cwd();
  const packet = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/packet.json'), 'utf8')) as {
    pages: { id: string; page: number; kind: string; clinic: string; date_display: string; title: string; lines: string[] }[];
  };
  const gold = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/gold.json'), 'utf8')) as {
    fields: { source_id: string; field: string; expected_value: string | null; evidence_quote: string }[];
  };
  return { root, packet, gold };
}

/**
 * Idempotently seeds fixture replay rows and the D16 demo encounter (Ramesh, 52) so `/demo` works
 * immediately after `docker compose up` with an empty volume and zero external setup.
 * Note: uses alias `D16` (or `DEMO_ENCOUNTER_ALIAS`) only when `/demo` or `/` is accessed, keeping
 * `createEncounter()`'s `D1` sequence intact if `tests/e2e/gate.ts` runs against a fresh DB.
 */
export async function ensureDemoEncounter(): Promise<string> {
  const alias = process.env.DEMO_ENCOUNTER_ALIAS || 'D16';
  const d = await db();
  const existing = await d.query<{ id: string }>('select id from encounters where alias = $1', [alias]);
  if (existing[0]) return existing[0].id;

  const { root, packet, gold } = readFixtures();

  // Seed replay rows first (never overwrites real recorded output).
  for (const p of packet.pages) {
    const file = path.join(root, 'fixtures', `page-${String(p.page).padStart(2, '0')}.png`);
    if (!fs.existsSync(file)) continue;
    const sha = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    const text = [p.clinic, p.title, p.date_display, ...p.lines].join('\n');
    const words = text.split(/\s+/).filter(Boolean).map((w, i) => ({ i, text: w, conf: 0.99, box: [0, 0, 0, 0], start: 0, end: 0 }));
    const items = gold.fields
      .filter((g) => g.source_id === p.id && KIND[g.field] && g.expected_value)
      .map((g) => ({
        group: 1, kind: KIND[g.field], value: g.expected_value!, ocr_quote: g.evidence_quote, illegible: false,
        subject: 'patient', assertion: 'present', temporality: p.kind === 'prescription' ? 'historical' : 'unknown',
      }));
    const extraction = { doc_type: p.kind, clinic: p.clinic, doc_date_raw: p.date_display, name_on_doc: 'Ramesh', age_on_doc: '52 years', id_on_doc: 'SYN-R52', items };
    await d.query(
      `insert into replays (sha256, kind, result, model) values ($1, 'page', $2, $3)
       on conflict (sha256) do update set result = excluded.result, model = excluded.model, recorded_at = now()
       where replays.model = $3`,
      [sha, JSON.stringify({ ocr: { text, words, width: null, height: null }, extraction }), LABEL],
    );
  }

  // Create synthetic encounter D16 inside a safe transaction.
  const [enc] = await d.query<{ id: string }>(
    `insert into encounters (token, alias, patient_name, patient_age, patient_ref, language, mode, status, intake_started_at, intake_completed_at)
     values ($1, $2, 'Ramesh', 52, 'SYN-R52', 'hi', 'replay', 'ready', now() - interval '3 minutes', now())
     returning id`,
    [newKioskToken(), alias],
  );

  // Add realistic patient Hindi voice/text journey (including a patient correction!)
  const a1 = await insertSource(d, {
    encounter_id: enc.id, kind: 'typed', label_prefix: 'a', mode: 'manual', status: 'done',
    typed_text: 'आज पुराने पर्चे और रिपोर्ट दिखाने आया हूँ। दवा का नाम याद नहीं है। सफेद गोली लेता हूँ।',
  });
  await d.query(
    `update sources set transcript_en = $2 where id = $1`,
    [a1.id, 'I came today to show old prescriptions and reports. I do not remember the medicine name; I take a white tablet.'],
  );
  await d.query(
    `insert into facts (encounter_id, source_id, kind, value, value_en, quote, evidence, check_state, reasons, subject, assertion, temporality, created_by)
     values ($1,$2,'visit_reason','पुराने पर्चे और रिपोर्ट दिखाने आया हूँ','Showing old prescriptions and reports','पुराने पर्चे और रिपोर्ट दिखाने आया हूँ','text','source_matched','{}','patient','present','current','system'),
            ($1,$2,'med_reported_taking','अज्ञात सफेद गोली (नाम नहीं पता)','Unidentified white tablet (name unknown)','सफेद गोली','text','pending_check','{"Medicine name not established; verify with patient or strip"}','patient','present','current','system')`,
    [enc.id, a1.id],
  );

  // Add the 6 synthetic pages in replay mode.
  for (const p of packet.pages) {
    const file = path.join(root, 'fixtures', `page-${String(p.page).padStart(2, '0')}.png`);
    if (!fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    const sha = createHash('sha256').update(bytes).digest('hex');
    const blobId = await putBlob(d, enc.id, 'image/png', bytes);
    const src = await insertSource(d, {
      encounter_id: enc.id, kind: 'page', label_prefix: 'p', blob_id: blobId, mime: 'image/png', sha256: sha, mode: 'replay', status: 'done',
    });
    const text = [p.clinic, p.title, p.date_display, ...p.lines].join('\n');
    const words = text.split(/\s+/).filter(Boolean).map((w, i) => ({ i, text: w, conf: 0.99, box: [0, 0, 0, 0] as [number, number, number, number], start: 0, end: 0 }));
    const ocr: OcrPage = { text, words, width: 1000, height: 1400 };
    const items = gold.fields
      .filter((g) => g.source_id === p.id && KIND[g.field] && g.expected_value)
      .map((g) => ({
        group: 1, kind: KIND[g.field], value: g.expected_value!, ocr_quote: g.evidence_quote, illegible: false,
        subject: 'patient' as const, assertion: 'present' as const, temporality: (p.kind === 'prescription' ? 'historical' : 'unknown') as 'historical' | 'unknown',
      }));
    const { kept } = verifyPageItems(items, ocr, DRUGS, { lowConf: 0.8 });
    const docDate = parseDocDate(p.date_display);
    await d.query(
      `update sources set status = 'done', ocr = $2, doc_type = $3, clinic = $4, doc_date = $5, name_on_doc = 'Ramesh', age_on_doc = '52 years',
         id_on_doc = 'SYN-R52', identity = 'matched', readability = 'readable', model = $6, width = 1000, height = 1400
       where id = $1`,
      [src.id, JSON.stringify(ocr), p.kind, p.clinic, JSON.stringify(docDate), `replay of ${LABEL}`],
    );
    for (const v of kept) {
      await d.query(
        `insert into facts (encounter_id, source_id, group_key, kind, value, quote, anchor, evidence, check_state, reasons, subject, assertion, temporality, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'system')`,
        [
          enc.id, src.id, `${src.id}:g${v.item.group}`, v.item.kind, v.item.value.trim(), v.item.ocr_quote,
          v.boxes.length ? JSON.stringify({ boxes: v.boxes, precision: v.precision }) : null, v.evidence, v.check_state, v.reasons,
          v.item.subject, v.item.assertion, v.item.temporality,
        ],
      );
    }
  }

  await addEvent(d, { encounter_id: enc.id, actor: 'system', role: 'system', type: 'demo_seeded', payload: { alias } });
  return enc.id;
}

/**
 * Seeds a voice-first synthetic encounter (`V1`, Asha Devi, 48) showing a patient correction
 * and stopped-medicine history so `/staff` is immediately populated on first keyless boot.
 * Uses alias `V1` and an earlier timestamp so `D1` sequence and list order stay unaffected.
 */
export async function ensureVoiceShowcaseEncounter(): Promise<void> {
  if (process.env.PARCHI_AUTO_SEED === '0') return;
  const d = await db();
  const existing = await d.query<{ id: string }>(`select id from encounters where alias = 'V1'`);
  if (existing[0]) return;

  const [enc] = await d.query<{ id: string }>(
    `insert into encounters (token, alias, patient_name, patient_age, patient_ref, language, voice_consent, mode, status, intake_started_at, intake_completed_at, created_at)
     values ($1, 'V1', 'Asha Devi', 48, 'SYN-A48', 'hi', true, 'live', 'ready', now() - interval '65 minutes', now() - interval '62 minutes', now() - interval '65 minutes')
     returning id`,
    [newKioskToken()],
  );
  const first = await insertSource(d, {
    encounter_id: enc.id, kind: 'typed', label_prefix: 'a', mode: 'manual', status: 'done',
    typed_text: 'मुझे चार दिन से पेट में दर्द है। पहले वाली दवा ले रही हूँ।',
  });
  const corrected = await insertSource(d, {
    encounter_id: enc.id, kind: 'typed', label_prefix: 'a', mode: 'manual', status: 'done',
    typed_text: 'मुझे चार दिन से पेट में दर्द है। पहले वाली सफेद गोली तीन दिन पहले बंद की थी, नाम याद नहीं है।',
    supersedes_id: first.id,
  });
  await d.query(
    `update sources set transcript_en = $2 where id = $1`,
    [corrected.id, 'I have had stomach pain for 4 days. I stopped my old white tablet 3 days ago; I do not remember its name.'],
  );
  await d.query(
    `insert into facts (encounter_id, source_id, kind, value, value_en, quote, evidence, check_state, reasons, subject, assertion, temporality, created_by)
     values ($1,$2,'complaint','पेट में दर्द','Stomach pain','पेट में दर्द','text','source_matched','{}','patient','present','current','rule-fallback'),
            ($1,$2,'duration','चार दिन से','Duration/timing: चार दिन से','चार दिन से','text','source_matched','{}','patient','present','current','rule-fallback'),
            ($1,$2,'med_reported_taking','पुरानी दवा बंद कर दी (तीन दिन पहले) — नाम अज्ञात','Stopped previously used white tablet 3 days ago; medicine name unknown (needs verification)','सफेद गोली तीन दिन पहले बंद की थी','text','pending_check','{"Medicine name not established; verify with patient or strip/prescription"}','patient','denied','historical','rule-fallback')`,
    [enc.id, corrected.id],
  );
  await addEvent(d, { encounter_id: enc.id, actor: 'system', role: 'system', type: 'voice_showcase_seeded', payload: { alias: 'V1' } });
}
