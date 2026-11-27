import { db, dbKind } from '@/lib/db';
import { cfg, publicProviderStatus } from '@/lib/pipeline/config';
import { mlHealth } from '@/lib/pipeline/ocr-paddle';
import { ollamaHealth } from '@/lib/pipeline/extract-lines';
import { json, route } from '@/lib/http';

/**
 * Health & readiness endpoint.
 * Returns HTTP 200 whenever the database is operational so Docker Compose / keyless deployments
 * start cleanly without requiring Ollama or paid cloud API keys. Speech ML and optional LLM
 * status are reported accurately inside the payload.
 */
export const GET = route(async () => {
  let dbOk = false;
  try { await (await db()).query('select 1'); dbOk = true; } catch { dbOk = false; }
  const [ml, ollama] = await Promise.all([
    cfg.ocrProvider === 'paddle' ? mlHealth() : Promise.resolve({ ok: true, skipped: true }),
    cfg.extractionProvider !== 'anthropic' ? ollamaHealth() : Promise.resolve({ ok: true, model_present: true, skipped: true }),
  ]);
  const ready = dbOk;
  return json({
    ready,
    speech_ready: ml.ok,
    optional_llm_ready: ollama.ok && ollama.model_present,
    db: { ok: dbOk, kind: dbKind() },
    ml_service: ml,
    ollama: { ...ollama, model: cfg.ollamaModel },
    providers: publicProviderStatus(),
  }, ready ? 200 : 503);
});
