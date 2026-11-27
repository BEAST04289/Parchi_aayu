# Solo Execution Plan — Scaler × WisprFlow Round 2 (72 Hours)

> **Window:** 27 Nov 2026 (Evening) → 30 Nov 2026, 11:59 PM IST
> **Builder:** Solo (Shaurya Upadhyay)
> **Rule of thumb:** Do NOT rebuild working systems (`lib/brief/build.ts`, `lib/verify/*`, `lib/repo.ts`, `components/staff/*`). Spend 100% of effort on the 6 targeted Round 2 upgrades + Docker Compose + real Hindi testing + Demo Video + Pitch Deck.

---

## Phase 1 — Tonight (27 Nov, 8:30 PM → 1:00 AM IST): Voice-First Kiosk & ASR Fixes

### Task 1.1: Verify Existing Repo Runs Locally First (30 min)
- [ ] Confirm Node dependencies & unit tests:
  ```bash
  npm install
  npx vitest run
  npm run typecheck
  ```
- [ ] Confirm Python ML service starts (`services/ml/.venv` or create fresh venv and verify `/health`, `/transcribe`).
- [ ] Remove redundant untracked `parchi-round2/` folder (or move outside repo) so the workspace is clean.

### Task 1.2: Fix ASR Language Handling & Latency (45 min)
- [ ] Edit `lib/speech/asr.ts`:
  - Accept `language: 'hi' | 'en' | 'hinglish'`.
  - Map `'hi'` → `language='hi'`, `'en'` → `language='en'`, `'hinglish'` → omit `language` (or auto-detect with bilingual `initial_prompt`).
  - Skip Whisper `translate` when `language === 'en'`!
  - Make `transcribeLocal()` return immediately after `transcribe`; run optional `translate` asynchronously inside `after()` in `app/api/kiosk/[token]/answers/route.ts` so patient read-back latency drops ~40–50%.
- [ ] Edit `app/api/kiosk/[token]/answers/route.ts`:
  - Read `language` from `form.get('language')` or `enc.language` and pass to `transcribeLocal()`.
- [ ] Edit `services/ml/server.py`:
  - Allow `HOST = os.environ.get("ML_HOST", "127.0.0.1")` so Docker works (`0.0.0.0`) while local Windows stays `127.0.0.1`.
  - Default `WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "base")` (or keep `small` configurable — test speed vs. Hindi accuracy on your CPU!).

### Task 1.3: Make Kiosk Truly Voice-First (`components/kiosk/Kiosk.tsx`) (2 hrs)
- [ ] **Start screen:** Add third language chip **Hinglish (`हिंग्लिश / Hinglish`)** alongside `हिंदी` and `English` (store UI/ASR mode cleanly).
- [ ] **Tell screen (lines 275–293):**
  - Update copy: `askSub: "माइक दबाकर बोलें"` / `"Tap the mic and speak"`.
  - Put `<VoiceAnswer />` at the **top as the huge primary control** (with real `AnalyserNode` animated volume bars while recording).
  - Collapse `<textarea>` behind a secondary `"लिखकर बताएं / Type instead"` button below the mic.
- [ ] **Questions screen (lines 492–555):**
  - **Add `<VoiceAnswer />`** with `questionId={q.id}` passed in `FormData`!
  - Show read-back (`"मैंने यह समझा:"` + `सही है / बदलें / फिर से बोलें`) before advancing to next question.
  - Keep `"पता नहीं"`, `"छोड़ें"`, and `"लिखकर बताएं"` secondary toggle.
- [ ] **End-of-night check:** Open `/k/[token]`, speak complaint in Hindi, confirm/correct, answer follow-up question **by voice**, verify both clips + transcripts appear on `/staff` Brief & EvidenceDrawer.

---

## Phase 2 — Day 2 Morning/Afternoon (28 Nov, 9:00 AM → 5:00 PM IST): Keyless Boot, Fallback Extractor & Spoken Prompts

### Task 2.1: Keyless Startup & Zero-Login-Wall Landing Page (1.5 hrs)
- [ ] Create `lib/seed-demo.ts`: idempotently seeds synthetic demo encounter `D16` (Ramesh, 52 + fixture replay rows + 1 sample voice encounter) on first DB initialization if `encounters` is empty, without needing external scripts.
- [ ] Update `lib/auth.ts`: when `SESSION_SECRET` / `STAFF_PASSCODE` are unset in local/Docker mode, fall back cleanly to documented local demo defaults (`parchi-local-demo-passcode` / ephemeral or deterministic local secret, clearly badged `DEMO MODE`) instead of throwing HTTP 503.
- [ ] Update `app/page.tsx`: replace blind `redirect('/staff')` with a crisp **Parchi Voice Launchpad**:
  - Big primary CTA: **"Start Live Voice Intake (Patient Kiosk)"** -> `POST /api/encounters/instant` -> redirects straight to `/k/[token]` (or side-by-side split view!).
  - Secondary CTA: **"View Clinician Demo Brief (Ramesh, 52)"** -> `/demo`.
  - Tertiary CTA: **"Staff Workspace (Doctor / Nurse)"** -> `/staff` (with demo passcode hint enabled by default in local/Docker demo mode).
- [ ] Update `app/api/health/route.ts`: return `200` when `dbOk && ml.ok` (Ollama/cloud keys listed as optional enrichment, never cause `503` unhealthy status in Docker!).

### Task 2.2: Deterministic Transcript Fallback Extractor + Correction Diff (1.5 hrs)
- [ ] Update `lib/speech/answer.ts`: when Ollama/Gemini/Anthropic are unavailable or unconfigured, run a **strict, quote-verified deterministic extractor** (`extractDeterministic`) for:
  - Duration / onset (`चार दिन से`, `4 days`, `कल से`, `तीन दिन पहले`) -> `onset` / `duration`
  - Stopped/unnamed medication mentions (`पहले वाली दवा`, `सफेद गोली`, `दवा बंद कर दी`, `नाम याद नहीं`) -> `med_reported_taking` (never guessing drug names!)
  - Common complaints (`पेट में दर्द`, `बुखार`, `खांसी`, `सिर दर्द`, `fever`, `stomach pain`) -> `complaint`
- [ ] Update `lib/questions/eligible.ts` + `data/questions.json`: add/refine follow-up for stopped/unnamed previous medication (*"आपने वह दवा कब बंद की थी? क्या उसका नाम या पट्टी याद है?"*) when patient mentions stopping a medicine without naming it!
- [ ] Update `components/staff/BriefView.tsx` & `lib/brief/build.ts`: when an answer has `supersedes_id`, surface a subtle `"Corrected by patient (original audio & text preserved)"` badge directly on the Reason/History line so judges spot the WisprFlow correction feature immediately without even needing to open the drawer (and opening the drawer still shows the full struck-through original + earlier audio!).

### Task 2.3: Spoken Question Audio (TTS) (1 hr)
- [ ] Add `speakPrompt(text, lang, audioUrl)` in `Kiosk.tsx`:
  - Plays pre-generated `/audio/*.mp3` if present in `public/audio/` (from `scripts/gen-tts.ts` if `SARVAM_API_KEY` is used once locally), otherwise uses browser `window.speechSynthesis` (`hi-IN` / `en-IN`) with an unobtrusive mute/replay ▶ button and zero crashes if audio is unavailable.

---

## Phase 3 — Day 2 Evening (28 Nov, 5:00 PM → 11:00 PM IST): Docker Compose & Clean-Clone Verification

### Task 3.1: Dockerize Web + ML Service (2 hrs)
- [ ] Set `output: 'standalone'` in `next.config.ts` (verify `@electric-sql/pglite` WASM files copy properly into standalone image, OR use standard Next.js production image with pruned `node_modules` — test `pglite` carefully inside Alpine/Debian slim!).
  > **Important PGlite warning:** `@electric-sql/pglite` loads WASM/data files from `node_modules/@electric-sql/pglite/dist/`. Debian (`node:20-bookworm-slim`) is much safer than `alpine` for PGlite + Python `onnxruntime`/`faster-whisper`/`opencv-python-headless` wheels!
- [ ] Create `Dockerfile` (Next.js app) and `Dockerfile.ml` (`python:3.11-slim` + `requirements.txt` + pre-download `faster-whisper` `base` model + `RapidOCR` weights at build time so `docker compose up` doesn't hang downloading 500 MB on the evaluator's first run!).
- [ ] Create `docker-compose.yml` with two services (`web` on `:3000`, `ml` on internal `8765`, shared internal `ML_SERVICE_TOKEN` default, `parchi-pglite` named volume, healthcheck on `http://localhost:3000/api/health`).
- [ ] Update `.env.example` so every single variable used by `lib/pipeline/config.ts`, `lib/auth.ts`, `lib/db.ts`, and `services/ml/server.py` is documented with safe placeholders.

### Task 3.2: Clean-Clone & Real Hindi Speech Test (2 hrs)
- [ ] Run `npx vitest run`, `npm run typecheck`, `npm run lint`.
- [ ] Clone into a separate temp directory with **NO `.env` file**, run `docker compose up --build`, open `http://localhost:3000`:
  - Verify `/` loads immediately.
  - Click "Start Voice Intake", record **real spoken Hindi, Indian English, and Hinglish** clips from your mic, verify transcription latency, correction flow, follow-up voice answer, doctor brief, audio playback, urgent trigger pause, and optional photo upload.
  - Record **exact measured latencies and outcomes** in `docs/HANDOFF.md`.

---

## Phase 4 — Day 3 (29 Nov, 10:00 AM → 10:00 PM IST): Demo Video, Pitch Deck & Polish

- [ ] **Morning (10 AM – 2 PM):** Rehearse and record the **≤3:00 YouTube demo video** using `docs/DEMO.md` (OBS 1080p, real microphone, side-by-side Patient Kiosk + Doctor Brief). Upload to YouTube as **Unlisted** or **Public**, verify duration ≤ 3:00 and audio clarity.
- [ ] **Afternoon (2 PM – 6 PM):** Build the **Pitch Deck PDF** directly from `docs/PITCH_DECK.md` (10 slides, Google Slides / Canva → Export PDF, check file size < 10 MB, verify selectable text in PDF since *"Only the text is read, not the images"*!).
- [ ] **Evening (6 PM – 10 PM):** Final `git status` audit (zero secrets, zero `.env.local`, zero real patient data, clean `README.md`), push to GitHub (`BEAST04289/Parchi_aayu`), test fresh clone `docker compose up --build` one last time.
- [ ] **Optional Live Link (only if time & clean):** Deploy behind a reliable HTTPS host if desired; skip if unstable (a broken live link hurts more than omitting the optional bonus).

---

## Phase 5 — Submission Day (30 Nov, Morning → 6:00 PM IST Buffer)

- [ ] Verify GitHub repo is **Public** (`https://github.com/BEAST04289/Parchi_aayu`).
- [ ] Verify YouTube video is **Public/Unlisted** and **≤ 3:00** (not Drive/Vimeo).
- [ ] Verify Pitch Deck PDF is **≤ 30 pages**, **≤ 10 MB**, text selectable.
- [ ] Submit on `hackos.scaler.com` by **6:00 PM IST** (leaves 6 hours for automated link-check emails before 11:59 PM IST).

---

## Emergency Cut List (If Behind Schedule on Nov 29)
1. Drop cloud optional adapters (Sarvam/Gemini live tests) → ship local `faster-whisper` + deterministic fallback.
2. Drop optional live deployment URL → rely on rock-solid `docker compose up` + YouTube demo.
3. Drop Sarvam pre-generated MP3s → use browser `speechSynthesis` for spoken prompts.
4. **NEVER CUT:** Voice button primary on `Tell` + `Questions`, language pass-through in `asr.ts`, spoken correction preserving original, Doctor Brief + audio playback, `docker compose up` working with zero `.env` / zero keys.
