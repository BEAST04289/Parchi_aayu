# Architecture & Data Boundaries (As Built + Round 2 Docker Target)

> Reflects the **actual codebase** in `BEAST04289/Parchi_aayu` (`lib/db.ts`, `supabase/schema.sql`, `services/ml/server.py`, `lib/brief/build.ts`) plus the Round 2 voice-first and Docker Compose updates defined in `PLAN.md`.

---

## 1. Two-Container Local-First Stack (`docker compose up`)

No cloud database, external vector store, or paid API keys are required to start or run the core flow.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                       docker-compose.yml                                │
│                                                                         │
│  ┌───────────────────────────────────────┐   HTTP (x-ml-token)         │
│  │  Service: web (Next.js 16 · :3000)    │ ──────────────────────────►  │
│  │                                       │                              │
│  │  Routes:                              │   ┌───────────────────────┐  │
│  │   /            Voice-first launchpad  │   │ Service: ml (:8765)   │  │
│  │   /k/[token]   Patient Voice Kiosk    │   │ services/ml/server.py │  │
│  │   /staff       Doctor/Nurse Workspace │   │                       │  │
│  │   /demo        Read-only D16 brief    │   │ • /transcribe         │  │
│  │   /api/*       REST + polling APIs    │   │   faster-whisper CPU  │  │
│  │                                       │   │ • /ocr                │  │
│  │  Embedded DB:                         │   │   RapidOCR PP-OCR     │  │
│  │   PGlite (.data/pglite volume)        │   │ • /health /warmup     │  │
│  │   OR Postgres (DATABASE_URL)          │   └───────────────────────┘  │
│  └───────────────┬───────────────────────┘                              │
│                  │ Optional (graceful fallback if unconfigured)         │
│                  ▼                                                      │
│     Ollama (host/LAN) │ Gemini API │ Anthropic │ Sarvam TTS/STT         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Database Schema (`supabase/schema.sql` — 8 Tables)

Both **embedded PGlite** (`lib/db.ts` when `DATABASE_URL` is unset) and **Postgres** (`pg` pool when `DATABASE_URL` is set) execute the exact same `supabase/schema.sql`:

| Table | Responsibility | Key Invariants |
|---|---|---|
| `encounters` | Patient session (`id`, `token`, `alias`, `patient_name`, `language`, `mode`, `status`) | Unguessable 24-char `token` scopes kiosk queries |
| `blobs` | Binary storage (`bytea`, `mime`, `size_bytes`) for audio clips & page photos | Served only via `GET /api/sources/[id]/file` (staff/demo cookie checked) |
| `sources` | Immutable upload records (`kind`: `'page' \| 'clip' \| 'typed'`, transcripts, OCR, `supersedes_id`) | Unique `(encounter_id, seq)`; unique `(encounter_id, sha256)` prevents duplicate ingestion |
| `facts` | Atomic clinical readings (`kind`, `value`, `quote`, `anchor`, `check_state`, `subject`, `assertion`, `temporality`) | Append-only revisions via `supersedes_id` / `superseded_by`; unique index rejects concurrent stale edits (`409`) |
| `questions` | Adaptive follow-up state (`candidate_id`, `state`: `'asked' \| 'answered' \| 'unknown' \| 'skipped'`, `answer_source_id`) | Unique `(encounter_id, candidate_id)` guarantees skipped/answered topics never repeat |
| `events` | Append-only audit log (`actor`, `role`, `type`, `payload`) | Records `intake_started`, `answer_recorded`, `answer_rerecorded`, `doctor_review`, nurse actions |
| `alerts` | Urgent staff assistance (`trigger`: `'manual' \| 'words'`, `requested_at`, `delivered_at`, `acked_at`, `resumed_at`) | Partial unique index limits to 1 open alert per encounter |
| `replays` | Recorded/authored fixture results keyed by exact `sha256` | Used only when encounter mode is `'replay'` |

---

## 3. Voice & Transcript Pipeline (Round 2 Target Flow)

1. **Capture (`components/kiosk/Kiosk.tsx`):**
   - `MediaRecorder` selects supported MIME (`audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/ogg;codecs=opus`).
   - Hard cap at **25 seconds** (`MAX_REC_MS = 25_000`) with real `AnalyserNode` audio meter and clean track release on stop/cancel/unmount.
   - Uploads `multipart/form-data` (`audio`, `duration_ms`, optional `question_id`, optional `supersedes_id`, `language`: `'hi' | 'en' | 'hinglish'`) to `POST /api/kiosk/[token]/answers`.

2. **Storage & Speech-to-Text (`app/api/kiosk/[token]/answers/route.ts` + `lib/speech/asr.ts`):**
   - Saves raw audio `blob` + `sources` row (`status = 'processing'`) **before** calling ASR so audio is never lost even if transcription fails.
   - Builds clinical vocabulary hint from active `med_name` facts + `data/drugs.json` (`initial_prompt`).
   - Calls `services/ml/server.py` `/transcribe` (or optional cloud STT if configured) using selected `language`:
     - `'hi'` → `language=hi`
     - `'en'` → `language=en`
     - `'hinglish'` → auto-detect (`language` omitted) + bilingual `initial_prompt`
   - Saves `transcript_hi` (primary transcript) and updates `status = 'done'` immediately so the patient gets read-back without waiting for translation!
   - **Async enrichment (`after()`):**
     - Runs English `translate` pass (when `language !== 'en'`) if needed for clinician display.
     - Calls `processAnswerText(src.id)`.

3. **Urgent Trigger Guard (Before Any AI):**
   - `matchUrgent(text)` (`lib/data.ts` + `data/urgent-triggers.json`) runs normalized token-sequence matching on the transcript/text immediately.
   - On hit: `raiseAlert(enc.id, 'words', urgent.phrase, src.id)` pauses intake (`paused_urgent`) and triggers the Staff `AlertBar`.

4. **Transcript Fact Extraction (`lib/speech/answer.ts` + `lib/speech/extract-local.ts`):**
   - Primary (if configured & reachable): Ollama (`qwen3-vl:4b-instruct`), Gemini, or Anthropic using `TRANSCRIPT_SYSTEM`.
   - **Round 2 Deterministic Fallback (when no LLM is running):** Strict quote-verified pattern extractor (`extractDeterministic`) extracts `complaint`, `onset`/`duration`, and `med_reported_taking` (including stopped/unnamed meds like `"पहले वाली दवा नहीं ले रहा"` / `"सफेद गोली"`) strictly verified via `quoteFoundIn(it.quote, text)`.

---

## 4. Pure-Function Clinician Brief (`lib/brief/build.ts`)

`buildBrief(bundle)` is a pure function recomputed on every read—never a stale materialized summary:
- Filters out withheld sources (`identity === 'withheld' | 'mismatch'`), `other_person` facts, and **superseded answers** (replaced via `supersedes_id`).
- Computes SHA-1 `section_hashes` across clinical content only (`attention`, `reason`, `medicines`, `labs`, `timeline`, `open`), plus a separate `live_hash` for page-job / alert status.
- Staff client (`BriefView.tsx`) pins the body while the doctor reads, polls `/api/encounters/[id]/rev` every 2 s, updates **Attention** immediately, and queues non-urgent edits behind `"New information · Review changes"`.

---

## 5. Health Check & Keyless Startup Rules

- `GET /api/health` (`app/api/health/route.ts`):
  - **Required for HTTP 200 (`ready: true`):** Embedded DB (`dbOk`) AND local ML service (`ml.ok`) when `OCR_PROVIDER=paddle`.
  - **Optional (reported in JSON, never causes 503):** `ollama`, `gemini`, `anthropic`, `google_vision`, `sarvam`.
- **Keyless startup:** On boot without `.env`:
  - `lib/db.ts` initializes PGlite with `supabase/schema.sql`.
  - `lib/seed-demo.ts` idempotently seeds demo encounter `D16` + fixture replays so `/demo` works immediately.
  - `lib/auth.ts` uses safe local demo fallbacks when running in local/Docker demo mode (explicitly flagged as non-production).
