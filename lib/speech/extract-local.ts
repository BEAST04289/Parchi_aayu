import 'server-only';
import { cfg } from '../pipeline/config';
import { ProviderError } from '../pipeline/errors';
import { TRANSCRIPT_SYSTEM } from '../pipeline/prompts';
import { extractTranscript, TranscriptExtraction } from '../pipeline/extract';
import { z } from 'zod';

const SCHEMA = z.toJSONSchema(TranscriptExtraction);

async function extractTranscriptWithGemini(transcript: string, questionContext: string): Promise<{ items: TranscriptExtraction['items']; model: string }> {
  if (!cfg.geminiKey) throw new ProviderError('config', 'GEMINI_API_KEY not set');
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.geminiModel)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.geminiKey },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: TRANSCRIPT_SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: `QUESTION: ${questionContext}\n\nTRANSCRIPT:\n${transcript}` }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseJsonSchema: SCHEMA },
      }),
    });
  } catch {
    throw new ProviderError('gemini', 'Gemini unreachable');
  }
  if (!res.ok) throw new ProviderError('gemini', `Gemini HTTP ${res.status}`);
  const j = (await res.json().catch(() => ({}))) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  try {
    return { items: TranscriptExtraction.parse(JSON.parse(text)).items, model: cfg.geminiModel };
  } catch {
    throw new ProviderError('invalid_response', 'Gemini output did not match the schema.');
  }
}

/** Text-only extraction of a patient's answer with local Ollama (default), optional Gemini, or Anthropic. */
export async function extractAnswer(transcript: string, questionContext: string): Promise<{ items: TranscriptExtraction['items']; model: string }> {
  if (cfg.extractionProvider === 'anthropic') {
    return { items: (await extractTranscript(transcript, questionContext)).items, model: process.env.PARCHI_MODEL || 'claude-opus-5-5' };
  }
  if (cfg.extractionProvider === 'gemini' && cfg.geminiKey) {
    try {
      return await extractTranscriptWithGemini(transcript, questionContext);
    } catch {
      // Fall through to Ollama or deterministic rule fallback in caller.
    }
  }
  let res: Response;
  try {
    res = await fetch(`${cfg.ollamaUrl}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(cfg.extractTimeoutMs),
      body: JSON.stringify({
        model: cfg.ollamaModel, stream: false, keep_alive: '30m', format: SCHEMA,
        options: { temperature: 0, seed: 7, num_ctx: Number(process.env.OLLAMA_NUM_CTX ?? 4096) },
        messages: [{ role: 'system', content: TRANSCRIPT_SYSTEM }, { role: 'user', content: `QUESTION: ${questionContext}\n\nTRANSCRIPT:\n${transcript}` }],
      }),
    });
  } catch {
    throw new ProviderError('local_unavailable', 'Local extraction model unavailable.');
  }
  const body = (await res.json().catch(() => ({}))) as { message?: { content?: string }; error?: string };
  if (!res.ok) throw new ProviderError('local_error', `Local extraction failed (${body.error ?? res.status}).`);
  try {
    return { items: TranscriptExtraction.parse(JSON.parse(body.message?.content ?? '')).items, model: cfg.ollamaModel };
  } catch {
    throw new ProviderError('invalid_response', 'Local model output did not match the schema.');
  }
}
