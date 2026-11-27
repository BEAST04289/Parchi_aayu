# Parchi Voice (`प`) — Voice-First Patient Intake for Indian OPDs

> **Scaler × WisprFlow · Build for Bharat (Round 2)**
> **Theme:** Healthcare Access · **Extension of Round 1:** Parchi · **Builder:** Shaurya Upadhyay (Solo)

**Parchi turns a patient’s spoken Hindi, Hinglish, or English into a structured, 60-second, source-linked clinician brief—preserving original voice recordings, every transcript correction, and explicit clinical uncertainty.**

> [!NOTE]
> Synthetic hackathon prototype, not a validated clinical product or medical device. Starts cleanly with **zero secret keys** via Docker Compose. Never commit real patient identifiers or real API keys.

---

## Quick Judge Access (Docker Compose — Zero Secret Keys)

```bash
git clone https://github.com/BEAST04289/Parchi_aayu.git
cd Parchi_aayu

# Starts cleanly with no .env file and no paid API keys
docker compose up --build
```

Then open **http://localhost:3000** in Chrome *(or pass `PORT=3010 docker compose up --build` if port `3000` is already bound locally)*:

| Screen | URL | Purpose |
|---|---|---|
| **Voice Launchpad** | `http://localhost:3000` | Start an instant intake in **हिंदी**, **Hinglish**, or **English** |
| **Clinician & Nurse Workspace** | `http://localhost:3000/staff` | Sign in with passcode **`parchi-demo`** · view live briefs, replay voice clips, open **Evidence Drawer**, check urgent alerts, or toggle **Show patient kiosk side-by-side** |
| **Read-Only Patient Brief** | `http://localhost:3000/demo` | Inspect the seeded 6-page `Ramesh, 52` cross-clinic allergy & strength-change brief |
| **Health Telemetry** | `http://localhost:3000/api/health` | Verifies PGlite DB (`ok: true`) + local Python `faster-whisper` (`speech_ready: true`) |

---

## Why This Exists

In busy Indian outpatient clinics (OPDs), consultations typically last only a few minutes, yet doctors spend half the visit manually collecting basic history—symptoms, duration, medicines taken, stopped doses, and allergy notes—from patients who speak fluently in Hindi or Hinglish but struggle with English digital forms.

- **Speaking beats typing:** Patients explain symptoms naturally via one-question-at-a-time voice prompts (`"आज आपको क्या परेशानी है?"`).
- **Read-back before handoff:** Parchi replays what it transcribed (`"मैंने यह समझा"`) so the patient can **Confirm (`सही है`)**, **Edit (`बदलें`)**, or **Re-speak (`फिर से बोलें`)** without deleting original audio/transcript evidence.
- **No silent AI guessing:** Saying *"white tablet"* remains **`"unidentified white tablet"`**; missing answers stay in **Open Questions** rather than turning into false clinical negatives; deterministic urgent keywords (`सीने में दर्द` / `chest pain` / breathing distress) pause intake immediately before any AI runs.

---

## Core Voice-to-Brief Flow

1. **Voice Intake Launch & Kiosk (`/`, `/k/[token]`):**
   - Language-mapped local `faster-whisper` (`hi` → `"hi"`, `en` → `"en"`, `hinglish` → `None` auto language pass-through) seeded dynamically via `initial_prompt` with Indian drug vocabulary and terms learned from the patient’s own edits.
   - Corrupt repetition-loop guard (`temperature=0.0`, `beam_size=2`, `no_repeat_ngram_size=4`, bilingual fallback) keeps long recordings stable on CPU.
2. **Adaptive Gap-Driven Follow-Ups (`lib/questions/eligible.ts`):**
   - Deterministic rules ask at most **3 targeted follow-up questions** for missing onset duration, unidentified tablets, stopped medicines, or prescription strength changes—always allowing **"पता नहीं" (Don't know)** or **"छोड़ें" (Skip)**.
3. **Clinician Brief & Nurse Source-Check Queue (`/staff`, `lib/brief/build.ts`):**
   - Organizes **Attention (allergies & urgent alerts)**, **Patient's Papers**, **Reason for Visit**, **Medicines (Documented vs. Patient Reports)**, **Recent Labs**, **Dated History**, **Open Questions**, and **Citation Coverage** with optimistic row locking (`HTTP 409`) and append-only revision history.

---

## Keyless Architecture

```
Patient Browser (Chrome / Phone)            Clinician Browser (/staff or /demo)
  │ MediaRecorder audio (≤25s)                │ Auto-syncs every 2s (/api/encounters/:id/rev)
  │ Optional JPEG upload (≤1600px)            │ Plays audio / zooms pages in EvidenceDrawer
  ▼                                           ▼
Next.js 16 App Router (Node 24 · TypeScript · Tailwind v4)
  ├── /                       → Voice-First Launchpad & quick entry
  ├── /k/[token]              → Patient voice kiosk (Hindi / Hinglish / English)
  ├── /staff                  → Clinician Brief, Nurse Source-Check Queue & Urgent Alert Bar
  ├── /demo                   → Read-only synthetic encounter (Ramesh, 52)
  └── /api/*                  → Token-scoped intake routes, signed staff auth, rule extraction
        │
        ├──► Python ML Sidecar (services/ml/server.py · :8765)
        │      ├── /transcribe → faster-whisper (small, CPU int8, pre-baked offline weights)
        │      └── /ocr        → RapidOCR PP-OCR (ONNX Runtime) for optional Rx cross-check
        │
        ├──► Database (lib/db.ts · 8-table append-only schema)
        │      └── Embedded PGlite (.data/pglite) by default · Postgres via DATABASE_URL
        │
        └──► Optional Upgrade Adapters (never required to boot)
               └── Ollama (qwen3-vl:4b-instruct) · Gemini · Anthropic · Sarvam AI
```

---

## Local Development (Without Docker)

Prerequisites: **Node.js 20+ (24 recommended)** and **Python 3.10+**.

```bash
npm install
cp .env.example .env.local   # Optional: local defaults boot cleanly without cloud API keys

# Optional local Python ML service for faster-whisper + RapidOCR
python -m venv services/ml/.venv
services/ml/.venv/Scripts/python.exe -m pip install -r services/ml/requirements.txt

# Unit tests & Next.js production server
npx vitest run
npm run build && npx next start -p 3000
```

> **Windows OneDrive note:** On Windows folders managed by OneDrive, symlink/junction creation inside Turbopack may require elevated permissions (`Access is denied`). Running via `docker compose up --build` executes inside Linux cleanly without host OS junction issues.

---

## Environment Variables (`.env.example`)

All environment variables are optional for booting and demonstrating the core voice flow with Docker Compose (`.env.example` contains placeholders only—never commit secrets).

| Variable | Default / Fallback if Unset | Purpose |
|---|---|---|
| `DATABASE_URL` | Embedded local **PGlite** in `.data/pglite` | External Postgres connection string (required only on serverless targets such as Vercel) |
| `SESSION_SECRET` / `STAFF_PASSCODE` | Demo passcode (`parchi-demo`) + local signing secret in Docker | Staff workspace authentication |
| `ML_SERVICE_URL` / `ML_SERVICE_TOKEN` | Wired automatically between containers in `docker-compose.yml` | Web-to-ML sidecar connection (`:8765`) |
| `WHISPER_MODEL` / `WHISPER_COMPUTE` | `small` / `int8` | `faster-whisper` CPU model & quantization |
| `OLLAMA_URL` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` / `SARVAM_API_KEY` | Explicit `"not configured"` badge + keyless rule-based extraction fallback | Optional LLM / Indian STT enhancements |

---

## Dependencies, Costs & Failure Mitigations

| Dependency | Role | Cost | Risk | Built-In Mitigation |
|---|---|---|---|---|
| **faster-whisper** (local CPU) | Speech-to-text (`hi`, `en`, `None`) | \$0 (OSS) | CPU latency (6–23 s by clip length) & Hinglish phonetic spelling | Pre-baked weights, `initial_prompt` dictionary biasing, repeat-loop guard, patient read-back/edit |
| **RapidOCR / ONNX** | Optional paper Rx/lab OCR | \$0 (OSS) | Handwriting errors | Token-level verifier routes unverified items to Nurse Queue |
| **PGlite / Postgres** | Encounters, audio blobs, revisions | \$0 (OSS) | Local single-volume storage | Persists on Docker named volume; switchable via `DATABASE_URL` |
| **Ollama / Cloud AI** *(optional)* | Multimodal extraction / cloud TTS | Optional | Billing / quotas / unreachable host | Never required to boot; deterministic rule extraction keeps intake live |

---

## Verified Status & Honest Limitations (28 Nov 2026)

> Every figure below reflects verified execution in this repository (full command logs in [`docs/HANDOFF.md`](docs/HANDOFF.md)).

- **Lint & Typecheck:** `npm run lint` (`0` errors) and `npm run typecheck` (`next typegen && tsc --noEmit`) pass cleanly on `next@16.4.6`.
- **Security Audit:** `npm audit` and `npm audit --omit=dev` both report **`0` vulnerabilities**.
- **Unit Tests (`npx vitest run`):** **`78/78` passing** across 4 test files (`lines.test.ts`, `verify.test.ts`, `brief.test.ts`, `speech-round2.test.ts`).
- **Playwright E2E Browser Gate (`tests/e2e/gate.ts` in Edge):** **`22/22` passing (`0` failed)** across desktop (`1366×768`), tablet (`768×1024`), and mobile (`390×844`) with **`0` horizontal overflow**.
- **Docker Compose (`docker compose up --build -d`):** Keyless startup verified (`ml` + `web` both `(healthy)`), `/api/health` returns `speech_ready: true` and `asr_loaded: true`, PGlite audio & encounters persist across restarts, and `hi` / `hinglish` `D24` audio benchmarks (`22.47 s` / `23.16 s`) trigger urgent alerts cleanly.
- **Honest Limitations:**
  - Engineering prototype only—not clinically validated and not a medical device.
  - Automated speech tests used neural TTS / pre-recorded browser capture clips; **real human physical-microphone benchmarks** across diverse Hindi/Hinglish speakers remain an open QA item before clinical piloting.
  - Note on optional Vercel deployment: Pure serverless Vercel requires external Postgres (`DATABASE_URL`) and a separately hosted Python ML sidecar (`ML_SERVICE_URL`), whereas Docker Compose runs the complete unified stack with zero keys.

---

## Submission Artifacts & Documentation

- **Pitch Deck (PDF):** [`docs/Parchi_Voice_Pitch_Deck.pdf`](docs/Parchi_Voice_Pitch_Deck.pdf) (10 slides, selectable text, 3.29 MB)
- **Pitch Deck Source:** [`docs/PITCH_DECK.md`](docs/PITCH_DECK.md)
- **3-Min Demo Script:** [`docs/DEMO.md`](docs/DEMO.md)
- **Engineering Handoff Log:** [`docs/HANDOFF.md`](docs/HANDOFF.md)
- **Architecture & Schema:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Acceptance Matrix:** [`docs/ACCEPTANCE.md`](docs/ACCEPTANCE.md)
- **Round 2 Master Plan & Verdict:** [`PLAN.md`](PLAN.md) · [`docs/SCALER_VERDICT.md`](docs/SCALER_VERDICT.md) · [`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md)
