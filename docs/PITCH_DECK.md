# Pitch Deck Content — Parchi Voice (Scaler × WisprFlow · Build for Bharat)

> **Submission Rule Reminder:** Upload as PDF (≤ 30 pages, ≤ 10 MB). **"Only the text is read, not the images."** Ensure every slide has crisp, self-contained, selectable text (do not bake text inside screenshots/PNGs!). Never include unsupported market percentages or pretend to have live hospital deployments.

---

## Slide 1 — Title & One-Line Pitch
**Title:** Parchi Voice — Voice-First Patient Intake for Indian OPDs
**Subtitle:** Turning spoken Hindi, English, and Hinglish into a 60-second, source-linked clinician brief
**Track:** Healthcare Access · Scaler × WisprFlow Build for Bharat (Round 2)
**Builder:** Shaurya Upadhyay (Solo) · Repo: `github.com/BEAST04289/Parchi_aayu`

---

## Slide 2 — The Problem
**Headline:** Two minutes with the doctor. Ninety seconds wasted collecting basic history.

In busy Indian outpatient clinics (OPDs), consultations typically last only a few minutes, yet doctors must manually ask every patient: *"What brings you here? Since when? Which medicines are you taking? Any allergies?"*

**Why existing digital intake fails in Bharat:**
- **Typing & form barrier:** Millions of patients can explain their symptoms fluently by speaking in Hindi, Hinglish, or regional languages, but cannot navigate English-first mobile forms.
- **Unstructured voice fails clinicians:** Dumping raw speech-to-text transcripts onto a doctor creates reading fatigue, and silent ASR errors (for example, `"25 mg"` misheard as `"25 ml"`) pose clinical risk.
- **Disconnected records:** Patients often stop medicines early or carry unorganized slips from multiple clinics with buried allergy warnings.

---

## Slide 3 — Target Users & Jobs-to-be-Done
**Primary End-Users (Patients):**
- Hindi, English, and Hinglish speakers visiting outpatient clinics—especially older adults and patients uncomfortable typing on mobile forms.
- **Need:** Speak naturally in their own words, hear questions aloud, correct misunderstandings effortlessly, and say *"I don't know"* without getting stuck.

**Secondary Users (Doctors & Clinic Nurses):**
- High-volume OPD physicians and nursing staff in Tier-1/2/3 private clinics and diagnostic OPDs.
- **Need:** A concise, scannable brief readable in 60 seconds where every line links straight back to the patient's original voice clip or paper source.

---

## Slide 4 — The Solution: Parchi Voice
**Headline:** Speak naturally. Confirm what Parchi heard. Hand the doctor a verifiable brief.

1. **Voice-First Kiosk (`/k/[token]`):** One question at a time in Hindi, English, or Hinglish. Push-to-talk captures real audio; spoken read-back lets the patient confirm (`सही है`), re-speak (`फिर से बोलें`), or edit (`बदलें`).
2. **Context-Aware ASR:** Speech transcription is seeded with Indian medicine vocabulary (`initial_prompt` from known drugs and uploaded papers).
3. **Gap-Driven Adaptive Questions:** Instead of a static 20-field questionnaire, deterministic rules ask only up to 3 targeted follow-ups (missing onset, unnamed tablet, stopped medicine, or prescription strength mismatch).
4. **Source-Linked Clinician Brief (`/staff`):** Organizes Chief Complaint, Medicines (Documented vs. Patient-Reported), Open Uncertainties, Urgent Alerts, and a Citation Coverage Ledger—with 1-click audio playback.

---

## Slide 5 — Why It's Safe & Different (No Hallucinations)
**Headline:** A trust workflow, not a generic wrapper around an LLM.

- **Original + Corrected Preserved:** When a patient corrects a misheard answer, Parchi never deletes the original recording or transcript—the doctor can inspect both.
- **Explicit Uncertainty Over Guessing:** Saying *"white tablet"* stays recorded as `"unidentified white tablet"`—Parchi never guesses drug names by pill color.
- **"Not Mentioned" ≠ "No Allergies":** Missing information stays in **Open Questions** rather than turning into false clinical negatives.
- **No Diagnosis or Prescribing:** Discrepancies (e.g., stopped medicines, conflicting strengths, buried allergy vs. prescription class) are surfaced strictly for clinician review.
- **Deterministic Safety Interrupt:** Acute urgent phrases (e.g., chest pain, breathing distress) trigger an immediate pause and staff alert before any AI model runs, and never declare *"safe to wait"*.

---

## Slide 6 — Architecture & Keyless Local-First Design
**Headline:** Runs end-to-end with `docker compose up` and zero paid API keys.

- **Frontend & API:** Next.js 16 (App Router, React 19, TypeScript, Tailwind CSS)
- **Speech Recognition (`services/ml`):** Local Python service running `faster-whisper` (CPU) with drug-vocabulary prompting + `RapidOCR` (ONNX PP-OCR) for optional paper cross-checking.
- **Database:** Embedded `PGlite` (Postgres in local volume `.data/pglite`) with an 8-table append-only revision schema (`encounters`, `blobs`, `sources`, `facts`, `questions`, `events`, `alerts`, `replays`), switchable to managed Postgres via `DATABASE_URL`.
- **Extraction & Fallbacks:** Supports local Ollama (`qwen3-vl:4b-instruct`) or optional cloud APIs (Gemini / Anthropic / Sarvam), backed by a deterministic quote-verified rule extractor so the entire intake flow works with zero external credentials.

---

## Slide 7 — Third-Party Dependencies, Costs & Availability Risks

| Dependency | Role | Pricing / Cost Model | Availability & Technical Risk | Built-In Mitigation |
|---|---|---|---|---|
| **faster-whisper** (local CPU) | Primary speech-to-text | \$0 (MIT / open-source weights) | Higher CPU latency (~5–11 s/clip) and noisy Hinglish errors | Vocabulary `initial_prompt`, asynchronous English translation, patient read-back/correction, optional cloud STT hook |
| **RapidOCR / ONNX Runtime** | Optional Rx/lab OCR | \$0 (Apache-2.0) | Cursive handwriting errors | Optional in Round 2 flow; token-level verifier routes mismatches to Nurse Queue |
| **PGlite / Postgres** | Storage of encounters, audio blobs, facts | \$0 (open-source local) or standard cloud DB hosting | PGlite is single-process local | Same SQL schema works directly on managed Postgres via `DATABASE_URL` |
| **Ollama / Qwen3-VL** (optional) | Local structured extraction | \$0 (local compute) | Requires ~4+ GB RAM/VRAM; cold starts slow | Completely optional; deterministic rule fallback extracts core intake facts without any LLM |
| **Sarvam AI / Gemini / Anthropic** (optional) | Indian TTS/STT or cloud VLM extraction | Usage-based / free tiers | API quotas, internet dependency, billing keys | Never required to boot or run core voice flow; explicit `"not configured"` states + local fallbacks |

---

## Slide 8 — Addressable Market (How Many Users & Clinics There Could Be)
**Headline:** India has digitized OPD check-in. Pre-consultation history intake is still uncaptured.

- **Verified National Public Health Footprint (MoHFW / NHA PIB Releases):**
  - **Registered Medical Doctors (`Indian Medical Register`, PIB 24 July 2026):** **15.35 lakh** (`15,35,155`) registered doctors across India, alongside **7.52 lakh** (`7,51,768`) registered **AYUSH practitioners** (24 July 2026).
  - **Health Facility Registry (`ABDM HFR`, PIB 20 July 2026):** **5.36 lakh** registered health facilities nationwide *(includes hospitals, clinics, pharmacies, and blood banks—not exclusively OPD clinics)*.
  - **Digital OPD Check-In Adoption (`Scan and Register`, formerly *Scan and Share*, PIB 7 August 2026):** Over **25 crore** OPD queue registrations across **30,800+** participating facilities (~**4 lakh registrations/day**).
- **Defensible Market-Gap Positioning:**
  - *India has demonstrated large-scale adoption of digital OPD registration. Parchi addresses an adjacent workflow: capturing, verifying and structuring the patient's pre-consultation history through natural speech.*
- **Explicit Bottom-Up Market Estimate (Pilot Projection Assumptions):**
  - `Annual encounters = Target clinics × Daily OPD patients × Operating days`
  - Illustrative pilot projection (*assumptions; does not equate registered doctors, HFR facilities, and OPD registrations as interchangeable TAM measures*): **100** target independent clinics × **50** daily OPD patients/clinic × **300** operating days/year = **15,00,000 (1.5M) annual voice intakes**.
- **Why existing tools miss this workflow:**
  - *Enterprise Hospital HMIs / EHRs:* Built for billing & desktop data-entry clerks, too slow/expensive for small OPD desks, and require English typing.
  - *Generic LLM chat apps:* Have no structured patient-to-doctor handoff, no audio provenance, and hallucinate when speech is ambiguous.

---

## Slide 9 — Go-to-Market Plan
**Phase 1 — Local Clinic Validation (Months 1–2):**
- Shadow and pilot with 2–3 neighborhood private OPD clinics (general physicians / medicine OPDs) using synthetic then consented pilot workflows.
- Measure real operational metrics: patient intake completion rate by voice, ASR correction rate, time-to-read brief, and clinician usability feedback.

**Phase 2 — Vernacular Accuracy & Hybrid Cloud/Edge (Months 3–5):**
- Expand tested speech coverage beyond Hindi/Hinglish/Indian English to top regional OPD languages (Marathi, Tamil, Bengali, Gujarati) via Sarvam / fine-tuned Whisper adapters.
- Package low-cost tablet kiosk + optional clinic thermal/"parchi" printout mode.

**Phase 3 — Ecosystem & ABDM Alignment (Months 6–12):**
- Align encounter export with ABHA **Scan and Register** / FHIR-structured OPD summaries (explicitly on roadmap; not claimed as live today) and partner with clinic management software vendors as a voice intake module.

---

## Slide 10 — Prototype Status, Honest Limitations & Round 3 Roadmap
**What Works Today (Verified in Repo):**
- Working Next.js 16 + PGlite + Python `faster-whisper` (`small`) & `RapidOCR` Docker Compose stack (`docker compose up --build -d`) starting cleanly with zero `.env` or secret keys (`speech_ready: true`, PGlite persistence verified across container restarts, `0` `npm audit` vulnerabilities).
- Voice-first Kiosk (`Tell` + adaptive `Questions`), language pass-through (`hi` / `en` / `hinglish`), spoken read-back & original-preserving correction, keyless rule extraction, and source-linked Doctor Brief verified end-to-end (desktop `1366×768`, tablet `768×1024`, mobile `390×844`).
- Automated test suite: **78/78 unit tests** (verifier, Flow Auto-Edit, dictionary bounds, Hinglish/Hindi/English negation & backtrack guards, dates, identity, brief hashing) and **22/22 headless Edge E2E gates** (`tests/e2e/gate.ts`).

**Honest Limitations Today:**
- Prototype only—not clinically validated and not a medical device.
- CPU Whisper latency ranges from single-digit seconds on short clips up to ~22–23 s on longer ~25 s clips; **real human physical-microphone tests** across live Hindi/Hinglish speakers are still outstanding (only neural TTS / pre-recorded browser capture clips tested in automation so far).
- In our benchmark with local Whisper `small`, Hinglish mode phonetically Devanagari-ized English words (`"stomach pain"` -> `"स्तमक पेन"`), which read cleanly for clinicians but bypasses rule-only Latin drug extraction without an optional LLM.
- Browser `MediaRecorder` requires HTTPS (or `localhost`) for microphone permissions on mobile devices.

**Round 3 Roadmap (If Shortlisted):**
- Multi-clinic concurrency on managed Postgres, real-clinic speaker benchmarks across Indian accents/regional languages, optional fast Indian STT adapters (e.g. Sarvam) for Hinglish code-switching, and full fusion with two-reader prescription OCR reconciliation + buried-allergy alerts.
