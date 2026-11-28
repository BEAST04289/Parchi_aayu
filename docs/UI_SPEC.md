# UI Implementation Specification — Parchi Voice (Round 2)

> Reflects the actual routes (`/`, `/k/[token]`, `/staff`, `/demo`) and the voice-first UI system across patient kiosk and clinician brief screens.

---

## 1. Visual System (Already Implemented in `app/globals.css`)

- **Palette:** Calm clinic off-white (`#F6F7F4`), clean white cards (`#FFFFFF`), deep navy primary text (`#153342`), secondary slate (`#526570`), clinical teal primary action (`#146C67` / soft `#E8F3EF`), amber uncertainty (`#80501B` / `#FFF3DC`), urgent/allergy red (`#A32F35` / `#FCECEE`). No neon AI glow or flashy gradients.
- **Typography:** Inter / system sans for English; `Noto Sans Devanagari` (`deva` class) for Hindi (`20px+` body on kiosk, `16px` on staff).
- **Accessibility:** Touch targets ≥ 56 px for patient actions, visible focus rings, `aria-live` announcements for recording & urgent states, reduced motion respected.

---

## 2. Route 0: `/` — Voice-First Launchpad (Replaces Staff Login Redirect)

Currently `app/page.tsx` runs `redirect('/staff')`. For Round 2, `/` must be an **immediate, no-login-wall launchpad**:
- Header: `प parchi` wordmark + `"Voice-First Patient Intake · Build for Bharat"`.
- **Primary Hero Card:** `"Start Live Voice Intake"` button → one click creates a fresh patient encounter (`POST /api/encounters/instant`) and navigates straight to `/k/[token]` (with an optional `"Open with Side-by-Side Doctor Brief"` link!).
- **Secondary Cards:**
  - `"Clinician Brief Demo (Ramesh, 52)"` → `/demo` (auto-seeded, zero login).
  - `"Staff Workspace (Doctor / Nurse)"` → `/staff` (with clear demo passcode banner when in local/Docker demo mode).
- **Status Strip:** Calmly shows which capabilities are active (`Local Speech (Whisper)` ✓, `Database (Local PGlite)` ✓, `Optional Cloud LLM: not configured — rule fallback active`).

---

## 3. Route 1: `/k/[token]` — Voice-First Patient Kiosk (`components/kiosk/Kiosk.tsx`)

Compact header (`max-w-[680px]` centered column) with language toggle (`हिंदी` / `English` / `Hinglish`), encounter alias, persistent red help button (`"तबीयत बहुत खराब है? अभी स्टाफ को बताएं।"`), and 3-step indicator (`1. बताइए · 2. पर्चे जोड़ें · 3. जाँचें`).

### Step 1: Start (`Start`)
- Big tactile language buttons: **हिंदी** (default), **English**, **Hinglish**.
- Single-sentence consent explaining that spoken answers and papers are shared with clinic staff before seeing the doctor.
- Primary button: **"शुरू करें / Start"**.

### Step 2: Tell Us (`Tell`) — VOICE FIRST
- **Headline:** `"आज आपको क्या परेशानी है?"` (plus optional ▶ audio replay button that speaks the question aloud).
- **Subhead:** `"माइक दबाकर बोलें"` / `"Tap the microphone and speak"`.
- **Primary Control (Top, Center-Stage):** Large `VoiceAnswer` card:
  - Idle: Big teal microphone button (`min-h-[72px]`, `"🎤 बोलने के लिए दबाएँ / Tap to speak"`).
  - Recording: Red pulsing badge + elapsed seconds (`0 / 25 s`) + **real `AnalyserNode` volume bars** driven by actual microphone input + big `"■ रोकें / Stop"` button.
  - Recorded preview: `<audio controls>` player + `"यह रिकॉर्डिंग भेजें"` / `"रद्द करें"`.
  - Sending/Transcribing: Clear status `"आपकी रिकॉर्डिंग लिखी जा रही है…"` + `"Clinical vocabulary active"` hint.
- **Secondary Fallback (Below, Collapsed by Default):** Subtle button `"लिखकर बताएं / Type instead"` that expands `<textarea>` if microphone is unavailable or user prefers typing.

### Step 2B: Read-Back & Correction (`Tell` & `Questions`)
- Shows **"आपने कहा (रिकॉर्डिंग से लिखा गया):"** and the transcribed text in `22px` high-contrast card.
- Three clear actions:
  - **सही है (That's right)** — primary teal button, confirms & moves forward.
  - **फिर से बोलें (Say it again)** — primary/outlined recovery button, immediately starts fresh recording (`supersedes_id = last.id`).
  - **बदलें (Change)** — opens prefilled editable text box (`supersedes_id = last.id`).
- Both original clip + original text AND corrected clip/text remain stored and visible to the clinician.

### Step 3: Add Papers (`Papers` — Optional in Round 2)
- Same camera & gallery capture (`≤1600 px` JPEG compression) with clear skip button: **"अभी पर्चे नहीं हैं — आगे बढ़ें"** (`"No papers now — continue"`).

### Step 4: Clarify (`Questions`) — VOICE ENABLED
- **Critical Round 2 update:** Previously typing-only; MUST include the exact same `<VoiceAnswer questionId={q.id} />` voice-first card + read-back (`सही है / फिर से बोलें / बदलें`)!
- Displays one gap-driven question at a time (`"यह परेशानी कब से है?"`, `"क्या आप दवा की पट्टी दिखा सकते हैं?"`, `"आप पुरानी दवा ले रहे हैं या नए पर्चे वाली?"`, etc.) with spoken audio playback + `"क्यों पूछा"` plain reason.
- Sticky bottom bar always exposes **"पता नहीं" (Don't know)** and **"छोड़ें" (Skip)**, plus `"लिखकर बताएं"` toggle.

### Step 5: Check & Hand Over (`Check` & `Done`)
- Lists patient's confirmed spoken/typed lines with `Edit`, plus paper count, and `"पूरा करें / Finish"` button.
- Only after `POST /api/kiosk/[token]/complete` succeeds: `"आपकी जानकारी स्टाफ के देखने के लिए तैयार है।"`

---

## 4. Route 2: `/staff` & `/demo` — Clinician Brief (`components/staff/*`)

At `1366×768`: `216px` encounter rail + main brief (`max-w-[1100px]`), optional `410px` right-side live `KioskSide` iframe (`"Show patient kiosk side-by-side"`), and slide-over `EvidenceDrawer` (`max-w-[560px]`).

### Enhancements for Round 2
- **Spoken Correction Visibility in `BriefView.tsx`:** When a `BriefLine` comes from a source that superseded an earlier recording/text (`supersedes_id !== null`), display a subtle pill badge `"Corrected by patient · earlier clip preserved"` right next to `[q2]` so judges see error recovery immediately.
- **Audio Evidence in `EvidenceDrawer.tsx`:** Already plays `<audio>` for both the current clip and earlier superseded clips with strikethrough text—preserve and highlight this in the demo!
- **Viewport Verification:** Check zero horizontal overflow at `390×844` (phone kiosk) and `1366×768` (desktop staff brief).
