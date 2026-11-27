/**
 * Real Indian speech benchmark script (Hindi, Hinglish, Indian English) against a running Parchi
 * stack (either `docker compose up` or local `next start`).
 *
 * Unlike tests/live/voice-flow.ts (which used a synthetic SAPI English clip), pass your own
 * recorded voice files (WAV/WEBM/OGG/MP4) to measure real transcription output and latency.
 *
 * Usage:
 *   npx tsx tests/live/voice-hindi.ts path/to/hindi.wav path/to/hinglish.wav
 *   # or set VOICE_BASE=http://localhost:3000 VOICE_LANG=hi
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.VOICE_BASE ?? 'http://localhost:3000';
const LANG = (process.env.VOICE_LANG ?? 'hi') as 'hi' | 'en' | 'hinglish';

function mimeFor(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.webm') return 'audio/webm';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.m4a' || ext === '.mp4') return 'audio/mp4';
  if (ext === '.mp3') return 'audio/mpeg';
  return 'audio/wav';
}

async function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.log('Usage: npx tsx tests/live/voice-hindi.ts <clip1.wav> [clip2.webm ...]');
    console.log('Env: VOICE_BASE=http://localhost:3000 VOICE_LANG=hi|hinglish|en');
    process.exit(0);
  }

  const health = await (await fetch(`${BASE}/api/health`)).json();
  console.log('Health:', JSON.stringify({ ready: health.ready, speech_ready: health.speech_ready, db: health.db?.kind }));

  const encRes = await fetch(`${BASE}/api/encounters/instant`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ patient_name: 'Hindi Voice Benchmark', patient_age: 48, language: LANG }),
  });
  const enc = (await encRes.json()) as { kiosk_url: string; encounter: { id: string; alias: string } };
  const token = enc.kiosk_url.split('/k/')[1];
  console.log(`Created encounter ${enc.encounter.alias} (lang=${LANG})`);

  for (const file of files) {
    const abs = path.resolve(file);
    const buf = fs.readFileSync(abs);
    const fd = new FormData();
    fd.append('audio', new File([buf], path.basename(abs), { type: mimeFor(abs) }));
    fd.append('language', LANG);
    const t0 = Date.now();
    const res = await fetch(`${BASE}/api/kiosk/${token}/answers`, { method: 'POST', body: fd });
    const ms = Date.now() - t0;
    const data = (await res.json()) as { source?: { label: string; text: string | null }; flow?: { changed?: boolean; backtrackDetected?: boolean }; paused?: boolean; error?: string | null };
    console.log(`\n[${path.basename(abs)}] status=${res.status} latency=${(ms / 1000).toFixed(2)}s paused=${!!data.paused}`);
    console.log(`  transcript: ${data.source?.text ?? '(none)'}`);
    if (data.flow) console.log(`  flow-edit: changed=${data.flow.changed} backtrack=${data.flow.backtrackDetected}`);
    if (data.error) console.log(`  error: ${data.error}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
