# 3-Minute YouTube Demo Script — Parchi Voice (Scaler × WisprFlow)

> **Hard Limits:** YouTube URL (Public or Unlisted—**never Private**, never Drive/Vimeo), **≤ 3:00 total runtime**.
> **Golden Rule:** Show the **live running app and a real microphone**, NOT 90 seconds of slides. Use a split screen or quick tab switch between Patient Kiosk (`390×844` mobile view or `/staff` side-by-side Kiosk) and Doctor Brief (`/staff`).

---

## Pre-Recording Checklist

1. Run from a fresh `docker compose up --build` (with NO `.env` / no paid API keys, or explicitly state if optional keys are enabled) on `http://localhost:3000`.
2. Open Chrome with microphone permission enabled and quiet background.
3. Have **Doctor Brief (`/staff`)** on the left and **Patient Voice Kiosk (`/k/[token]`)** side-by-side (using the built-in `"Show patient kiosk side-by-side"` button or two clean browser windows!).
4. Practice the Hindi/Hinglish sentences twice so speech is natural and crisp.

---

## Exact 3-Minute Shot-by-Shot Script

### 0:00 – 0:20 · The Hook & The Problem
- **On screen:** Quick visual of `http://localhost:3000` (Parchi Voice launchpad—no login wall) and click **"Start Live Voice Intake"**.
- **Narration:**
  > "In Indian OPD clinics, doctors get two minutes per patient—and spend the first 90 seconds collecting basic history because millions of patients can speak their problem in Hindi or Hinglish, but can't fill English digital forms. This is **Parchi Voice**: a voice-first intake assistant running completely locally via `docker compose up` with zero secret keys."

### 0:20 – 0:55 · Live Voice Intake in Hindi (Primary Mic Flow)
- **On screen:** Patient Kiosk (`/k/[token]`). Select **हिंदी**. Parchi speaks `"आज आपको क्या परेशानी है?"`. Tap the giant microphone button and speak clearly:
  > **"मुझे चार दिन से पेट में दर्द है। पहले वाली सफेद गोली अब नहीं ले रहा।"**
  *(Wait for live local Whisper transcript with drug-vocabulary context.)*
- **Narration:**
  > "No typing, no form fields. Parchi captures the patient's real audio, runs local Whisper speech recognition seeded with Indian medicine vocabulary, and reads back what it understood."

### 0:55 – 1:30 · The Winning Moment (Spoken Read-Back & Error Recovery)
- **On screen:** Show `"आपने कहा (रिकॉर्डिंग से लिखा गया):"` read-back card. Tap **"फिर से बोलें"** (or **"बदलें"**) to clarify/fix a detail:
  > **"तीन दिन पहले दवा बंद की थी। दवा का नाम याद नहीं है, सफेद गोली थी।"**
  Tap **"सही है"** (`That's right`).
- **Narration:**
  > "Voice recognition on accents and medicine doses isn't magic—so correction is a first-class workflow, not an afterthought. When the patient re-speaks or corrects what Parchi heard, Parchi preserves **both** the original audio recording and the corrected version so nothing is silently rewritten."

### 1:30 – 2:00 · Gap-Driven Voice Follow-Up (No Fixed Form)
- **On screen:** Skip optional papers (`"अभी पर्चे नहीं हैं — आगे बढ़ें"`). Parchi's rule engine asks a targeted follow-up question based on the gap (e.g., `"क्या आप दवा की पट्टी या डिब्बे की फोटो दिखा सकते हैं?"`). Answer **by voice** or tap **"पता नहीं"**, then tap **"पूरा करें"**.
- **Narration:**
  > "Instead of a rigid 20-field questionnaire, Parchi checks what's missing. Because an unnamed white tablet was mentioned, it asks specifically for the strip—and 'I don't know' is always valid. Parchi never guesses a drug name from pill colour."

### 2:00 – 2:35 · The 60-Second Clinician Brief + Audio Evidence
- **On screen:** Doctor Brief (`BriefView`). Click **"Review changes"**. Show:
  1. Chief complaint in original Hindi + English translation.
  2. Medicines / Open Flags (`unidentified white tablet` — `needs verification`, zero invented facts).
  3. Click the `[q2]` source chip → opens **EvidenceDrawer**. Click ▶ Play to hear the actual patient recording, and scroll down to show the **crossed-out earlier transcript & earlier audio clip**.
- **Narration:**
  > "On the doctor's screen, every clinical line links directly to its evidence. The clinician can hear the patient's exact voice in one click, see the original vs. corrected transcript, and trust that 'not mentioned' is never turned into 'no allergies'."

### 2:35 – 2:55 · Urgent Safety Interrupt (+ Optional Prescription Cross-Check)
- **On screen (2 parts, fast):**
  - *(12s)* In a fresh encounter, speak: **"अभी सीने में तेज दर्द हो रहा है।"** → Kiosk pauses immediately, red **AlertBar** fires on Staff screen → Staff clicks **Acknowledge**.
  - *(8s)* Switch briefly to `/demo` (`Ramesh, 52`) to show how adding paper prescriptions layers on top for Round 3 (buried penicillin allergy + amoxicillin flag + OCR box highlight).
- **Narration:**
  > "Urgent phrases like chest pain pause intake deterministically before any AI call—and never say 'safe to wait'. And when old paper prescriptions are also uploaded, Parchi cross-checks them against what the patient actually takes—surfacing buried allergies like penicillin before amoxicillin is prescribed. **Parchi Voice: the patient speaks, the doctor gets 60 seconds back.**"

### 2:55 – 3:00 · End Card
- **On screen:** Clean slide/footer with `github.com/BEAST04289/Parchi_aayu` · `docker compose up --build` · `Healthcare Access`.
