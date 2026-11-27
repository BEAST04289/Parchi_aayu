# Parchi Voice — Round 2 Winning Plan (Scaler × WisprFlow: Build for Bharat)

> **Scope Authority:** This file replaces the prior Aayu T01 8-hour/3-person plan for the **Scaler × WisprFlow Build for Bharat (Round 2)** submission (**deadline: 30 Nov 2026, 11:59 PM IST**). Where `docs/ARCHITECTURE.md`, `docs/UI_SPEC.md`, `docs/BUILD_PLAN.md`, `docs/DEMO.md`, or `docs/ACCEPTANCE.md` conflict with earlier Aayu T01 assumptions, the Round 2 specifications in those updated files and this `PLAN.md` win. All clinical-safety & evidence boundaries in `CLAUDE.md` remain binding.

---

## 0. TL;DR — Why We Win & What Actually Changes

You are **not** starting from scratch. `BEAST04289/Parchi_aayu` already has a remarkably real, tested Next.js 16 + PGlite + Python `faster-whisper`/RapidOCR + deterministic clinical brief/verifier codebase (`66/66` unit tests, `22/22` Edge E2E gates, `8/8` voice-flow checks).

However, the current codebase was built for **Aayu T01 (paper-first clinic brief)**, whereas **Scaler × WisprFlow Round 2** explicitly asks for:
1. **A working voice-first prototype for India — one core flow end-to-end, not a full product** (*"The main task in your product is done by speaking"*).
2. **Runs via `docker compose up` with NO `.env` or secret keys required** and **immediately shows its main screen**.
3. **3-minute YouTube demo** showing real live voice interaction + **Text-readable Pitch Deck PDF** (≤30 pages, ≤10 MB) + **Public GitHub repo** (+ optional live link).
4. **Round 3 continuity:** Round 3 extends the exact product built in Round 2.

### The Winning Strategy: Keep the Engine, Flip the Front Door
- **Do NOT rewrite from scratch** (reject switching to SQLite or ripping out the working PGlite/brief/verifier/ML backend).
- **Do NOT delete the working clinical engine** (prescriptions, buried penicillin allergy, amoxicillin class exposure, nurse queue, evidence drawer) — it becomes your **unfair Round 3 moat** and your **2nd-half demo knockout**!
- **DO fix the 6 submission-blocking / voice-first gaps** found by auditing the actual source files so that **100% of the patient's core intake happens by speaking**, `docker compose up` boots cleanly in one command with zero secrets, and WisprFlow judges immediately see **voice replacing typing + context-aware ASR + spoken error correction + structured clinical handoff**.

---

## 1. The One Core Flow Judges Must See (Voice-First, End-to-End)

```
1. Evaluator opens http://localhost:3000 (NO login wall!)
   └─ Clicks "Start Voice Intake" (creates instant encounter & opens /k/[token])
      (or clicks "Try Clinician Demo" → /demo, or "Staff Workspace" → /staff)

2. Patient Kiosk (/k/[token]):
   ├─ Picks Language: हिंदी / English / Hinglish (spoken preference actually passed to ASR!)
   ├─ Parchi speaks & shows: "आज आपको क्या परेशानी है?"
   ├─ HERO MIC BUTTON (primary action above fold; "Type instead" collapsed/secondary)
   ├─ Patient speaks naturally:
   │    "मुझे चार दिन से पेट में दर्द है। पहले वाली सफेद गोली अब नहीं ले रहा।"
   ├─ Whisper transcribes (seeded with drug vocabulary prompt!) → shows read-back:
   │    "मैंने यह समझा: …"
   ├─ THE WINNING MOMENT — Voice Error Recovery:
   │    Patient taps "फिर से बोलें" (or "बदलें") and clarifies/corrects:
   │    "नहीं, तीन दिन पहले बंद की थी। दवा का नाम याद नहीं है।"
   │    Original clip + transcript AND corrected version are BOTH saved!
   ├─ Adaptive Voice Follow-Up (now WITH microphone button on Questions screen!):
   │    Parchi detects missing drug identity / onset gap → speaks & asks:
   │    "क्या आप दवा की पट्टी दिखा सकते हैं?" (or "पुरानी दवा ले रहे हैं या नई वाली?")
   │    Patient replies by voice or taps "पता नहीं" (Don't know) / "छोड़ें" (Skip).
   ├─ Optional Step: Add old prescription photo (can skip or add 1 photo to show Rx vs Voice)
   └─ Check & Hand Over → Saved to PGlite

3. Clinician Brief (/staff or side-by-side Kiosk + Brief):
   ├─ Doctor sees structured 60-second brief:
   │    • Chief complaint in patient's own Hindi + English rendering
   │    • Medicines table: Prescribed vs Patient Reports ("stopped 3 days ago, name unknown")
   │    • Attention strip / Flags: "Needs verification" (never invents drug name!)
   │    • Evidence Drawer: ▶ Plays original audio clip + shows crossed-out original transcript
   └─ Bonus 20s Safety Check: Spoken "अभी सीने में तेज दर्द हो रहा है" → intake pauses → Staff alert!
```

---

## 2. Exact Audit: 6 Code-Level Gaps to Fix (P0 Mandatory vs. P1/P2)

These are **verified directly in your source files**, not guesses:

### P0 — Submission Blockers & Voice-First Core (MUST FIX)

| # | Exact Gap Found in Code | File(s) Affected | Exact Fix Required |
|---|---|---|---|
| **P0-1** | **Follow-up questions are typing-only!** `Tell` has `<VoiceAnswer />`, but `Questions` only renders `<textarea id="qanswer">` — patients cannot speak answers to adaptive follow-ups. | `components/kiosk/Kiosk.tsx` (lines 492–555) | Embed `<VoiceAnswer />` in `Questions`, wire `question_id` into `FormData` (already supported by `app/api/kiosk/[token]/answers/route.ts` line 38!), show voice read-back/confirm/re-record, and make typing secondary. |
| **P0-2** | **Patient `Tell` step looks text-first!** Renders `<textarea>` on top and `<VoiceAnswer>` below under `"या बोलकर बताइए"` (`askSub: "लिखकर बताइए, या माइक दबाकर बोलिए।"`). | `components/kiosk/Kiosk.tsx` (lines 21–24, 275–293) | Invert layout: huge hero `"बोलकर बताइए"` mic button + live `AnalyserNode` audio meter front-and-center; move `<textarea>` behind a subtle `"लिखकर बताएं / Type instead"` toggle/section underneath. |
| **P0-3** | **Language selection is ignored in ASR + synchronous translation doubles latency!** `lib/speech/asr.ts` hardcodes `language: 'hi'`, `answers/route.ts` doesn't pass `enc.language`, and running `translate` synchronously adds 4–8s before read-back. | `lib/speech/asr.ts`, `app/api/kiosk/[token]/answers/route.ts`, `components/kiosk/Kiosk.tsx`, `services/ml/server.py`, `supabase/schema.sql` | Support `'hi'`, `'en'`, and `'hinglish'` (pass `'hi'`, `'en'`, or empty/auto-detect to Whisper; expand `encounters.language` check constraint or pass kiosk mode cleanly). Run `transcribe` synchronously for fast read-back; move English `translate` to `after()` so patient sees transcript in half the time! |
| **P0-4** | **No Docker Compose + `server.py` binds to `127.0.0.1` + `/api/health` returns 503 without Ollama!** | `Dockerfile` (new), `Dockerfile.ml` (new), `docker-compose.yml` (new), `.dockerignore` (new), `services/ml/server.py`, `app/api/health/route.ts`, `next.config.ts` | Add `ML_HOST` env var (default `127.0.0.1`, set `0.0.0.0` in Docker). Add `output: 'standalone'` in `next.config.ts`. Fix `/api/health` so `ready` returns `200` when `dbOk && ml.ok` (treating Ollama/cloud AI as **optional** enrichment, reporting `optional_ai: { ollama, gemini, anthropic }` without failing Docker healthcheck!). Pre-download `faster-whisper` (`base` by default for fast CPU Docker) during ML image build so zero weights download at runtime. |
| **P0-5** | **Keyless / no-`.env` startup hits a login wall & 404/503 crashes!** `app/page.tsx` redirects `/` → `/staff` (login wall). Without `SESSION_SECRET`/`STAFF_PASSCODE`, `/api/demo/session` throws 503, `/staff` login throws 503, and `/demo` fails with 404 (`D16` not seeded). | `app/page.tsx`, `lib/auth.ts`, `lib/seed-demo.ts` (new), `app/api/encounters/instant/route.ts` (new), `.env.example` | Build a clean **voice-first landing page at `/`** with 3 clear doors: (1) **"Start Live Voice Intake"** (one click creates an encounter & opens `/k/[token]`), (2) **"View Clinician Demo (Ramesh, 52)"** (`/demo`, auto-seeded on first boot if DB is empty!), (3) **"Open Staff Workspace"** (`/staff`). In local/Docker dev without `.env`, auto-use safe local demo defaults (visibly badged `DEMO MODE · NO API KEYS`) instead of throwing 503, while documenting every env var in `.env.example`. |
| **P0-6** | **Without Ollama/cloud LLM, spoken answers produce 0 structured facts (`lib/speech/answer.ts`)!** | `lib/speech/answer.ts`, `lib/speech/extract-local.ts`, `lib/questions/eligible.ts`, `data/questions.json` | Add a **deterministic, quote-verified rule fallback extractor** (runs ONLY when Ollama/Gemini/Anthropic are unavailable/unconfigured, tagged clearly as rule-based) for onset/duration (`4 दिन से`), stopped/unnamed medicines (`पहले वाली दवा नहीं ले रहा`, `सफेद गोली`), and complaints—so keyless `docker compose up` populates structured Medicines, Flags, and adaptive questions (including stopped-medicine follow-up)! |

### P1 — High-Impact WisprFlow Polish (Build Right After P0)

| # | Improvement | Why Judges Love It | Target Files |
|---|---|---|---|
| **P1-1** | **Spoken Audio Prompts (TTS)** | True hands-free / low-literacy experience: Parchi actually *speaks* `"आज आपको क्या परेशानी है?"` and follow-up questions aloud (via Sarvam pre-generated `public/audio/*.mp3` if generated, OR free browser `speechSynthesis` fallback with a mute/replay toggle!). | `components/kiosk/Kiosk.tsx`, `scripts/gen-tts.ts`, `public/audio/*` |
| **P1-2** | **Real `AnalyserNode` Live Waveform + Spoken Correction Diff** | Visual proof of real microphone capture while speaking + side-by-side `"Original heard → Patient corrected"` card in the Doctor Brief so the WisprFlow correction moment jumps off the screen. | `components/kiosk/Kiosk.tsx`, `components/staff/BriefView.tsx`, `lib/brief/build.ts` |
| **P1-3** | **Optional Fast Cloud ASR Adapter (Sarvam / Groq Whisper)** | When `SARVAM_API_KEY` or `GROQ_API_KEY` is provided, transcribe in <1.5 s with better Indian-accent Hinglish accuracy; when unset, show `"Local Whisper (CPU)"` honestly and still work 100% locally. | `lib/speech/asr.ts`, `lib/pipeline/config.ts` |
| **P1-4** | **Real Hindi / Hinglish Speech Benchmark Script & Measurements** | Replace the *"Hindi accuracy has not been measured"* limitation with 6–10 real spoken Hindi/Hinglish/Indian-English test clips recorded by you, measuring latency & word/fact accuracy honestly. | `tests/live/voice-hindi.ts` (new), `docs/HANDOFF.md` |

### P2 — Stretch Only (Do NOT Delay P0/P1 or Demo Recording)

- Optional live deployment (Render / Railway / VPS or named Cloudflare tunnel — only after `docker compose up` + YouTube video + PDF deck are 100% done; never ship an unreliable quick tunnel).
- Printable 1-page Parchi summary (`@media print`).

---

## 3. Keep vs. Defer Scope Matrix

| Keep & Showcase | Keep Quietly in Backend (Optional in Demo) | Defer / Do Not Build |
|---|---|---|
| Voice-first Kiosk (`/k/[token]`) | Prescription photo upload & RapidOCR | New hospital ERP / multi-clinic billing |
| Hindi / English / Hinglish selection | Two-reader OCR/VLM verifier | ISL sign-language / 3D avatar |
| Voice complaint + Voice follow-up Q&A | Nurse source-check queue | Full diagnostic advice / drug chatbot |
| Spoken read-back & correction preservation | Buried penicillin allergy + amoxicillin class flag | Automated emergency dispatch / triage claim |
| Doctor brief + original audio playback | Live 2s polling + side-by-side Kiosk view | Mandatory login wall blocking `localhost:3000` |
| Deterministic urgent trigger pause & alert | Fixture replay mode (`D16` auto-seeded) | Mandatory Ollama pull inside Docker build |

---

## 4. Deliverables & Hard Deadlines (IST)

1. **Public GitHub Repo (`BEAST04289/Parchi_aayu`):** Clean `main` (or `scaler-wispr-round2` merged to `main`), `docker compose up --build` works from a fresh clone with NO `.env`, `.env.example` complete, no real keys committed.
2. **YouTube Demo Video (≤ 3:00, Public or Unlisted):** Real microphone, Hindi/Hinglish speech, live correction moment, follow-up question, clinician brief + audio playback + urgent stop + optional Rx cross-check.
3. **Pitch Deck PDF (≤ 30 pages, ≤ 10 MB):** Text-heavy, clear rubric coverage (`docs/PITCH_DECK.md`).
4. **Submit on `hackos.scaler.com`:** Target **30 Nov 2026 before 6:00 PM IST** (6 hours buffer before 11:59 PM IST cutoff).
