# Product Contract — Parchi Voice (Scaler × WisprFlow Round 2)

> **Scope note:** Product behavior and clinical guardrails for **Parchi Voice (Scaler × WisprFlow: Build for Bharat · Round 2)**.

---

## Primary Outcome

Parchi Voice replaces paper forms and English-only tapping at Indian outpatient clinics (OPDs) with a **voice-first patient intake flow** that outputs a **60-second, source-linked clinician brief**.

Every clinical statement shown to the doctor traces back to its exact origin—the patient's **stored audio recording**, **original vs. corrected transcript**, or an **uploaded prescription/lab page**.

---

## Core Surfaces

1. **Root Launchpad (`/`):**
   - Immediate keyless entry on boot (`docker compose up`) with zero login blocker:
     - **Start Live Voice Intake:** One click creates a synthetic patient encounter and enters `/k/[token]`.
     - **Try Clinician Demo:** Opens `/demo` (auto-seeded synthetic brief `D16`).
     - **Staff Workspace:** Opens `/staff` (Doctor / Nurse workspace + side-by-side Kiosk view).
2. **Patient Voice Kiosk (`/k/[token]`):**
   - **Voice-first** across BOTH initial complaint (`Tell`) and adaptive follow-up questions (`Questions`).
   - Language choices: **हिंदी (Hindi)**, **English**, and **Hinglish**.
   - Spoken prompt playback (`<audio>` or browser TTS fallback) + large push-to-talk microphone button + real `AnalyserNode` signal bars + read-back (`"मैंने यह समझा:"`) with **सही है (Confirm)** / **फिर से बोलें (Re-speak)** / **बदलें (Edit)**.
   - Text input stays collapsed/secondary (`"लिखकर बताएं"`) for noisy environments or denied microphone permissions.
   - Optional paper capture (`Papers`) — skipped smoothly by default if patient has no papers, or uploads prescriptions/labs to cross-check against spoken history.
3. **Clinician Workspace (`/staff` & read-only `/demo`):**
   - Structured brief (`BriefView`): **Attention Strip** → **Reason for Visit (with spoken audio & correction history)** → **Medicines (Documented vs. Patient Reports)** → **Recent Labs** → **Dated Timeline** → **Open Questions & Coverage** → **Citation Coverage Ledger**.
   - **Evidence Drawer (`EvidenceDrawer`):** Plays the real recorded audio clip (plus any earlier/superseded clips struck through) or displays the zoomable document page with OCR word/line boxes.
   - **Side-by-Side Mode (`KioskSide`):** Doctor/evaluator can test Patient Kiosk + live-updating Clinician Brief in a single window.

---

## Required Round 2 Feature Contract

| Feature | Working Means | Visible Proof in Demo |
|---|---|---|
| **Voice-first intake** | Primary microphone capture (`MediaRecorder`, ≤25 s) on both complaint and follow-up screens; language choice (`hi` / `en` / `hinglish`) reaches ASR | Speak natural Hindi/Hinglish without touching the keyboard; see transcript and audio saved |
| **Spoken read-back & correction** | Patient confirms, edits, or re-records (`supersedes_id`); original clip + original transcript stay immutable in history | Intentionally correct a misheard detail (`"25 ml"` → `"25 mg"` or stopped date); doctor sees corrected value AND original clip |
| **Context-aware ASR** | Drug vocabulary (`data/drugs.json` + encounter documents) passed as Whisper `initial_prompt` | Medical terms in speech get vocabulary context |
| **Adaptive voice follow-ups** | Deterministic gap engine (`lib/questions/eligible.ts`) asks up to 3 relevant questions (missing onset, unnamed tablet, stopped medicine, conflicting strength); `"पता नहीं"` & `"छोड़ें"` always work | Missing duration triggers onset question; patient answers by voice or taps `"पता नहीं"` |
| **Clinician brief & audio playback** | Pure-function brief (`lib/brief/build.ts`) updates live via 2 s polling; doctor plays patient's voice directly from the brief | Click `[q1]` chip → audio player plays exact patient clip |
| **Keyless deterministic fallback** | Without Ollama/Gemini/Anthropic, `lib/speech/answer.ts` uses quote-verified rule extraction for onset, stopped/unnamed meds, and complaints | Fresh `docker compose up` with NO `.env` produces structured brief rows, not empty cards |
| **Urgent safety interrupt** | Deterministic phrase check (`data/urgent-triggers.json`) before any AI call pauses intake and triggers staff `AlertBar` | Say `"अभी सीने में तेज दर्द हो रहा है"` → intake pauses → staff acknowledges |
| **Optional paper cross-check** | Patient/staff can optionally attach a prescription photo; two-reader verifier checks OCR vs. vision reading and flags allergies/mismatches | (Optional / Round 3 depth) Buried penicillin allergy + amoxicillin class alert appears immediately |

---

## Clinical & Safety Boundaries (Non-Negotiable)

- **No diagnosis, treatment recommendation, or dose advice.** Conflicts are phrased neutrally as questions for the doctor.
- **No pill identification by color/shape.** `"सफेद गोली"` stays `"unidentified white tablet"` (`med_reported_taking`), never guessed as a drug name.
- **No silent negation or false normals.** `"Not mentioned"` never becomes `"No allergies"`; `"पता नहीं"` never disappears.
- **Urgent triggers are narrow safety interrupts, never triage.** Never output `"safe to wait"`. Manual `"तबीयत बहुत खराब है? अभी स्टाफ को बताएं।"` button works offline/without AI.
- **Source verification ≠ clinical approval.** Nurse confirmation (`nurse_confirmed`) and doctor review (`doctor_review`) remain distinct states.
