import { db } from '@/lib/db';
import { addEvent, createEncounter } from '@/lib/repo';
import { kioskLink } from '@/lib/kiosk-link';
import { HttpError, json, readJson, route } from '@/lib/http';

const RECENT_INSTANT_HITS: number[] = [];
const WINDOW_MS = 60_000;
const MAX_PER_MINUTE = 20;

/**
 * Zero-friction instant encounter creation from the public `/` Voice-First Launchpad so
 * evaluators can jump straight into live microphone intake without hitting a login wall.
 * Uses synthetic demo encounters only and applies a simple per-minute rate limit.
 */
export const POST = route(async (req: Request) => {
  const now = Date.now();
  while (RECENT_INSTANT_HITS.length && RECENT_INSTANT_HITS[0] < now - WINDOW_MS) RECENT_INSTANT_HITS.shift();
  if (RECENT_INSTANT_HITS.length >= MAX_PER_MINUTE) {
    throw new HttpError(429, 'Too many demo encounters created in the last minute. Please try again shortly.');
  }
  RECENT_INSTANT_HITS.push(now);

  const b = await readJson<{ patient_name?: string; patient_age?: number | string | null; language?: string }>(req).catch(() => ({} as { patient_name?: string; patient_age?: number | string | null; language?: string }));
  const name = (b.patient_name ?? 'Guest Patient (Synthetic)').trim().slice(0, 60) || 'Guest Patient (Synthetic)';
  const ageRaw = b.patient_age === '' || b.patient_age === null || b.patient_age === undefined ? 45 : Number(b.patient_age);
  if (!Number.isInteger(ageRaw) || ageRaw < 0 || ageRaw > 120) throw new HttpError(400, 'Age must be 0 to 120.');
  const lang = b.language === 'en' || b.language === 'hinglish' ? b.language : 'hi';
  const enc = await createEncounter({ patient_name: name, patient_age: ageRaw, patient_ref: 'SYN-VOICE' });
  const d = await db();
  await d.query('update encounters set language = $2 where id = $1', [enc.id, lang]);
  await addEvent(d, { encounter_id: enc.id, actor: 'launchpad', role: 'patient', type: 'encounter_created', payload: { instant: true, language: lang } });
  const link = await kioskLink(req, enc.token);
  return json({ encounter: { id: enc.id, alias: enc.alias, language: lang }, ...link }, 201);
});
