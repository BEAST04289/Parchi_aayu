import 'server-only';
import { cfg } from '../pipeline/config';
import { ProviderError } from '../pipeline/errors';
import { buildClinicalPrompt, resolveWhisperLanguage, type SpeechLang } from './flow-edit';
import type { ProviderStep } from '../types';

export { buildClinicalPrompt, resolveWhisperLanguage, type SpeechLang } from './flow-edit';

export interface AsrResult {
  text: string;
  segments: { start: number; end: number; text: string }[];
  language: string;
  language_probability: number;
  duration_s: number;
  ms: number;
  cold: boolean;
  task?: string;
  fallback_task?: 'translate';
  model: string;
}

export interface AsrOptions {
  language?: SpeechLang;
  vocabulary?: string[];
  questionCandidate?: string | null;
}

async function callMlAsr(audio: Buffer, language: SpeechLang | 'auto', task: 'transcribe' | 'translate', prompt: string | null): Promise<AsrResult> {
  if (!cfg.mlToken) throw new ProviderError('config', 'ML_SERVICE_TOKEN is not configured, so local speech recognition cannot run.');
  const q = new URLSearchParams({ task });
  // Hinglish explicitly sends 'auto' -> mapped to language=None in faster-whisper (never literal 'hinglish').
  q.set('language', resolveWhisperLanguage(language));
  if (prompt) q.set('initial_prompt', prompt);

  let res: Response;
  try {
    res = await fetch(`${cfg.mlUrl}/transcribe?${q}`, {
      method: 'POST',
      headers: { 'x-ml-token': cfg.mlToken, 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array(audio),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new ProviderError('timeout', 'Local speech recognition timed out.');
    throw new ProviderError('local_unavailable', 'Local speech service unavailable.');
  }
  if (!res.ok) throw new ProviderError('local_error', `Local speech recognition failed (HTTP ${res.status}).`);
  return (await res.json()) as AsrResult;
}

async function callSarvamStt(audio: Buffer, language: SpeechLang, mime: string): Promise<AsrResult | null> {
  const key = process.env.SARVAM_API_KEY;
  if (!key || process.env.ASR_PROVIDER !== 'sarvam') return null;
  const t0 = Date.now();
  const fd = new FormData();
  const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
  fd.append('file', new File([new Uint8Array(audio)], `clip.${ext}`, { type: mime || 'audio/webm' }));
  fd.append('model', 'saaras:v4');
  fd.append('language_code', language === 'en' ? 'en-IN' : 'hi-IN');
  fd.append('mode', 'transcribe');
  const res = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: { 'api-subscription-key': key },
    body: fd,
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { transcript?: string; language_code?: string };
  if (!data.transcript?.trim()) return null;
  return {
    text: data.transcript.trim(),
    segments: [{ start: 0, end: 0, text: data.transcript.trim() }],
    language: data.language_code ?? (language === 'en' ? 'en-IN' : 'hi-IN'),
    language_probability: 1,
    duration_s: 0,
    ms: Date.now() - t0,
    cold: false,
    model: 'sarvam saaras:v4 (optional cloud)',
  };
}

/**
 * Primary speech-to-text pass. Runs transcription ONLY synchronously (never blocks patient read-back
 * on translation). Uses 100% open-source local faster-whisper by default, or optional Sarvam STT
 * if explicitly selected via ASR_PROVIDER=sarvam + SARVAM_API_KEY.
 */
export async function transcribeLocal(
  audio: Buffer,
  vocabulary: string[],
  opts: Omit<AsrOptions, 'vocabulary'> & { mime?: string } = {},
): Promise<{ hi: AsrResult; steps: { asr: ProviderStep }; dictionaryCount: number }> {
  const language: SpeechLang = opts.language ?? 'hi';
  if (opts.mime) {
    try {
      const sarvam = await callSarvamStt(audio, language, opts.mime);
      if (sarvam) {
        return {
          hi: sarvam,
          steps: { asr: { provider: 'sarvam', model: sarvam.model, mode: 'cloud', ms: sarvam.ms } },
          dictionaryCount: vocabulary.length,
        };
      }
    } catch {
      // Fall back transparently to local faster-whisper.
    }
  }
  const prompt = buildClinicalPrompt(language, vocabulary, opts.questionCandidate);
  const hi = await callMlAsr(audio, language, 'transcribe', prompt);
  return {
    hi,
    steps: {
      asr: { provider: 'faster-whisper', model: hi.model, mode: 'local', ms: hi.ms, cold: hi.cold },
    },
    dictionaryCount: vocabulary.length,
  };
}

/**
 * Asynchronous English rendering run inside Next.js `after()` so the patient gets read-back
 * in roughly half the time while the doctor brief still receives an English translation.
 */
export async function translateClipInBackground(audio: Buffer): Promise<{ en: AsrResult; step: ProviderStep } | null> {
  try {
    const en = await callMlAsr(audio, 'hi', 'translate', null);
    if (!en.text.trim()) return null;
    return {
      en,
      step: { provider: 'faster-whisper (translate task)', model: en.model, mode: 'local', ms: en.ms },
    };
  } catch {
    return null;
  }
}
