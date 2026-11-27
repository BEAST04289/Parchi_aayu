'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { api, ApiError, timeHM } from '@/lib/client';

type Lang = 'hi' | 'en' | 'hinglish';
type Step = 'start' | 'tell' | 'papers' | 'questions' | 'check' | 'done';
interface KState {
  encounter: { alias: string; patient_name: string; language: Lang; status: 'intake' | 'paused_urgent' | 'ready'; intake_started: boolean; intake_completed: boolean };
  pages: { id: string; label: string; status: string; readability: string; identity: string; error: string | null; seq: number }[];
  answers: { id: string; label: string; kind: string; status: string; text: string | null; supersedes_id: string | null; created_at: string }[];
  open_alert: { id: string; requested_at: string; delivered: boolean; acked: boolean; acked_by: string | null } | null;
  server_time: string;
}

const T: Record<string, { hi: string; en: string; hinglish: string }> = {
  help: { hi: 'तबीयत बहुत खराब है? अभी स्टाफ को बताएं।', en: 'Feeling very unwell? Tell the staff now.', hinglish: 'Tabiyat zyada kharab hai? Abhi staff ko batayein.' },
  consent: { hi: 'आपकी बातें और पर्चे डॉक्टर से मिलने से पहले क्लिनिक स्टाफ को दिखाए जाएँगे।', en: 'What you tell us and your papers will be shown to the clinic staff before you see the doctor.', hinglish: 'Aapki baatein aur papers doctor se milne se pehle clinic staff ko dikhaye jayenge.' },
  begin: { hi: 'शुरू करें', en: 'Start', hinglish: 'Shuru karein' },
  ask: { hi: 'आज आपको क्या परेशानी है?', en: 'What problem brings you here today?', hinglish: 'Aaj aapko kya problem hai?' },
  askSub: { hi: 'माइक दबाकर आराम से बोलें — हिंदी, इंग्लिश या हिंग्लिश में।', en: 'Tap the microphone and speak naturally.', hinglish: 'Mic dabakar aaram se bolein — Hindi ya English mein.' },
  orType: { hi: 'या लिखकर बताएं (वैकल्पिक)', en: 'Or type instead (optional)', hinglish: 'Ya likhkar batayein (optional)' },
  recStart: { hi: '🎤 बोलने के लिए दबाएँ', en: '🎤 Tap to speak', hinglish: '🎤 Bolne ke liye dabayein' },
  recStop: { hi: '■ रोकें', en: '■ Stop', hinglish: '■ Rokein' },
  recCancel: { hi: 'रद्द करें', en: 'Cancel', hinglish: 'Cancel' },
  recSend: { hi: 'यह रिकॉर्डिंग भेजें', en: 'Send this recording', hinglish: 'Recording bhejein' },
  recAgain: { hi: 'फिर से बोलें', en: 'Record again', hinglish: 'Phir se bolein' },
  recording: { hi: 'सुन रहे हैं… बोलिए', en: 'Listening… speak now', hinglish: 'Sun rahe hain… boliye' },
  recListen: { hi: 'भेजने से पहले सुन लें:', en: 'Listen before sending:', hinglish: 'Bhejne se pehle sun lein:' },
  recSending: { hi: 'भेजा जा रहा है, लिखा जा रहा है…', en: 'Sending and transcribing…', hinglish: 'Bheja ja raha hai, likha ja raha hai…' },
  said: { hi: 'मैंने यह समझा (रिकॉर्डिंग से लिखा गया):', en: 'Here is what I understood (from your voice):', hinglish: 'Maine yeh samjha (aapki aawaz se):' },
  transcribing: { hi: 'आपकी आवाज़ लिखी जा रही है… कृपया रुकें।', en: 'Transcribing your voice… please wait.', hinglish: 'Aapki aawaz likhi ja rahi hai…' },
  noTranscript: { hi: 'लिखित रूप नहीं बन पाया। आपकी रिकॉर्डिंग स्टाफ के लिए सहेजी गई है। कृपया फिर से बोलें या लिखकर बताएं।', en: 'Transcript unavailable. Your recording is saved for staff. Please record again or type your answer.', hinglish: 'Transcript nahi ban paya. Recording saved hai. Phir se bolein ya type karein.' },
  typeInstead: { hi: 'लिखकर बताएं', en: 'Type instead', hinglish: 'Type karein' },
  micDenied: { hi: 'माइक की अनुमति नहीं मिली। कृपया नीचे लिखकर बताएं।', en: 'Microphone permission was denied. Please type below.', hinglish: 'Mic permission nahi mili. Neeche type karein.' },
  micMissing: { hi: 'माइक नहीं मिला। कृपया नीचे लिखकर बताएं।', en: 'No microphone found. Please type below.', hinglish: 'Mic nahi mila. Neeche type karein.' },
  micUnsupported: { hi: 'इस डिवाइस पर रिकॉर्डिंग नहीं हो सकती। कृपया नीचे लिखकर बताएं।', en: 'Recording is not supported on this device. Please type below.', hinglish: 'Is device par recording supported nahi hai. Neeche type karein.' },
  micFailed: { hi: 'रिकॉर्डिंग शुरू नहीं हो पाई। कृपया नीचे लिखकर बताएं।', en: 'Recording could not start. Please type below.', hinglish: 'Recording start nahi ho payi. Neeche type karein.' },
  placeholder: { hi: 'अपनी बात यहाँ लिखें…', en: 'Write here…', hinglish: 'Apni baat yahan likhein…' },
  send: { hi: 'भेजें', en: 'Send', hinglish: 'Bhejein' },
  readback: { hi: 'मैंने यह समझा:', en: 'Here is what you wrote:', hinglish: 'Maine yeh samjha:' },
  ok: { hi: 'सही है', en: "That's right", hinglish: 'Sahi hai' },
  edit: { hi: 'बदलें', en: 'Change', hinglish: 'Badlein' },
  save: { hi: 'सेव करें', en: 'Save', hinglish: 'Save karein' },
  papers: { hi: 'क्या आपके पास पुराने पर्चे या रिपोर्ट हैं? (वैकल्पिक)', en: 'Do you have old prescriptions or reports? (Optional)', hinglish: 'Kya aapke paas purane parche ya reports hain? (Optional)' },
  papersSub: { hi: 'फोटो जोड़ें, या बिना पर्चों के आगे बढ़ें।', en: 'Add photos to cross-check with your voice, or skip ahead.', hinglish: 'Photo add karein, ya bina papers ke aage badhein.' },
  camera: { hi: 'फोटो लें', en: 'Take photo', hinglish: 'Photo lein' },
  gallery: { hi: 'गैलरी से चुनें', en: 'Choose from gallery', hinglish: 'Gallery se chunein' },
  skip: { hi: 'अभी पर्चे नहीं हैं — आगे बढ़ें', en: 'No papers now — continue', hinglish: 'Abhi parche nahi hain — aage badhein' },
  next: { hi: 'आगे बढ़ें', en: 'Continue', hinglish: 'Aage badhein' },
  check: { hi: 'एक बार देख लीजिए, सब सही है?', en: 'Please check: is everything correct?', hinglish: 'Ek baar check kar lijiye, sab sahi hai?' },
  finish: { hi: 'पूरा करें', en: 'Finish', hinglish: 'Poora karein' },
  done: { hi: 'आपकी जानकारी स्टाफ के देखने के लिए तैयार है। कृपया अपनी बारी का इंतज़ार करें।', en: 'Your information is ready for staff review. Please wait for your turn.', hinglish: 'Aapki jaankari staff ko bhej di gayi hai. Apni baari ka intezaar karein.' },
  retry: { hi: 'फिर से कोशिश करें', en: 'Try again', hinglish: 'Phir try karein' },
  nearby: { hi: 'अगर कोई तुरंत न आए, तो पास के स्टाफ को अभी बताएं।', en: 'If no one comes right away, tell nearby staff now.', hinglish: 'Agar koi turant na aaye, to paas ke staff ko abhi batayein.' },
  offline: { hi: 'नेटवर्क नहीं है। कृपया पास के स्टाफ को अभी बताएं।', en: 'No network. Please tell nearby staff now.', hinglish: 'Network nahi hai. Paas ke staff ko abhi batayein.' },
  reqStored: { hi: 'आपका अनुरोध दर्ज हो गया है। स्टाफ की स्क्रीन तक पहुँचाया जा रहा है।', en: 'Your request is recorded and is being sent to the staff screen.', hinglish: 'Aapka request record ho gaya hai, staff screen par ja raha hai.' },
  reqDelivered: { hi: 'आपका अनुरोध स्टाफ की स्क्रीन पर पहुँच गया है।', en: 'Your request has reached the staff screen.', hinglish: 'Aapka request staff ki screen par pahunch gaya hai.' },
  reqAcked: { hi: 'स्टाफ ने आपका अनुरोध देख लिया है।', en: 'Staff acknowledged your request.', hinglish: 'Staff ne aapka request dekh liya hai.' },
  paused: { hi: 'जानकारी भरना रोक दिया गया है। स्टाफ इसे फिर से शुरू करेंगे।', en: 'Intake is paused. Staff will resume it.', hinglish: 'Intake roka gaya hai. Staff isse phir shuru karenge.' },
};

const STAGES: Record<Lang, string[]> = {
  hi: ['बोलकर बताइए', 'पर्चे (वैकल्पिक)', 'जाँचें'],
  hinglish: ['Voice Intake', 'Papers (Opt.)', 'Confirm'],
  en: ['Tell us', 'Add papers', 'Check'],
};

const PAGE_LABEL: Record<string, { hi: string; en: string }> = {
  sending: { hi: 'भेजा जा रहा है', en: 'sending' },
  uploaded: { hi: 'भेजा गया', en: 'received' },
  processing: { hi: 'पढ़ा जा रहा है', en: 'reading' },
  done: { hi: 'पढ़ लिया', en: 'read' },
  partial: { hi: 'कुछ हिस्सा पढ़ा', en: 'partly read' },
  unreadable: { hi: 'दोबारा फोटो लें', en: 'needs retake' },
  failed: { hi: 'प्रोसेस नहीं हो पाया', en: 'processing failed' },
  identity: { hi: 'पहचान जाँच', en: 'identity check' },
  upload_failed: { hi: 'भेजा नहीं जा सका', en: 'upload failed' },
};

/** Free spoken prompt playback with voice-availability check; never throws or blocks text intake. */
function speakPromptText(text: string, lang: Lang, enabled: boolean): boolean {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const targetPrefix = lang === 'en' ? 'en' : 'hi';
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
    // If voices are populated and none supports Hindi/target language, degrade silently to text.
    if (voices.length > 0 && !match && lang !== 'en') return false;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (match) u.voice = match;
    u.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
    u.rate = 0.96;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

async function compress(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('compress failed'))), 'image/jpeg', 0.85));
}

export default function Kiosk({ token }: { token: string }) {
  const [st, setSt] = useState<KState | null>(null);
  const [lang, setLang] = useState<Lang>('hi');
  const [step, setStep] = useState<Step>('start');
  const [voiceOut, setVoiceOut] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [netDown, setNetDown] = useState(false);
  const [lastOk, setLastOk] = useState<string | null>(null);
  const [helpState, setHelpState] = useState<'idle' | 'sending' | 'failed'>('idle');
  const t = (k: keyof typeof T) => T[k][lang] ?? T[k].hi;
  const base = `/api/kiosk/${token}`;

  const refresh = useCallback(async () => {
    try {
      const s = await api<KState>(`${base}/state`);
      setSt(s); setNetDown(false); setLastOk(s.server_time); setLoadErr(null);
      return s;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setLoadErr('यह लिंक मान्य नहीं है। / This link is not valid.');
      else setNetDown(true);
      return null;
    }
  }, [base]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh().then((s) => {
      if (!s) return;
      setLang(s.encounter.language);
      const saved = typeof window !== 'undefined' ? sessionStorage.getItem(`parchi-step-${token}`) as Step | null : null;
      setStep(s.encounter.intake_completed ? 'done' : saved ?? (s.encounter.intake_started ? 'tell' : 'start'));
    });
    const iv = setInterval(refresh, 2000);
    return () => {
      clearInterval(iv);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [refresh, token]);

  const go = (s: Step) => { setStep(s); try { sessionStorage.setItem(`parchi-step-${token}`, s); } catch { /* private mode */ } window.scrollTo(0, 0); };

  const requestHelp = async () => {
    setHelpState('sending');
    try { await api(`${base}/help`, { method: 'POST' }); setHelpState('idle'); await refresh(); }
    catch { setHelpState('failed'); }
  };

  if (loadErr) return <main className="mx-auto max-w-[680px] p-6 text-[20px]">{loadErr}</main>;
  if (!st) return <main className="mx-auto max-w-[680px] p-6 text-[20px] deva">{netDown ? T.offline.hi : 'लोड हो रहा है…'}</main>;

  const paused = st.encounter.status === 'paused_urgent' || !!st.open_alert;
  const stageIdx = step === 'tell' ? 0 : step === 'papers' || step === 'questions' ? 1 : step === 'check' ? 2 : -1;

  return (
    <div className={clsx('min-h-screen pb-28', lang !== 'en' && 'deva')} lang={lang === 'en' ? 'en' : 'hi'}>
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur">
        <div className="mx-auto flex max-w-[680px] flex-wrap items-center gap-2">
          <Link href="/" target="_top" className="flex items-center gap-2 hover:opacity-80" title="Back to Parchi Home">
            <span aria-hidden className="deva grid h-8 w-8 place-items-center rounded-lg bg-ink text-[17px] font-bold text-white shadow-card">प</span><span className="text-[20px] font-bold tracking-tight text-ink">parchi</span>
          </Link>
          <span className="text-[14px] text-ink-2">{st.encounter.alias}</span>
          <Link href="/staff" target="_top" className="rounded-full border border-teal/40 bg-teal-soft px-2.5 py-1 text-[12px] font-semibold text-teal hover:border-teal" data-testid="kiosk-doctor-link">
            {lang === 'en' ? 'Doctor View →' : 'डॉक्टर स्क्रीन →'}
          </Link>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const next = !voiceOut;
                setVoiceOut(next);
                if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
              }}
              aria-pressed={voiceOut}
              title={voiceOut ? 'Spoken prompts on' : 'Spoken prompts muted'}
              className="rounded-[12px] border border-line bg-surface px-2.5 py-1.5 text-[14px]"
            >
              {voiceOut ? '🔊' : '🔇'}
            </button>
            <div className="flex rounded-[12px] border border-line text-[14px]">
              <button onClick={() => setLang('hi')} className={clsx('px-2.5 py-1.5 deva', lang === 'hi' && 'rounded-[12px] bg-teal text-white')} aria-pressed={lang === 'hi'}>हिंदी</button>
              <button onClick={() => setLang('hinglish')} className={clsx('px-2.5 py-1.5', lang === 'hinglish' && 'rounded-[12px] bg-teal text-white')} aria-pressed={lang === 'hinglish'}>Hinglish</button>
              <button onClick={() => setLang('en')} className={clsx('px-2.5 py-1.5', lang === 'en' && 'rounded-[12px] bg-teal text-white')} aria-pressed={lang === 'en'}>English</button>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-2 max-w-[680px]">
          <button onClick={requestHelp} disabled={helpState === 'sending'} data-testid="help"
            className="w-full rounded-[12px] border-2 border-red bg-red-soft px-3 py-2 text-left text-[17px] font-semibold text-red">
            {t('help')}
          </button>
          {helpState === 'failed' && !paused && <HelpFailed text={t('offline')} retry={t('retry')} onRetry={requestHelp} />}
        </div>
        {stageIdx >= 0 && !paused && (
          <ol className="mx-auto mt-2 flex max-w-[680px] gap-2 text-[14px]" aria-label="Steps">
            {STAGES[lang].map((s, i) => <li key={s} className={clsx('rounded-full px-3 py-0.5', i === stageIdx ? 'bg-teal text-white' : 'bg-page text-ink-2')} aria-current={i === stageIdx ? 'step' : undefined}>{i + 1}. {s}</li>)}
          </ol>
        )}
      </header>

      <main className="mx-auto max-w-[680px] px-4 pt-5 text-[20px] leading-[1.5]">
        {paused ? (
          <UrgentWait st={st} t={t} netDown={netDown} lastOk={lastOk} helpFailed={helpState === 'failed'} onRetry={requestHelp} />
        ) : step === 'start' ? (
          <Start t={t} lang={lang} setLang={setLang} onStart={async () => {
            try {
              await api(`${base}/start`, { method: 'POST', json: { language: lang } });
              speakPromptText(T.ask[lang], lang, voiceOut);
              go('tell');
            } catch (e) { alert((e as Error).message); }
          }} />
        ) : step === 'tell' ? (
          <Tell t={t} lang={lang} voiceOut={voiceOut} base={base} answers={st.answers} onNext={() => go('papers')} refresh={refresh} />
        ) : step === 'papers' ? (
          <Papers t={t} lang={lang} base={base} pages={st.pages} onNext={() => go('questions')} refresh={refresh} />
        ) : step === 'questions' ? (
          <Questions t={t} lang={lang} voiceOut={voiceOut} base={base} onDone={() => go('check')} refresh={refresh} />
        ) : step === 'check' ? (
          <Check t={t} lang={lang} base={base} st={st} onEdit={() => go('tell')} onPapers={() => go('papers')} onDone={() => go('done')} />
        ) : (
          <section className="grid gap-4" data-testid="done">
            <p className="rounded-[12px] border border-teal bg-teal-soft p-4 text-[22px]">{t('done')}</p>
            <div className="flex flex-wrap gap-2 text-[15px]">
              <Link href="/staff" target="_top" className="rounded-xl bg-teal px-4 py-2.5 font-semibold text-white shadow-card">
                {lang === 'en' ? 'Open Doctor Brief (/staff) →' : 'डॉक्टर ब्रीफ देखें (/staff) →'}
              </Link>
              <Link href="/" target="_top" className="rounded-xl border border-line bg-surface px-4 py-2.5 font-medium text-ink">
                {lang === 'en' ? '← Back to Home' : '← होम पेज पर जाएँ'}
              </Link>
            </div>
          </section>
        )}
        {netDown && !paused && <p className="mt-4 rounded-[12px] bg-amber-soft p-3 text-amber">{t('offline')}</p>}
      </main>
    </div>
  );
}

function HelpFailed({ text, retry, onRetry }: { text: string; retry: string; onRetry: () => void }) {
  return (
    <div className="mt-2 rounded-[12px] bg-red px-3 py-2 text-[18px] font-semibold text-white" role="alert" data-testid="help-failed">
      {text} <button onClick={onRetry} className="ml-2 rounded bg-white px-2 py-0.5 text-[15px] text-red">{retry}</button>
    </div>
  );
}

function UrgentWait({ st, t, netDown, lastOk, helpFailed, onRetry }: { st: KState; t: (k: keyof typeof T) => string; netDown: boolean; lastOk: string | null; helpFailed: boolean; onRetry: () => void }) {
  const a = st.open_alert;
  return (
    <section className="rounded-[12px] border-2 border-red bg-surface p-5" data-testid="urgent-wait" aria-live="assertive">
      <p className="text-[24px] font-semibold" data-testid="urgent-status">{!a ? t('reqStored') : a.acked ? t('reqAcked') : a.delivered ? t('reqDelivered') : t('reqStored')}</p>
      <p className="mt-3 text-[20px] font-semibold text-red">{t('nearby')}</p>
      <p className="mt-3 text-[17px] text-ink-2">{t('paused')}</p>
      {(netDown || helpFailed) && <HelpFailed text={t('offline')} retry={t('retry')} onRetry={onRetry} />}
      {netDown && lastOk && <p className="mt-2 text-[15px] text-ink-2">Last update {timeHM(lastOk)}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[14px]">
        <Link href="/staff" target="_top" className="rounded-lg bg-ink px-3.5 py-2 font-semibold text-white hover:opacity-90">
          Open Doctor / Staff Screen (/staff) to Acknowledge &amp; Resume →
        </Link>
        <Link href="/" target="_top" className="rounded-lg border border-line bg-page px-3.5 py-2 font-medium text-ink">
          ← Back to Home
        </Link>
      </div>
    </section>
  );
}

function Start({ t, lang, setLang, onStart }: { t: (k: keyof typeof T) => string; lang: Lang; setLang: (l: Lang) => void; onStart: () => void }) {
  return (
    <section className="grid gap-4">
      <div className="grid grid-cols-3 gap-2.5">
        <button onClick={() => setLang('hi')} className={clsx('min-h-[68px] rounded-[12px] border-2 text-[20px] font-semibold deva', lang === 'hi' ? 'border-teal bg-teal-soft shadow-card' : 'border-line bg-surface')}>हिंदी</button>
        <button onClick={() => setLang('hinglish')} className={clsx('min-h-[68px] rounded-[12px] border-2 text-[19px] font-semibold', lang === 'hinglish' ? 'border-teal bg-teal-soft shadow-card' : 'border-line bg-surface')}>Hinglish</button>
        <button onClick={() => setLang('en')} className={clsx('min-h-[68px] rounded-[12px] border-2 text-[19px] font-semibold', lang === 'en' ? 'border-teal bg-teal-soft shadow-card' : 'border-line bg-surface')}>English</button>
      </div>
      <p className="rounded-[12px] border border-line bg-surface p-4 shadow-card">{t('consent')}</p>
      <BottomBar><button onClick={onStart} className="min-h-[56px] w-full rounded-[12px] bg-teal text-[22px] font-semibold text-white">{t('begin')}</button></BottomBar>
    </section>
  );
}

interface VoiceSentResult {
  id: string;
  text: string | null;
  paused?: boolean;
  backtrackDetected?: boolean;
  error: string | null;
}

function Tell({ t, lang, voiceOut, base, answers, onNext, refresh }: { t: (k: keyof typeof T) => string; lang: Lang; voiceOut: boolean; base: string; answers: KState['answers']; onNext: () => void; refresh: () => Promise<unknown> }) {
  const current = answers.filter((a) => !answers.some((b) => b.supersedes_id === a.id));
  const last = current[current.length - 1];
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [rerecord, setRerecord] = useState<string | null>(null);
  const [voiceErr, setVoiceErr] = useState<string | null>(null);
  const [backtrackHint, setBacktrackHint] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const spokenRef = useRef(false);
  useEffect(() => {
    if (!spokenRef.current && !last && voiceOut) {
      spokenRef.current = true;
      speakPromptText(t('ask'), lang, voiceOut);
    }
  }, [last, lang, t, voiceOut]);

  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true); setErr(null);
    try {
      await api(`${base}/answers`, { method: 'POST', json: { text, supersedes_id: editing } });
      setText(''); setEditing(null); setBacktrackHint(false); await refresh();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const afterVoice = async (r: VoiceSentResult) => {
    setRerecord(null);
    setVoiceErr(r.error);
    setBacktrackHint(!!r.backtrackDetected);
    await refresh();
  };

  if (rerecord) {
    return (
      <section className="grid gap-3">
        <h1 className="text-[28px] font-semibold">{t('recAgain')}</h1>
        <VoiceAnswer t={t} lang={lang} base={base} supersedesId={rerecord} onSent={afterVoice} onMicError={() => { setRerecord(null); setTimeout(() => area.current?.focus(), 0); }} autoStart />
        <button onClick={() => setRerecord(null)} className="min-h-[48px] rounded-[12px] border-2 border-line bg-surface text-[18px]">{t('recCancel')}</button>
      </section>
    );
  }

  if (last && editing === null && !text) {
    const clip = last.kind === 'clip';
    return (
      <section className="grid gap-3" data-testid="readback">
        <h1 className="text-[28px] font-semibold">{clip ? t('said') : t('readback')}</h1>
        {clip && last.status === 'processing' ? (
          <p className="flex items-center gap-2 rounded-[12px] border border-line bg-surface p-4 text-[19px] text-ink-2" role="status" data-testid="transcribing"><span aria-hidden className="h-3 w-3 animate-pulse rounded-full bg-teal" />{t('transcribing')}</p>
        ) : clip && !last.text ? (
          <p className="rounded-[12px] border border-amber/40 bg-amber-soft p-4 text-[19px] text-amber" role="alert" data-testid="no-transcript">{voiceErr ? `${voiceErr} ` : ''}{t('noTranscript')}</p>
        ) : (
          <div className="grid gap-2">
            <p className="rounded-[12px] border-2 border-teal/30 bg-surface p-4 text-[22px] shadow-card" data-testid="readback-text">{last.text}</p>
            {backtrackHint && (
              <p className="rounded-[12px] bg-teal-soft px-3 py-2 text-[15px] text-teal">
                {lang === 'en' ? 'Self-correction detected — please confirm or adjust below.' : 'बोलते समय सुधार पहचाना गया — कृपया पुष्टि करें या बदलें।'}
              </p>
            )}
          </div>
        )}
        <BottomBar>
          {clip && last.status === 'processing' ? null : clip && !last.text ? (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => { setEditing(last.id); setText(''); setTimeout(() => area.current?.focus(), 0); }} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[20px]">{t('typeInstead')}</button>
              <button onClick={() => setRerecord(last.id)} className="min-h-[56px] rounded-[12px] bg-teal text-[20px] font-semibold text-white" data-testid="rerecord">{t('recAgain')}</button>
            </div>
          ) : (
            <div className={clsx('grid gap-3', clip ? 'grid-cols-3' : 'grid-cols-2')}>
              <button onClick={() => { setEditing(last.id); setText(last.text ?? ''); setTimeout(() => area.current?.focus(), 0); }} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[20px]">{t('edit')}</button>
              {clip && <button onClick={() => setRerecord(last.id)} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[18px]" data-testid="rerecord">{t('recAgain')}</button>}
              <button onClick={onNext} className="min-h-[56px] rounded-[12px] bg-teal text-[20px] font-semibold text-white">{t('ok')}</button>
            </div>
          )}
        </BottomBar>
      </section>
    );
  }

  return (
    <section className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[30px] font-semibold leading-tight">{t('ask')}</h1>
          <p className="mt-1 text-[17px] text-ink-2">{t('askSub')}</p>
        </div>
        <button
          type="button"
          onClick={() => speakPromptText(t('ask'), lang, true)}
          className="shrink-0 rounded-full border border-teal/40 bg-teal-soft px-3 py-1.5 text-[15px] font-medium text-teal"
          aria-label="Listen to question"
        >
          ▶ {lang === 'en' ? 'Listen' : 'सुनें'}
        </button>
      </div>

      {/* Voice-first hero control */}
      {!editing && (
        <div className="grid gap-2 rounded-[14px] border-2 border-teal/35 bg-surface p-4 shadow-lift">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-teal">
            <span>🎙️ {lang === 'en' ? 'Voice-first intake' : 'बोलकर बताएं'}</span>
            <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-[12px]">Context dictionary active</span>
          </div>
          <VoiceAnswer
            t={t}
            lang={lang}
            base={base}
            supersedesId={null}
            onSent={afterVoice}
            onMicError={() => setTimeout(() => area.current?.focus(), 0)}
          />
        </div>
      )}

      {/* Secondary text fallback (kept visible for accessibility & mic-denied fallback) */}
      <div className="grid gap-2 rounded-[12px] border border-line bg-page/70 p-3">
        <label className="text-[14px] font-medium text-ink-2" htmlFor="answer">{editing ? t('edit') : t('orType')}</label>
        <textarea id="answer" ref={area} value={text} onChange={(e) => setText(e.target.value)} rows={editing ? 3 : 2} placeholder={t('placeholder')}
          className="w-full rounded-[12px] border border-line bg-surface p-3 text-[18px]" data-testid="answer-input" />
        {err && <p className="rounded-[12px] bg-red-soft p-3 text-[16px] text-red" role="alert">{err}</p>}
        <button onClick={submit} disabled={busy || !text.trim()} className="min-h-[48px] w-full rounded-[12px] border-2 border-teal bg-surface text-[18px] font-semibold text-teal disabled:opacity-40" data-testid="answer-send">
          {editing ? t('save') : t('send')}
        </button>
      </div>
    </section>
  );
}

const MAX_REC_MS = 25_000;
function pickMime(): string | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) if (MediaRecorder.isTypeSupported(m)) return m;
  return null;
}

/**
 * One short spoken answer: Record (with real AnalyserNode level bars) -> Stop (auto-stop at 25 s)
 * -> Listen -> Send, or Cancel. Passes selected language and optional questionId/supersedesId.
 */
function VoiceAnswer({
  t, lang, base, questionId = null, supersedesId, onSent, onMicError, autoStart = false,
}: {
  t: (k: keyof typeof T) => string;
  lang: Lang;
  base: string;
  questionId?: string | null;
  supersedesId: string | null;
  onSent: (r: VoiceSentResult) => void;
  onMicError?: () => void;
  autoStart?: boolean;
}) {
  const [st, setSt] = useState<'idle' | 'recording' | 'recorded' | 'sending'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(12).fill(0.15));
  const [clip, setClip] = useState<{ blob: Blob; url: string; ms: number } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const timer = useRef<number | null>(null);
  const discard = useRef(false);

  const stopTracks = () => {
    if (rafRef.current !== null) { window.cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    if (audioCtxRef.current) { void audioCtxRef.current.close().catch(() => {}); audioCtxRef.current = null; }
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; }
  };

  const stop = () => { if (rec.current && rec.current.state === 'recording') rec.current.stop(); };

  const start = async () => {
    setErr(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    const mime = pickMime();
    if (!navigator.mediaDevices?.getUserMedia || !mime) {
      setErr(t('micUnsupported'));
      onMicError?.();
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s; chunks.current = []; discard.current = false;

      // Real AnalyserNode meter driven by live microphone audio (gracefully skipped in fake/headless contexts).
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC) {
          const ctx = new AC();
          audioCtxRef.current = ctx;
          const srcNode = ctx.createMediaStreamSource(s);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          srcNode.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const sample = () => {
            analyser.getByteFrequencyData(data);
            const bars: number[] = [];
            for (let i = 0; i < 12; i++) {
              const v = (data[i] ?? 0) / 255;
              bars.push(Math.max(0.15, Math.min(1, v * 1.4)));
            }
            setLevels(bars);
            rafRef.current = window.requestAnimationFrame(sample);
          };
          rafRef.current = window.requestAnimationFrame(sample);
        }
      } catch {
        // Headless or restricted AudioContext: timer still runs cleanly.
      }

      const r = new MediaRecorder(s, { mimeType: mime });
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        const ms = Date.now() - started.current;
        stopTracks();
        if (discard.current || chunks.current.length === 0) { setSt('idle'); return; }
        const blob = new Blob(chunks.current, { type: mime });
        setClip({ blob, url: URL.createObjectURL(blob), ms });
        setSt('recorded');
      };
      rec.current = r;
      started.current = Date.now();
      setElapsed(0);
      r.start();
      setSt('recording');
      timer.current = window.setInterval(() => {
        const e = Date.now() - started.current;
        setElapsed(e);
        if (e >= MAX_REC_MS) stop();
      }, 250);
    } catch (e) {
      stopTracks();
      const name = (e as Error).name;
      setErr(name === 'NotAllowedError' || name === 'SecurityError' ? t('micDenied') : name === 'NotFoundError' ? t('micMissing') : t('micFailed'));
      setSt('idle');
      onMicError?.();
    }
  };

  const cancel = () => { discard.current = true; stop(); stopTracks(); setClip(null); setSt('idle'); };

  const send = async () => {
    if (!clip || st === 'sending') return;
    setSt('sending'); setErr(null);
    const type = clip.blob.type.split(';')[0];
    const fd = new FormData();
    fd.append('audio', new File([clip.blob], `answer.${type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'}`, { type: clip.blob.type }));
    fd.append('duration_ms', String(clip.ms));
    fd.append('language', lang);
    if (questionId) fd.append('question_id', questionId);
    if (supersedesId) fd.append('supersedes_id', supersedesId);
    try {
      const r = await api<{ source: { id: string; text: string | null }; flow?: { backtrackDetected?: boolean } | null; paused?: boolean; error: string | null }>(`${base}/answers`, { method: 'POST', body: fd });
      setClip(null); setSt('idle');
      onSent({
        id: r.source.id,
        text: r.source.text,
        paused: r.paused,
        backtrackDetected: !!r.flow?.backtrackDetected,
        error: r.error ?? null,
      });
    } catch (e) {
      setErr((e as Error).message);
      setSt('recorded');
    }
  };

  useEffect(() => () => { discard.current = true; if (rec.current && rec.current.state === 'recording') rec.current.stop(); stopTracks(); }, []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  const auto = useRef(autoStart);
  useEffect(() => { if (auto.current) { auto.current = false; void start(); } });

  return (
    <div className="grid gap-2" data-testid="voice">
      {st === 'idle' && (
        <button onClick={start} className="min-h-[80px] rounded-[14px] bg-teal px-4 text-[22px] font-semibold text-white shadow-card hover:shadow-lift" data-testid="rec-start">
          {t('recStart')}
        </button>
      )}
      {st === 'recording' && (
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-2 text-[18px] font-semibold text-red" role="status" aria-live="polite">
            <span className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 animate-pulse rounded-full bg-red" />{t('recording')}</span>
            <span>{Math.floor(elapsed / 1000)} / {MAX_REC_MS / 1000} s</span>
          </div>
          <div className="flex h-10 items-end justify-center gap-1.5 rounded-[10px] bg-page px-3 py-1.5" aria-hidden>
            {levels.map((lv, idx) => (
              <span key={idx} className="w-2 rounded-full bg-teal transition-all duration-75" style={{ height: `${Math.round(lv * 100)}%` }} />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={cancel} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[18px]">{t('recCancel')}</button>
            <button onClick={stop} className="min-h-[56px] rounded-[12px] bg-red text-[20px] font-semibold text-white" data-testid="rec-stop">{t('recStop')}</button>
          </div>
        </div>
      )}
      {(st === 'recorded' || st === 'sending') && clip && (
        <div className="grid gap-2">
          <div className="text-[15px] text-ink-2">{t('recListen')}</div>
          <audio controls src={clip.url} className="w-full" data-testid="rec-playback" />
          <div className="grid grid-cols-2 gap-3">
            <button disabled={st === 'sending'} onClick={cancel} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[18px] disabled:opacity-50">{t('recCancel')}</button>
            <button disabled={st === 'sending'} onClick={send} className="min-h-[56px] rounded-[12px] bg-teal text-[18px] font-semibold text-white disabled:opacity-60" data-testid="rec-send">{st === 'sending' ? t('recSending') : t('recSend')}</button>
          </div>
        </div>
      )}
      {err && <p className="rounded-[12px] bg-red-soft p-3 text-[16px] text-red" role="alert" data-testid="rec-error">{err}</p>}
    </div>
  );
}

interface LocalPage { key: string; url: string; status: 'sending' | 'sent' | 'upload_failed'; id?: string; err?: string; bytes?: number }

function Papers({ t, lang, base, pages, onNext, refresh }: { t: (k: keyof typeof T) => string; lang: Lang; base: string; pages: KState['pages']; onNext: () => void; refresh: () => Promise<unknown> }) {
  const [local, setLocal] = useState<LocalPage[]>([]);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const upload = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      const key = `${f.name}-${f.size}-${Math.random()}`;
      const url = URL.createObjectURL(f);
      setLocal((l) => [...l, { key, url, status: 'sending' }]);
      try {
        const blob = await compress(f);
        const fd = new FormData();
        fd.append('image', new File([blob], 'page.jpg', { type: 'image/jpeg' }));
        const r = await api<{ source: { id: string } }>(`${base}/pages`, { method: 'POST', body: fd });
        setLocal((l) => l.map((x) => (x.key === key ? { ...x, status: 'sent', id: r.source.id, bytes: blob.size } : x)));
      } catch (e) {
        setLocal((l) => l.map((x) => (x.key === key ? { ...x, status: 'upload_failed', err: (e as Error).message } : x)));
      }
    }
    await refresh();
  };
  const statusOf = (p: KState['pages'][number]) => p.status === 'done' ? (p.identity === 'withheld' ? 'identity' : p.readability === 'unreadable' ? 'unreadable' : p.readability === 'partial' ? 'partial' : 'done') : p.status;
  const read = pages.filter((p) => p.status === 'done').length;
  const busy = pages.filter((p) => p.status === 'uploaded' || p.status === 'processing').length;
  const failed = pages.filter((p) => p.status === 'failed').length;
  const uiLang = lang === 'en' ? 'en' : 'hi';
  return (
    <section className="grid gap-4">
      <div>
        <h1 className="text-[28px] font-semibold">{t('papers')}</h1>
        <p className="mt-1 text-[16px] text-ink-2">{t('papersSub')}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => camRef.current?.click()} className="min-h-[72px] rounded-[12px] border-2 border-teal bg-surface text-[20px] font-semibold text-teal">{t('camera')}</button>
        <button onClick={() => galRef.current?.click()} className="min-h-[72px] rounded-[12px] border-2 border-teal bg-surface text-[20px] font-semibold text-teal">{t('gallery')}</button>
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} data-testid="camera-input" />
        <input ref={galRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} data-testid="gallery-input" />
      </div>
      {pages.length > 0 && (
        <p className="text-[18px]" data-testid="page-coverage">
          {lang === 'hi' ? `${pages.length} पन्ने · ${read} पढ़ लिए${busy ? ` · ${busy} पढ़े जा रहे हैं` : ''}${failed ? ` · ${failed} प्रोसेस नहीं हुए` : ''}` : `${pages.length} pages · ${read} read${busy ? ` · ${busy} reading` : ''}${failed ? ` · ${failed} not processed` : ''}`}
        </p>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {local.filter((l) => l.status !== 'sent').map((l) => (
          <li key={l.key} className="rounded-[12px] border border-line bg-surface p-2">
            <img src={l.url} alt="" className="h-28 w-full rounded object-cover" />
            <div className={clsx('mt-1 text-[16px]', l.status === 'upload_failed' && 'text-red')}>{PAGE_LABEL[l.status][uiLang]}</div>
            {l.err && <div className="text-[14px] text-red">{l.err}</div>}
          </li>
        ))}
        {pages.map((p) => {
          const loc = local.find((l) => l.id === p.id);
          const s = statusOf(p);
          return (
            <li key={p.id} className="rounded-[12px] border border-line bg-surface p-2" data-testid="page-thumb">
              {loc ? (<img src={loc.url} alt="" className="h-28 w-full rounded object-cover" />) : <div className="flex h-28 items-center justify-center rounded bg-page text-ink-2">{p.label}</div>}
              <div className={clsx('mt-1 text-[16px]', (s === 'failed' || s === 'unreadable') && 'text-amber')} data-testid="page-status">{p.label} · {PAGE_LABEL[s]?.[uiLang] ?? s}</div>
              {p.status === 'failed' && (
                <>
                  <div className="text-[13px] text-ink-2">{p.error}</div>
                  <button onClick={async () => { try { await api(`${base}/pages/${p.id}/retry`, { method: 'POST' }); } catch (e) { alert((e as Error).message); } await refresh(); }} className="mt-1 rounded border border-line px-2 py-0.5 text-[15px]">{t('retry')}</button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <BottomBar>
        <button onClick={onNext} className="min-h-[56px] w-full rounded-[12px] bg-teal text-[20px] font-semibold text-white" data-testid="papers-next">{pages.length || local.length ? t('next') : t('skip')}</button>
      </BottomBar>
    </section>
  );
}

interface QView { id: string; candidate_id: string; hi: string; en: string; why_en: string | null; details: string | null }

/** One gap-driven follow-up at a time (voice-first with read-back & correction). Answer, पता नहीं or छोड़ें. */
function Questions({ t, lang, voiceOut, base, onDone, refresh }: { t: (k: keyof typeof T) => string; lang: Lang; voiceOut: boolean; base: string; onDone: () => void; refresh: () => Promise<unknown> }) {
  const [q, setQ] = useState<QView | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [qReadback, setQReadback] = useState<{ id: string; text: string | null; backtrack?: boolean; error?: string | null } | null>(null);
  const [qEditId, setQEditId] = useState<string | null>(null);
  const [qRerecordId, setQRerecordId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const qArea = useRef<HTMLTextAreaElement>(null);

  const next = useCallback(async () => {
    setLoading(true); setErr(null); setQReadback(null); setQEditId(null); setQRerecordId(null);
    try {
      const r = await api<{ question?: QView; done: boolean; waiting: boolean }>(`${base}/questions/next`, { method: 'POST' });
      setQ(r.question ?? null); setWaiting(r.waiting);
      if (r.question) speakPromptText(lang === 'en' ? r.question.en : r.question.hi, lang, voiceOut);
      if (r.done && !r.waiting) onDone();
    } catch (e) { setErr((e as Error).message); }
    setLoading(false);
  }, [base, lang, onDone, voiceOut]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    next();
  }, [next]);

  useEffect(() => {
    if (q || !waiting) return;
    const iv = setInterval(next, 3000);
    return () => clearInterval(iv);
  }, [q, waiting, next]);

  const respond = async (state: 'unknown' | 'skipped') => {
    if (!q) return;
    setBusy(true);
    try { await api(`${base}/questions/${q.id}/respond`, { method: 'POST', json: { state } }); setQ(null); await next(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const answer = async () => {
    if (!q || !text.trim()) return;
    setBusy(true); setErr(null);
    try {
      await api(`${base}/answers`, { method: 'POST', json: { text, question_id: q.id, supersedes_id: qEditId } });
      setText(''); setQEditId(null); setQReadback(null); setQ(null);
      await refresh(); await next();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  if (loading && !q) return <p className="text-ink-2">{lang === 'en' ? 'Loading…' : 'लोड हो रहा है…'}</p>;
  if (!q) return (
    <section className="grid gap-3" data-testid="questions-waiting">
      <p className="text-[22px]">{lang === 'en' ? 'Your papers are being read. There may be a question about them.' : 'आपके पर्चे पढ़े जा रहे हैं। उनके बारे में एक सवाल आ सकता है।'}</p>
      {err && <p className="rounded-[12px] bg-red-soft p-3 text-red" role="alert">{err}</p>}
      <BottomBar><button onClick={onDone} className="min-h-[56px] w-full rounded-[12px] border-2 border-line bg-surface text-[20px]">{lang === 'en' ? 'Continue' : 'आगे बढ़ें'}</button></BottomBar>
    </section>
  );

  if (qRerecordId) {
    return (
      <section className="grid gap-3" data-testid="question">
        <h1 className="text-[26px] font-semibold">{t('recAgain')}</h1>
        <p className="text-[16px] text-ink-2" data-testid="question-text">{lang === 'en' ? q.en : q.hi}</p>
        <VoiceAnswer
          t={t}
          lang={lang}
          base={base}
          questionId={q.id}
          supersedesId={qRerecordId}
          autoStart
          onSent={async (r) => {
            setQRerecordId(null);
            setQReadback({ id: r.id, text: r.text, backtrack: r.backtrackDetected, error: r.error });
            await refresh();
          }}
          onMicError={() => { setQRerecordId(null); setTimeout(() => qArea.current?.focus(), 0); }}
        />
        <button onClick={() => setQRerecordId(null)} className="min-h-[48px] rounded-[12px] border-2 border-line bg-surface text-[18px]">{t('recCancel')}</button>
      </section>
    );
  }

  if (qReadback && qEditId === null) {
    return (
      <section className="grid gap-3" data-testid="question">
        <span className="text-[14px] text-ink-2" data-testid="question-text">{lang === 'en' ? q.en : q.hi}</span>
        <h1 className="text-[26px] font-semibold">{t('said')}</h1>
        {!qReadback.text ? (
          <p className="rounded-[12px] border border-amber/40 bg-amber-soft p-4 text-[18px] text-amber" role="alert">
            {qReadback.error ? `${qReadback.error} ` : ''}{t('noTranscript')}
          </p>
        ) : (
          <div className="grid gap-2">
            <p className="rounded-[12px] border-2 border-teal/30 bg-surface p-4 text-[22px] shadow-card" data-testid="readback-text">{qReadback.text}</p>
            {qReadback.backtrack && (
              <p className="rounded-[12px] bg-teal-soft px-3 py-2 text-[15px] text-teal">
                {lang === 'en' ? 'Self-correction detected — please confirm.' : 'बोलते समय सुधार पहचाना गया — कृपया पुष्टि करें।'}
              </p>
            )}
          </div>
        )}
        <BottomBar>
          {!qReadback.text ? (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => { setQEditId(qReadback.id); setText(''); setTimeout(() => qArea.current?.focus(), 0); }} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[19px]">{t('typeInstead')}</button>
              <button onClick={() => setQRerecordId(qReadback.id)} className="min-h-[56px] rounded-[12px] bg-teal text-[19px] font-semibold text-white">{t('recAgain')}</button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => { setQEditId(qReadback.id); setText(qReadback.text ?? ''); setTimeout(() => qArea.current?.focus(), 0); }} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[18px]">{t('edit')}</button>
              <button onClick={() => setQRerecordId(qReadback.id)} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[17px]">{t('recAgain')}</button>
              <button onClick={async () => { setQReadback(null); setQ(null); await refresh(); await next(); }} className="min-h-[56px] rounded-[12px] bg-teal text-[19px] font-semibold text-white" data-testid="q-confirm">{t('ok')}</button>
            </div>
          )}
        </BottomBar>
      </section>
    );
  }

  return (
    <section className="grid gap-3" data-testid="question">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight" data-testid="question-text">{lang === 'en' ? q.en : q.hi}</h1>
          {lang !== 'en' && <p className="mt-1 text-[16px] text-ink-2">{q.en}</p>}
        </div>
        <button
          type="button"
          onClick={() => speakPromptText(lang === 'en' ? q.en : q.hi, lang, true)}
          className="shrink-0 rounded-full border border-teal/40 bg-teal-soft px-3 py-1.5 text-[15px] font-medium text-teal"
          aria-label="Listen to question"
        >
          ▶ {lang === 'en' ? 'Listen' : 'सुनें'}
        </button>
      </div>
      {q.details && <p className="rounded-[12px] bg-teal-soft p-3 text-[18px]" data-testid="question-details">{q.details}</p>}
      {q.why_en && <p className="text-[14px] text-ink-2">{lang === 'en' ? 'Why we ask: ' : 'क्यों पूछा: '}{q.why_en}</p>}

      {!qEditId && (
        <div className="grid gap-2 rounded-[14px] border-2 border-teal/35 bg-surface p-4 shadow-lift">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-teal">
            <span>🎙️ {lang === 'en' ? 'Speak your answer' : 'बोलकर जवाब दें'}</span>
            <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-[12px]">Follow-up context active</span>
          </div>
          <VoiceAnswer
            t={t}
            lang={lang}
            base={base}
            questionId={q.id}
            supersedesId={null}
            onSent={async (r) => {
              if (r.paused) { await refresh(); return; }
              setQReadback({ id: r.id, text: r.text, backtrack: r.backtrackDetected, error: r.error });
              await refresh();
            }}
            onMicError={() => setTimeout(() => qArea.current?.focus(), 0)}
          />
        </div>
      )}

      <div className="grid gap-2 rounded-[12px] border border-line bg-page/70 p-3">
        <label className="text-[14px] font-medium text-ink-2" htmlFor="qanswer">{qEditId ? t('edit') : t('orType')}</label>
        <textarea id="qanswer" ref={qArea} value={text} onChange={(e) => setText(e.target.value)} rows={qEditId ? 3 : 2}
          className="w-full rounded-[12px] border border-line bg-surface p-3 text-[18px]" data-testid="question-input"
          placeholder={lang === 'en' ? 'Type your answer…' : 'अपना जवाब यहाँ लिखें…'} />
        {err && <p className="rounded-[12px] bg-red-soft p-3 text-[16px] text-red" role="alert">{err}</p>}
      </div>

      <BottomBar>
        <div className="grid grid-cols-3 gap-2">
          <button disabled={busy} onClick={() => respond('unknown')} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[18px]" data-testid="q-unknown">{lang === 'en' ? "Don't know" : 'पता नहीं'}</button>
          <button disabled={busy} onClick={() => respond('skipped')} className="min-h-[56px] rounded-[12px] border-2 border-line bg-surface text-[18px]" data-testid="q-skip">{lang === 'en' ? 'Skip' : 'छोड़ें'}</button>
          <button disabled={busy || !text.trim()} onClick={answer} className="min-h-[56px] rounded-[12px] bg-teal text-[18px] font-semibold text-white disabled:opacity-50" data-testid="q-send">{qEditId ? t('save') : t('send')}</button>
        </div>
      </BottomBar>
    </section>
  );
}

function Check({ t, lang, base, st, onEdit, onPapers, onDone }: { t: (k: keyof typeof T) => string; lang: Lang; base: string; st: KState; onEdit: () => void; onPapers: () => void; onDone: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = st.answers.filter((a) => !st.answers.some((b) => b.supersedes_id === a.id));
  const unresolved = st.pages.filter((p) => p.status === 'failed' || p.readability === 'unreadable').length;
  return (
    <section className="grid gap-3">
      <h1 className="text-[28px] font-semibold">{t('check')}</h1>
      {current.length === 0 && <p className="text-ink-2">{lang === 'en' ? 'You have not recorded anything yet.' : 'आपने अभी कुछ नहीं बताया है।'}</p>}
      {current.map((a) => (
        <div key={a.id} className="flex items-start justify-between gap-3 rounded-[12px] border border-line bg-surface p-3">
          <p className="text-[20px]">{a.text}</p>
          <button onClick={onEdit} className="shrink-0 rounded-[12px] border border-line px-3 py-1 text-[17px]">{t('edit')}</button>
        </div>
      ))}
      <div className="flex items-center justify-between rounded-[12px] border border-line bg-surface p-3">
        <span>{lang === 'en' ? `Papers: ${st.pages.length}` : `पर्चे: ${st.pages.length}`}{unresolved ? (lang === 'en' ? ` · ${unresolved} unresolved` : ` · ${unresolved} अधूरे`) : ''}</span>
        <button onClick={onPapers} className="rounded-[12px] border border-line px-3 py-1 text-[17px]">{t('edit')}</button>
      </div>
      {err && <p className="rounded-[12px] bg-red-soft p-3 text-red" role="alert">{err}</p>}
      <BottomBar>
        <button disabled={busy} onClick={async () => { setBusy(true); setErr(null); try { await api(`${base}/complete`, { method: 'POST' }); onDone(); } catch (e) { setErr((e as Error).message); } setBusy(false); }}
          className="min-h-[56px] w-full rounded-[12px] bg-teal text-[22px] font-semibold text-white" data-testid="finish">{t('finish')}</button>
      </BottomBar>
    </section>
  );
}

function BottomBar({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur"><div className="mx-auto max-w-[680px]">{children}</div></div>;
}
