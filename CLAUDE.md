# Parchi project instructions (Scaler × WisprFlow · Build for Bharat)

Team / Builder: Shaurya Upadhyay (Solo, extending `BEAST04289/Parchi_aayu`).
Target: **Scaler × WisprFlow Round 2 (Healthcare Access)** — deadline **30 Nov 2026, 11:59 PM IST**.

## Rule 0: scope authority
**`PLAN.md` is the scope authority for Round 2** and overrides legacy Aayu T01 8-hour/3-person assumptions in `docs/ARCHITECTURE.md`, `docs/ACCEPTANCE.md`, `docs/UI_SPEC.md`, `docs/BUILD_PLAN.md`, `docs/DEMO.md`, `contracts/domain.ts`, and `prompts/*` wherever they conflict. Do not use `prompts/superseded/`.

Concretely, do NOT build or force:
- Mandatory cloud login / Supabase / Vercel-only assumptions that break `docker compose up`
- Pairing codes, RLS policies that require Supabase roles, or Realtime websockets
- Chatbot diagnoses, treatment recommendations, or ISL/avatar subsystems
- Heavy LLM weights baked into the Docker image (keep Ollama/cloud LLMs optional with deterministic fallbacks)

## Goal
Deliver **one voice-first patient intake flow working end-to-end** in Docker Compose without secret keys:
1. Instant voice-first entry from `/` (no blocking passcode wall on root URL) → Patient Kiosk (`/k/[token]`).
2. Hindi / English / Hinglish speech input on **both** initial complaint AND adaptive follow-up questions (`<VoiceAnswer />`), with spoken prompt playback, read-back, and **original-preserving correction**.
3. Doctor Brief (`/staff` & auto-seeded read-only `/demo`) showing structured history, original vs. corrected transcripts, original audio clip playback, uncertainty flags, urgent alerts, and (when papers are uploaded) OCR/two-reader verification + allergy cross-checks.

## Read selectively
- Master Round 2 plan & code-gap checklist: `PLAN.md`
- Detailed critique & Scaler alignment: `docs/SCALER_VERDICT.md`
- Actual architecture & Docker design: `docs/ARCHITECTURE.md`
- Solo 72h execution plan: `docs/BUILD_PLAN.md`
- Voice-first UI spec: `docs/UI_SPEC.md`
- Extraction prompts & clinical data: `prompts/extraction-system.md`, `data/*.json`
- Current implementation state & verified commands: `docs/HANDOFF.md`

## Actual Architecture (As Built + Round 2 Targets)
- **Web App:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind v4 (`next.config.ts`).
- **Database (`lib/db.ts` + `supabase/schema.sql`):**
  - Embedded **PGlite** (`.data/pglite`) when `DATABASE_URL` is unset (zero-config local & Docker persistence), OR Postgres via `pg` when `DATABASE_URL` is set.
  - 8 tables: `encounters`, `blobs`, `sources`, `facts`, `questions`, `events`, `alerts`, `replays`.
  - Brief, issues, section hashes, and review staleness are **computed by pure functions** (`lib/brief/build.ts`). Never store mutable duplicate brief copies.
  - Facts and voice/text answers are **append-only** (`supersedes_id` / `superseded_by`). Corrections never overwrite original audio or original transcripts.
- **Local ML Service (`services/ml/server.py`):**
  - Python HTTP server providing `/transcribe` (`faster-whisper` CPU `int8` with clinical vocabulary `initial_prompt`), `/ocr` (`RapidOCR` ONNX PP-OCR with real word/line boxes), `/warmup`, `/health`.
  - Must bind via `ML_HOST` (`127.0.0.1` locally, `0.0.0.0` inside Docker Compose) and authenticate via `x-ml-token` (`ML_SERVICE_TOKEN`).
- **AI Extraction & Fallbacks (`lib/speech/answer.ts`, `lib/speech/extract-local.ts`, `lib/pipeline/extract-lines.ts`):**
  - Supports local Ollama (`qwen3-vl:4b-instruct`), optional Gemini, optional Anthropic, AND **must include a deterministic quote-verified fallback extractor** for spoken/typed answers so keyless Docker runs still extract structured complaint/onset/stopped-medicine facts without fabricating clinical values.
- **Health & Keyless Startup (`app/api/health/route.ts`, `lib/auth.ts`, `app/page.tsx`):**
  - `/api/health` must return HTTP `200` (`ready: true`) when DB + ML service are up, treating Ollama and cloud APIs as optional capabilities.
  - App must boot and display its primary voice-first workflow cleanly even when `.env` is absent and cloud API keys are unset.
  - Never commit secrets or `NEXT_PUBLIC_` secret prefixes. Do not log raw patient audio/transcripts.

## Evidence & Clinical Safety Boundaries (All Binding)
- **No diagnosis, treatment advice, dose recommendation, pill identification by colour/shape, or automatic medication substitution.** Discrepancies and missing info are worded neutrally for clinician review.
- **Every extracted fact needs its own quote** verified against the source transcript/OCR (`lib/verify/normalize.ts`, `lib/verify/page.ts`). Decimals are preserved (`12.5 ≠ 125`, `25 ≠ 250`, `BD ≠ 8D`).
- **Never convert silence, missing text, `"पता नहीं"`, or `"not mentioned"` into `"normal"` or `"no allergies"`.**
- **Preserve subject, negation, and temporality** (`negationInQuote`, `other_person` exclusion, historical prescriptions never labelled active current use without patient report).
- **Urgent triggers (`data/urgent-triggers.json`):** Deterministic check runs on every spoken/typed answer before any LLM call; pauses intake and raises staff alert (`alerts` table). Never display `"safe to wait"`. Manual help button always works without AI.
- **Two-stage human workflow:** Source checking (`nurse_confirmed` / `nurse_corrected` / `unreadable`) and clinician review (`doctor_review` section hashes) remain separate; new evidence flags only affected sections as stale.

## UX & Voice-First Standards
- **Voice is primary:** On both initial complaint (`Tell`) and follow-up (`Questions`), the microphone button is the hero control with real `AnalyserNode` feedback; typing is a secondary fallback (`"लिखकर बताएं"`).
- **Language pass-through:** Selected language (`hi`, `en`, or `hinglish`) flows from Kiosk → `/api/kiosk/[token]/answers` → `lib/speech/asr.ts` → `services/ml/server.py`. Patient read-back returns immediately after transcription; English translation runs asynchronously in `after()`.
- **Accessibility:** Noto Sans Devanagari for Hindi, ≥56 px primary buttons on Kiosk, visible focus states, reduced motion respected, spoken audio prompts with replay + mute controls.

## Verification Discipline
- Run `npm run typecheck`, `npm run lint`, `npx vitest run`, and `npm run build` after changes.
- Verify `docker compose up --build` from a clean state with **no `.env` file**.
- Test with **real spoken Hindi, Indian English, and Hinglish audio**, not just synthetic fake-mic English clips. Update `docs/HANDOFF.md` with exact commands and observed measurements—never fabricate metrics or claim unrun checks passed.
