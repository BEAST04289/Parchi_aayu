# Acceptance & Submission Gates — Scaler × WisprFlow Round 2

> All checks must be genuinely executed and recorded in `docs/HANDOFF.md` with exact commands and observed counts. Never mark an unrun check as passed.

---

## Part 1 — Round 2 Submission & Voice-First Gates (`S01–S10`)

| ID | Gate | Required Observation |
|---|---|---|
| **S01** | **Clean-clone `docker compose up --build` with NO `.env` file** | Both containers (`web` and `ml`) build and start cleanly without API keys or `.env`. `GET /api/health` returns **HTTP 200** (`ready: true`) even with Ollama/cloud keys absent. |
| **S02** | **Non-blocked landing page (`/`)** | Opening `http://localhost:3000/` shows the voice-first launchpad (NOT a login wall). One click launches a working Patient Voice Kiosk; `/demo` loads pre-seeded synthetic encounter `D16` with 0 errors. |
| **S03** | **Voice-first `Tell` & `Questions` screens** | Both initial complaint (`Tell`) and adaptive follow-up (`Questions`) present `<VoiceAnswer />` microphone recording as the primary UI control above typing fallback, with real `AnalyserNode` meter. |
| **S04** | **Language selection reaches `faster-whisper`** | Selecting `हिंदी`, `English`, or `Hinglish` sends the matching language hint to `/api/kiosk/[token]/answers` → `lib/speech/asr.ts` → `services/ml/server.py`, and read-back returns without waiting for synchronous translation. |
| **S05** | **Spoken read-back & original-preserving correction** | Re-recording (`फिर से बोलें`) or editing (`बदलें`) creates a superseding source (`supersedes_id`); brief shows corrected value; `EvidenceDrawer` shows crossed-out original text + plays both clips. |
| **S06** | **Deterministic transcript extraction without LLM** | With Ollama & cloud keys off, speaking `"मुझे चार दिन से पेट में दर्द है, सफेद गोली बंद कर दी"` populates structured complaint/onset/medicine-report facts in the brief (strictly quote-verified). |
| **S07** | **Real Indian speech verification (Hindi + Hinglish + Indian English)** | Record and log at least 6 real spoken clips in `docs/HANDOFF.md` with observed transcript, latency (s), and error-recovery result. Never cite `language_probability` as transcript accuracy. |
| **S08** | **Zero committed secrets & complete `.env.example`** | `git status` / `git diff` confirms zero API keys or `.env.local` in repo; `.env.example` documents every environment variable with placeholders. |
| **S09** | **YouTube demo deliverable** | Public or Unlisted YouTube video ≤ 3:00 showing real live mic input, spoken correction, follow-up voice answer, clinician brief + audio playback, and urgent interrupt. |
| **S10** | **Pitch Deck PDF deliverable** | Exported PDF ≤ 30 pages and ≤ 10 MB with selectable text covering problem, users, market, third-party dependency costs/risks, and GTM plan (`docs/PITCH_DECK.md`). |

---

## Part 2 — Core Clinical Safety & Evidence Gates (`A01–A20` Retained from Prior Kit)

| ID | Test | Required Observation |
|---|---|---|
| A01 | Patient types or speaks a complaint; staff brief is open | Attributed complaint persists and appears via change banner without reload |
| A02 | Record real Hindi answer via microphone | Real ASR transcript appears; staff plays exact stored audio; corrections preserve original |
| A06 | Missing onset vs. provided onset | Only missing-onset encounter asks `onset_missing` |
| A07 | Patient taps `"पता नहीं"` or `"छोड़ें"` | Preserved in brief `open` section; topic never re-asked; intake finishes |
| A08 | Patient says `"सफेद गोली"` / `"white tablet"` | Recorded as unidentified medicine; never guessed as a drug name |
| A09 | Nurse corrects an uncertain field | Append-only revision with actor + time; old revision kept in drawer |
| A10 | Doctor marks reviewed → new allergy source arrives | Attention updates immediately (`stale: true`); past review event preserved |
| A11 | Concurrent staff edit on same fact revision | Second write receives HTTP `409` conflict |
| A12 | Spoken or typed urgent complaint (`"सीने में तेज दर्द"`) or manual help | Intake pauses; staff alert appears; `"acknowledged"` shown only after staff click; never says `"safe"` |
| A13 | Offline help button | Shows `"नेटवर्क नहीं है। कृपया पास के स्टाफ को अभी बताएं।"` — never false `"acknowledged"` |
| A14 | Identity mismatch on uploaded page | Withheld pending identity check; does not leak into patient's timeline |
| A15 | Missing OCR box / missing audio timestamps | Falls back honestly to `"Page-level evidence"` / full-clip playback |
| A16 | Duplicate upload or retry | `sha256` dedupe prevents duplicate facts, events, or active alerts |
| A17 | Unauthorized access to staff routes/files | Returns `401` without staff/demo session |
| A19 | Full browser refresh on both screens | Encounter, audio clips, transcripts, facts, and review history persist |
| A20 | Responsive check at `390×844` and `1366×768` | Clean Devanagari shaping, zero horizontal overflow, reachable primary buttons |

---

## Automated Regression Commands

```bash
npx vitest run       # Unit tests: verifier, decimals, negation, dates, identity, pure brief
npm run typecheck    # Next typegen + tsc --noEmit
npm run lint         # ESLint
npm run build        # Production build check
```
