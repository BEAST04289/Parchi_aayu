# Current handoff

## 28 Nov 2026 — Scaler × WisprFlow Round 2 Docker, Audit & Speech Validation

**Repository state:** Public repository `BEAST04289/Parchi_aayu` (`main`, release candidate `92df92e` plus subsequent docs/deck sync commit; `Next.js 16.4.6`, cross-platform `package-lock.json` + `Dockerfile`, `docker-compose.yml`, `.env.example`, updated `README.md`, and exported `docs/Parchi_Voice_Pitch_Deck.pdf`). `parchi-round2/` (`46` older pre-scaffold files, `ONLY_IN_R2=0`) was kept untracked locally and excluded from GitHub and Docker (`.dockerignore`); `rc-checkpoint-20261127.patch` is preserved out-of-tree. Clean fresh-clone check of `BEAST04289/Parchi_aayu` confirmed zero `.env`, zero `parchi-round2/`, `docs/Parchi_Voice_Pitch_Deck.pdf` present, and `docker compose config -q` exit `0`.

### Validation Fixes & Dependency Updates Applied
- **`P3` Playwright locator scope (`tests/e2e/gate.ts`, `components/staff/BriefView.tsx`):** Fixed the `task-730` strict-mode failure (`getByRole('img', { name: 'Original page p1' })` matching both the strip thumbnail and drawer image) by scoping `tests/e2e/gate.ts:226` to `staff.getByRole('dialog', { name: 'Source evidence' }).getByRole('img', { name: 'Original page p1' })` (without `.first()`) and setting decorative `alt=""` on strip thumbnails inside `aria-label="Open source ..."` buttons in `components/staff/BriefView.tsx:141`.
- **Next.js & security audit hygiene (`package.json`, `package-lock.json`):** Upgraded `next` and `eslint-config-next` from `16.4.0` to `16.4.6`; ran `npm audit --omit=dev` (`0` production vulnerabilities), then `npm audit fix` (updated dev-only `typescript-eslint` `8.71.2 -> 8.74.0` / `minimatch` `11.0.9`) so both `npm audit` and `npm audit --omit=dev` report **0 vulnerabilities**.
- **Docker `npm ci` cross-platform lockfile & Node runtime (`Dockerfile`, `package-lock.json`):** Updated `Dockerfile` base images to `node:24-bookworm-slim` and synced `package-lock.json` cleanly via `npm install --package-lock-only` inside Linux `node:24-bookworm-slim` (`449 packages` verified with `npm ci --dry-run`).
- **Whisper timeout/hallucination-loop fix, Kiosk navigation & trigger/rule refinement (`services/ml/server.py`, `lib/speech/asr.ts`, `app/api/kiosk/[token]/answers/route.ts`, `lib/speech/extract-rules.ts`, `data/urgent-triggers.json`, `components/kiosk/Kiosk.tsx`):**
  - Diagnosed real user `24.9s` WebM recording (`D24`) timing out (`115.6s` > `90s`): `faster-whisper small` looped `"आप आप आप"` (`compression_ratio=12.66`) into 6-pass temperature fallback gibberish. Switched ML decode to single-pass `temperature=0.0`, `beam_size=2`, `no_repeat_ngram_size=4`, `repetition_penalty=1.1`, `local_files_only=True` cache load, background startup preload (`ML_PRELOAD_ASR=1`), and automatic `translate` fallback when repetition/corrupt scripts appear (`120s` ASR fetch timeout; `after()` runs `processAnswerText` immediately before async translate and checks `matchUrgent` on translated text too).
  - Added `"सीने में (बहुत) दिक्कत"`, `"सांस लेने में दिक्कत"`, `"pain in my chest"`, `"difficulty breathing"` to `data/urgent-triggers.json`, `"5 dino se"` / `"20 mg की गोली"` support to `extract-rules.ts`, and `<Link href="/">` / `<Link href="/staff">` (`Doctor View →` / Home) in Kiosk header, `UrgentWait`, and `done` screens (`target="_top"` for side-by-side iframe support).

### Release Validation Results (Executed 27–28 Nov 2026)

#### Passed (Executed After Final Code & Lockfile Fixes)
- **`npm audit` & `npm audit --omit=dev`:** **0 vulnerabilities** (`found 0 vulnerabilities`).
- **ESLint (`npm run lint`):** exited `0` (0 errors, 0 warnings, with `typescript-eslint 8.74.0`).
- **TypeScript (`npm run typecheck`):** `next typegen && tsc --noEmit` exited `0` (0 errors).
- **Vitest (`npx vitest run`):** **4/4 files, 78/78 tests passed** (`lines.test.ts` 10, `verify.test.ts` 40, `brief.test.ts` 16, `speech-round2.test.ts` 12).
- **Docker Compose Full Stack (`$env:PORT='3010'; docker compose up --build -d`):**
  - Both images (`parchi_aayu-ml` with Python `3.11-slim` + `ffmpeg` + `RapidOCR 3.10.0` + `faster-whisper 1.2.1` + pre-cached `small` CPU `int8` weights; `parchi_aayu-web` with `node:24-bookworm-slim` + `Next.js 16.4.6` standalone build + `@electric-sql/pglite`) built cleanly with **no `.env` / `.env.local` and zero API keys**. *(Host port `3010` used because pre-existing `falkordb` container held host port `3000`; internal `web:3000` <-> `ml:8765` networking and `/api/health` unchanged.)*
  - **`docker compose ps` & `/api/health`:** Both containers `(healthy)`; `GET http://localhost:3010/api/health` → **HTTP 200** (`ready: true`, `speech_ready: true`, `asr_loaded: true` pre-warmed at startup, `db: { ok: true, kind: "local" }`, `ml_service.ok: true`, `optional_llm_ready: false`).
  - **Real Human Microphone Recording (`D24` `24.92 s`, `399,934 B` Chrome Opus WebM replayed against rebuilt Docker stack):**
    - Before fix: `115.6 s` timeout (`आप आप आप` Devanagari loop triggering 6-pass temperature fallback).
    - After `temperature=0.0` + `beam_size=2` + `no_repeat_ngram_size=4` + `repetition_penalty=1.1` + preload:
      - `lang=hi`: **HTTP `201` in `22.47 s`** (`ml: 21.74 s`, `error: null`, `paused: true`); async English translation: `"Hello, I am Shaurya. I have a lot of pain in my chest and in my breathing. My stomach also has pain. From the last 5 days, my stomach hurts a lot. And from the past 5 days, I have been taking medicines for stomach pain but still it is not getting better. I take 20 mg each day."`; Brief captured `Chest pain / discomfort`, `1` urgent alert, and `20 Mg गोली/दवा (नाम अज्ञात)`.
      - `lang=hinglish`: **HTTP `201` in `23.16 s`** (`ml: 22.62 s`, `error: null`, `paused: true`); Brief captured `Chest pain / discomfort`, `1` urgent alert, and `20MG गोली/दवा (नाम अज्ञात)`.
  - **PGlite Persistence Across Container Restart (`docker compose restart` without `-v`):** Both containers returned `(healthy)`; `PERSIST-CHECK-1795812156506` (`5cf59847-ea58-4c7e-9a71-698c2e7242d4`), encounters (`D16`, `V1`, `D17–D23`), and binary audio clips (`D21` `200 audio/mpeg 37872 bytes`) survived restart intact inside `parchi_aayu_parchi-pglite`.
  - **Browser UI & `MediaRecorder` in Docker (`verify-docker-browser.mjs` & `verify-d24-live.mjs`, headless Microsoft Edge → `http://localhost:3010`):** Launchpad `/` displayed `Local Whisper ASR ✓`; `/demo` loaded `Ramesh, 52`; instant voice encounter launched `/k/[token]`; Edge `MediaRecorder` recorded `case1_hindi.wav` (`8.03 s`); `/staff` signed in with `parchi-demo`; mobile `390×844` verified `Doctor View →`, `UrgentWait` `/staff` & `/` links (`overflowStart: false`, `overflowUrgent: false`).
- **Browser E2E Gate & Webpack Build After Final Kiosk/Speech Edits (`Next 16.4.6`, `run-gate.mjs` @ `2026-11-28T03:00 IST`):**
  - `npx next build --webpack` exited `0` (`13/13` routes).
  - **Browser E2E Gate (`tests/e2e/gate.ts`):** **22/22 passed (`exit 0`, `test-results/gate-report.json`)** (`G1–G5`, `S1–S2`, `P1–P3`, `R1–R2`, `N1–N2`, `D1–D2`, `A1–A3`, `U1`, `K1`, `V1`).
  - **Keyless Startup & Prod Auth Guard (`verify-pass-a.mjs`, prior pass):** Verified `PARCHI_DEMO_MODE=1` keyless routes + `NODE_ENV=production` / `PARCHI_DEMO_MODE=0` without `STAFF_PASSCODE` refusing `/api/staff/login` with **HTTP 503**.
- **End-to-End Docker Speech Pipeline Benchmark (Neural TTS `hi-IN` / `en-IN` Clips via `/api/kiosk/[token]/answers` → `ml` `faster-whisper small`):**
  - *Note: Executed using synthesized `edge-tts` `hi-IN`/`en-IN` audio clips (NOT human physical microphone recordings; see Not Yet Tested below).*
  - **Case 1 — Hindi (`case1_hindi.mp3`, `lang=hi`, cold ASR):** Spoken `"मुझे चार दिन से पेट में दर्द है। मुझे बुखार नहीं है। मैं मेटोप्रोलोल पच्चीस मिलीग्राम ले रहा हूँ।"` → Transcript `"मुझे चार दिन से पेट में दर्द है, मुझे बुखार नहीं है, मैं मेटोप्रोलोल पच्छीस मिली ग्राम ले रहा हु."` (`20.92 s` HTTP including cold `4.9 s` model load / `14.38 s` ML `asr`; async `after()` English translation `"I have stomach pain for 4 days. I don't have fever. I am taking metoprolol 25 mg."` in `4.84 s`). Extracted `चार दिन से`, `पेट में दर्द`, and `बुखार (नहीं)` (negation preserved). *Honest miss:* Whisper spelled medicine/dose in Devanagari (`मेटोप्रोलोल पच्छीस मिली ग्राम`), so rule extractor left `Brief Meds: []`.
  - **Case 2 — Hinglish (`case2_hinglish.mp3`, `lang=hinglish` → `language=None`):** Spoken `"मुझे चार दिन से stomach pain हो रहा है। fever नहीं है। मैंने Metoprolol 25 milligram दवा बंद कर दी।"` → Transcript `"मुझे चार दिन से स्तमक पेन हो रहा है, फीवन नहीं है, मैंने मेटोप्रोल पच्छीस मिलिग्राम दवा बंद कर दी."` (`15.54 s` HTTP / `14.75 s` ML `asr`; async translate `5.86 s`). Extracted `चार दिन से` and `"पुरानी दवा बंद कर दी (चार दिन से) — नाम अज्ञात"` (`pending_check`). *Honest miss:* Whisper auto-detected Hindi and phonetically Devanagari-ized `"stomach pain"` → `"स्तमक पेन"`, `"fever"` → `"फीवन"`, `"Metoprolol"` → `"मेटोप्रोल"`, so deterministic rules missed the transliterated symptom/drug tokens while keeping unknown stopped med flagged safely.
  - **Case 3 — Indian English (`case3_indian_en.mp3`, `lang=en`):** Spoken `"I have had a headache since yesterday. No fever. I stopped taking Amlodipine 5 milligram two days ago."` → Raw `"I have had a headache since yesterday. No fever. I stopped taking Amlodipine 5 milligram two days ago."` → **Flow-Edit normalized** `"I have had a headache since yesterday. No fever. I stopped taking Amlodipine 5 mg two days ago."` (`6.03 s` HTTP / `6.14 s` ML `asr`, zero translate pass). Extracted `Amlodipine 5 mg`, `Denies fever`, `Headache`, `since yesterday`.
  - **Case 4a — Spoken Backtracking in Hindi (`case4_backtrack.mp3`, `lang=hi`):** Spoken `"मैंने दवा बंद कर दी थी, अरे नहीं, मैंने बंद नहीं की, मैं अभी भी मेटोप्रोलोल पच्चीस मिलीग्राम ले रहा हूँ।"` → Transcript `"मैंने दवा बंद कर दी थी, औरे नहीं, मैंने बंद नहीं की, मैं अभी भी Metoprolol 25 mg ले राम ले रहा हु."` (`10.24 s` HTTP / `9.32 s` ML `asr`; async translate `6.73 s` → `"I had closed the medicine. Oh no! I did not close it. I am still taking Metoprolol 25 mg."`). After `after()` completed (~16 s total because `translate` ran ahead of `processAnswerText` on the serial ML lock), Brief Medicines recorded **`Metoprolol 25 mg`** safely without marking it stopped (`NEGATED_STOP_PATTERN` held). *Observed limitation:* `"अरे नहीं"` transcribed as `"औरे नहीं"`, so `BACKTRACK_CUE` returned `false`.
  - **Case 4b — Spoken Re-record Correction Chain (`supersedes_id`):** Old `q1` `"I am taking 25 ml tablet since 4 days."` (`5.40 s` ML) → New `q2` `"Sorry, actually I am taking Metoprolol 25mg since 3 days."` (`5.09 s` HTTP / `5.23 s` ML, `backtrack=true`). Brief showed `q2` with `corrected_from: { label: "q1", text: "I am taking 25 ml tablet since 4 days.", kind: "clip" }`, `Brief Meds` extracted `Metoprolol 25mg`, `EvidenceDrawer` history retained `q1` + `200 audio/mpeg` playback.
- **Prior Local Pre-Docker Baseline (`27 Nov 2026`):** Initial `22/22` E2E pass and keyless production guard check (`verify-pass-a.mjs`) also passed prior to final Kiosk navigation tweaks.

#### Failed / Limitations Observed
- **Prior Timeout (`D24` `115.6 s`), `task-730`, & Lockfile Mismatch:** All resolved (`D24` now `22.5–23.2 s`; `22/22` E2E passed; Docker `npm ci` fixed).
- **Observed Whisper `small` Code-Switching & Extraction Gaps:**
  1. Whisper `small` (`language=None`) transliterated Hinglish English words (`stomach pain`, `fever`, `Metoprolol`) into Devanagari phonetics (`स्तमक पेन`, `फीवन`, `मेटोप्रोल`), and slightly slurred rapid spoken Devanagari (`"सीने में बहुत दिक्कत होरी"`, while Whisper's async `translate` task rendered clean English).
  2. Misrecognized filler (`"औरे नहीं"`) bypassed `"अरे नहीं"` backtrack cue detection in `Case 4a`.

#### Not Yet Tested / Remaining Human Submission Steps
- **Additional Real Human Speaker Clips (Hinglish & Indian English + Spoken Correction Live in Chrome):** `D24` human Hindi mic clip (`24.9 s`) is verified live; still run live-mic human clips for Hinglish, Indian English, and spoken correction before recording the final demo video.
- **Final Portal Submission:** Record the ≤3:00 Public/Unlisted YouTube demo and submit repo + YouTube link + exported `docs/Parchi_Voice_Pitch_Deck.pdf` on the Scaler portal before 30 Nov, 11:59 PM IST. *(Repo push `92df92e` and selectable-text PDF export are already completed.)*

---

# Historical Handoff Log (Aayu T01 · Oct 2026)

**Updated 13 Oct 2026, ~11:40 IST.** Repo: `C:\dev\parchi` (git, local commits only; no remote yet). The OneDrive kit folder is now only a copy; this repo is the source of truth.

## Status in one paragraph
The scaffold gate passes in real Microsoft Edge contexts on a **local PGlite database** (22/22 checks, below). Staff sign in, create an encounter with a QR/kiosk link, the patient types a complaint on a second independent context, it appears on the staff brief via the change banner with its source, and everything survives refresh. Access control, alerts across encounters, offline help, nurse compare-and-swap, doctor review staleness and the page-4 allergy reveal all work **without any AI keys**. Fixture replay data drives those checks. **No live provider call has been made**: Supabase, Google Vision, Claude and Sarvam are all unrun because no credentials exist on this machine.

## Missing credentials (exact)
| Variable | Needed for | Where |
| --- | --- | --- |
| `DATABASE_URL` | Supabase Postgres (required on Vercel; local falls back to PGlite) | Supabase → project in Mumbai → Connect → Transaction pooler URI (port 6543) |
| `ANTHROPIC_API_KEY` | Page extraction and typed/transcript extraction | console.anthropic.com |
| `GOOGLE_VISION_API_KEY` | OCR (`DOCUMENT_TEXT_DETECTION`) | Google Cloud → Vision API → Credentials → API key |
| `SARVAM_API_KEY` | Voice (B1) and pre-generated question audio (B2) | dashboard.sarvam.ai |
| `SESSION_SECRET`, `STAFF_PASSCODE` | Staff login | Generated locally in `.env.local` (not committed). Generate new values for Vercel. |

## How to run locally
```bash
cd C:\dev\parchi
npm install
# .env.local already has SESSION_SECRET, STAFF_PASSCODE (read the passcode from that file), PARCHI_MODEL, PARCHI_EFFORT
npm run seed:fixtures      # optional: hand-authored FIXTURE REPLAY rows for fixtures/page-0N.png (stop the server first on PGlite)
npm run build && npx next start -p 3000    # or: npm run dev
# open http://localhost:3000/staff
npm run test:gate          # with the server running: the Edge end-to-end gate; report in test-results/gate-report.json
```
With `DATABASE_URL` set: run `npm run db:migrate` once, then the same commands. The gate assumes a fresh database with the fixture rows seeded.

## Implemented (as built)
- **Data layer:** `lib/db.ts` is plain SQL over `pg` (Supabase) or PGlite (local only; refuses to run on Vercel without `DATABASE_URL`). `supabase/schema.sql` has 8 tables (`encounters, blobs, sources, facts, questions, events, alerts, replays`). RLS is enabled with no policies, and anon/authenticated grants are revoked when those roles exist (Supabase).
  - Idempotency lives in the database: a unique `(encounter, sha256)` on sources, one open alert per encounter (partial unique index), one successor per fact revision (unique `supersedes_id`).
- **Auth:** HMAC-signed staff cookie with expiry, httpOnly, SameSite=Lax, and Secure on HTTPS/Vercel. Fails closed without `SESSION_SECRET`. Every staff route calls `requireStaff()`.
  - Kiosk routes resolve the URL token to exactly one encounter and scope every query to it.
  - Source files are served only by `/api/sources/[id]/file` with a staff session.
- **Pipeline (code complete, not run live):**
  - `lib/pipeline/ocr.ts` calls Vision over REST and normalizes words, boxes and confidence.
  - `extract.ts` uses `messages.parse` + `zodOutputFormat`. Refusal, `max_tokens` or a null parse produce a visible failure.
  - `page.ts` claims at most 2 pages per encounter (only claims younger than 3 minutes count), inserts facts in one transaction with `done`, stores zero facts on failure with a readable error, upserts the replay row on LIVE success, and in REPLAY uses the exact sha256 only. Processing runs in `after()`; locally this was observed working (P1 below).
  - Waiting pages are started by `kickQueue()`, which the polled endpoints call (kiosk state, staff rev). It also marks claims older than 3 minutes as failed ("Processing was interrupted. Retry."), so a killed invocation cannot strand the queue. Provider budget: Vision 15 s + Claude 75 s (no SDK retry) inside `maxDuration = 120`.
  - Verifier: `lib/verify/page.ts` (OCR and vision cross-check; decimals protected; whole-token agreement; low confidence, unknown drug and unusual strength become `pending_check`; another person's facts are held back).
  - Also: deterministic dates (`assumed DD/MM` label) and lenient identity matching. Label words ("Name:", "Pt.", "Shri") are ignored, a close name with a different age gives `unchecked` (never withheld), and only a clearly different name withholds. `findDrug` ignores leading form words ("Tab", "Cap") for matching only; the value is never rewritten.
- **Brief:** `lib/brief/build.ts`, a pure function. It produces:
  - reason for visit (verbatim patient words + extracted facts)
  - medicines (documented by date, with each field's own source chip, BD/TDS expansion only, strength-change flag)
  - labs (report-range status only when the units match exactly)
  - dated timeline + undated bucket
  - attention (allergy recorded, penicillin/sulfa class exposure "for clinician review; current use unknown", identity withheld). Each item carries the weakest check state of its supporting facts and shows "⚠ based on a reading pending source check" when applicable
  - open lines (pending checks, failed pages, denied allergy as a documented negative)
  - citation-coverage ledger
  - section hashes over clinical content only, plus a separate `live_hash`
- **Staff UI (`components/staff/*`):**
  - Login with "Demo roles", rail, create encounter + QR.
  - Pinned brief: the attention strip is always current; other changes wait behind "New information · Review changes".
  - "Mark reviewed" sends the hashes on screen.
  - Nurse queue (confirm/correct/unreadable; 409 message on stale).
  - Evidence drawer: page image, zoom, highlight boxes or a "Page-level evidence" label; typed answer with earlier versions; the model/fixture label is shown.
  - Global alert bar for all encounters: delivered is set automatically, then Acknowledge, then Resume intake. Chime with an "Enable alert sound" fallback.
  - LIVE / FIXTURE REPLAY toggle. LOCAL DEV DATABASE and provider-configured badges (booleans only).
- **Kiosk UI (`components/kiosk/Kiosk.tsx`):**
  - Hindi-first with an English toggle.
  - Start → type → read-back (सही है / बदलें, corrections append) → papers (camera/gallery, compressed to ≤1600 px JPEG 0.85 on the device, persisted statuses, retry, **skippable**) → check → done (shown only after the save succeeds).
  - Help on every screen.
  - Urgent pause shows requested / delivered / "स्टाफ ने आपका अनुरोध देख लिया है"; offline shows "नेटवर्क नहीं है। कृपया पास के स्टाफ को अभी बताएं।" with retry.
- **Deterministic urgent words** (`data/urgent-triggers.json`) run on typed answers before any AI; a match pauses intake and raises the alert.

## Commands actually run and observed results (13 Oct, local Windows, Node 24.11.1, Edge via playwright-core 1.64)
- `npm run typecheck` (next typegen + tsc): pass.
- `npx eslint .`: 0 problems.
- `npx vitest run`: **50/50 pass** (synthetic inputs).
- `npm run build` (Next 16.4.0, Turbopack): pass.
- `npm run test:gate` against `next start` + PGlite: **22/22 pass** (`test-results/gate-report.json`).

## 13 Oct ~16:45 IST: public demo, allergy guard, extraction fix
- Root cause of earlier LIVE failures fixed (`ocr_line_ids` `maxItems 3`).
- `npx vitest run` 64/64; `npm run typecheck` pass; eslint clean; `npm run build` pass.

## 13 Oct 17:09–17:45 IST: fresh LIVE proof pass (no voice)
- `num_predict` 3600, verifier absence regex fix, `NEXT_DIST_DIR` isolation. Unit 66/66, typecheck, lint, `next build` pass.
- Recorded `test-results/video/parchi-demo-LIVE-13Oct-1733IST.mp4` (4.9 MB, gitignored).

## 13 Oct ~18:00–18:57 IST: UI polish, voice answers, new tunnel
- **UI polish (1dd1144):** brand tile, elevated cards (`shadow-card`/`shadow-lift` tokens), pill badges and chips, segmented Brief/queue control, accent-edged alert and queue cards, hover-lift page thumbnails, login card.
- **Voice (1dd1144):** kiosk Record/Stop (auto-stop 25 s), cancel, local playback, send to `/api/kiosk/[token]/answers` (multipart), local faster-whisper small (CPU int8; weights downloaded today, ~480 MB) → read-back with सही है / बदलें / फिर से बोलें (supersedes, no duplicate).
- **Measured:** `tests/live/voice-flow.ts` 8/8 on an isolated server and 8/8 through the public HTTPS URL (synthetic English SAPI clip via Chromium fake mic; 13–23 s send → transcript; ASR 5–11 s + translate 4–8 s). Spoken urgent words ("chest pain") pause intake and alert staff. ASR error seen: "25 milligram" → "25 ml". Hindi not tested with a real speaker.

## 14 Oct ~13:45 IST: cleanup and third tunnel
- Deleted the voice-test encounters D21/D22. Staff list: D16 (demo, replay), D18, D20.
- Note: Temporary Cloudflare Quick Tunnels (`*.trycloudflare.com`) from Oct 14 are ephemeral and must NOT be relied upon for the Nov 2026 submission.

## 28 Nov 2026: Scaler × WisprFlow Round 2 — Startup UI Polish & Final Verification
- **UI/UX polish (`app/globals.css`, `components/Launchpad.tsx`, `app/demo/page.tsx`, `components/staff/ui.tsx`, `components/staff/StaffApp.tsx`, `components/staff/BriefView.tsx`, `components/staff/EvidenceDrawer.tsx`):**
  - Clinical-precision light palette tokens (`#F5F7F6` page, `#112A36` ink, `#0F6E66` teal) and cohesive border/shadow hierarchy across Launchpad (`/`), Demo (`/demo`), Staff Login & Workspace (`/staff`), Nurse Review Queue, Evidence Drawer, and Side-by-Side Kiosk.
  - Fixed left-rail encounter card clipping (`flex flex-col` + `min-w-0` + `truncate`), kept desktop `1366px` top header bar single-row with truncated provider tooltip, and made the side-by-side Patient Kiosk stack cleanly below `<1280px` (`flex-col xl:flex-row`) so tablet (`768px`) views have zero overlap or horizontal overflow.
- **Verification after final edit (`next@16.4.6`, Turbopack build):**
  - `npm run lint`: pass (0 problems).
  - `npm run typecheck`: pass (`next typegen && tsc --noEmit`).
  - `npx vitest run`: **78/78 pass** (4 test files).
  - `npm run build` (Next.js `16.4.6` Turbopack): pass (`next build` required outside sandbox on Windows OneDrive due to junction permissions; compiles full Tailwind v4 CSS).
  - Playwright E2E gate (`tests/e2e/gate.ts` on Edge): **22/22 pass**, `0` failures, `0` horizontal overflow at `390x844`, `768x1024`, and `1366x768`.
  - Docker Compose (`$env:PORT='3010'; docker compose up --build -d web`, host port `3010` due to pre-existing local `falkordb` binding `:3000`): both `parchi_aayu-ml-1` and `parchi_aayu-web-1` healthy; `/api/health` returned `ready: true`, `speech_ready: true`, `asr_loaded: true` (`faster_whisper 1.2.1`); live Edge UI check passed across `/`, `/demo`, `/staff` (brief, nurse queue, evidence drawer, side-by-side kiosk), and mobile `/k/[token]`.
- **Public Release & Pitch Deck Export (Completed 28 Nov 2026):**
  - Updated `docs/PITCH_DECK.md` with verified July–August 2026 PIB statistics (`15.35 lakh` IMR doctors, `7.52 lakh` AYUSH, `5.36 lakh` HFR facilities, `25 crore+` Scan and Register OPD registrations), adjacent-workflow positioning, and explicit bottom-up pilot formula; exported `docs/Parchi_Voice_Pitch_Deck.pdf` (`10` widescreen slides, selectable text verified via PyMuPDF, ~`3.3 MB`).
  - Polished `README.md` and pushed release candidate commit **`92df92e`** to `https://github.com/BEAST04289/Parchi_aayu` (`54` files, `parchi-round2/` excluded), verified via a clean temporary clone (`docker compose config -q` exit `0`), followed by `docs/HANDOFF.md` and Slide 1 cover consistency sync.
- **Remaining before portal submission:**
  - Verify real-human Hinglish/Indian-English live microphone capture in Chrome, record the ≤3 min YouTube demo, and submit on Scaler (`parchi-round2/` remains local & untracked).
