'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import clsx from 'clsx';
import { api } from '@/lib/client';
import { Brand } from '@/components/staff/ui';

type Lang = 'hi' | 'hinglish' | 'en';

interface HealthStatus {
  ready: boolean;
  speech_ready: boolean;
  optional_llm_ready: boolean;
  db: { ok: boolean; kind: 'supabase' | 'local' };
}

export default function Launchpad() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>('hi');
  const [name, setName] = useState('Ramesh');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => {});
  }, []);

  const startVoiceIntake = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ kiosk_url: string }>('/api/encounters/instant', {
        method: 'POST',
        json: { patient_name: name.trim() || 'Guest Patient', patient_age: 48, language: lang },
      });
      const target = new URL(r.kiosk_url, window.location.origin).pathname;
      router.push(target);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-page text-ink">
      <header className="border-b border-line/80 bg-surface px-4 py-3 shadow-card">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-3">
          <Brand suffix="Voice-First OPD Intake" size="lg" />
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-3 py-1 font-semibold text-teal ring-1 ring-teal/20">
              <span className={clsx('h-2 w-2 rounded-full', health?.speech_ready ? 'bg-teal' : 'bg-amber')} aria-hidden />
              {health ? (health.speech_ready ? 'Local Whisper ASR ✓' : 'Voice ML warming / fallback') : 'Checking stack…'}
            </span>
            <span className="rounded-full bg-page px-3 py-1 font-medium text-ink-2 ring-1 ring-line">
              {health?.db?.kind === 'supabase' ? 'Postgres DB ✓' : 'Local PGlite DB ✓'}
            </span>
            <span className="rounded-full bg-page px-3 py-1 font-medium text-ink-2 ring-1 ring-line">
              {health?.optional_llm_ready ? 'Optional LLM ✓' : 'Zero-key rule fallback active'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1040px] px-4 py-8">
        <section className="rounded-2xl border border-line bg-surface p-6 shadow-lift md:p-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-soft px-3 py-1 text-[13px] font-semibold text-teal">
            Healthcare Access · Scaler × WisprFlow Build for Bharat
          </div>
          <h1 className="mt-3 text-[32px] font-bold leading-tight tracking-tight md:text-[38px]">
            Speak your symptoms in Hindi, Hinglish, or English.
            <span className="block text-teal">Hand your doctor a 60-second sourced brief.</span>
          </h1>
          <p className="mt-3 max-w-[68ch] text-[17px] leading-relaxed text-ink-2">
            Indian OPD patients shouldn&apos;t have to fight English medical forms. Parchi captures natural speech,
            biases transcription with Indian medicine names, preserves every patient correction without overwriting the
            original clip, and asks only gap-driven follow-up questions.
          </p>

          <div className="mt-6 grid gap-4 rounded-xl border border-line bg-page/70 p-4 md:grid-cols-[1fr_auto] md:items-end">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[13px] font-semibold uppercase tracking-wide text-ink-2">1. Choose Spoken Language</div>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'hi', label: 'हिंदी', sub: 'Hindi' },
                    { id: 'hinglish', label: 'Hinglish', sub: 'हिंग्लिश' },
                    { id: 'en', label: 'English', sub: 'Indian' },
                  ] as const).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLang(item.id)}
                      className={clsx(
                        'min-h-[52px] rounded-xl border-2 px-3 py-1.5 text-left',
                        lang === item.id ? 'border-teal bg-teal-soft text-ink shadow-card' : 'border-line bg-surface text-ink-2 hover:border-teal/40',
                      )}
                      aria-pressed={lang === item.id}
                    >
                      <span className="deva block text-[16px] font-semibold">{item.label}</span>
                      <span className="block text-[12px] text-ink-2">{item.sub}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-[13px] font-semibold uppercase tracking-wide text-ink-2" htmlFor="instant-name">
                  2. Patient Name (Synthetic Demo)
                </label>
                <input
                  id="instant-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-[52px] w-full rounded-xl border-2 border-line bg-surface px-3 text-[17px]"
                  placeholder="Ramesh"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={startVoiceIntake}
              data-testid="launch-voice-intake"
              className="min-h-[56px] rounded-xl bg-teal px-6 py-3 text-[18px] font-semibold text-white shadow-card hover:shadow-lift disabled:opacity-60"
            >
              {busy ? 'Creating intake…' : '🎤 Start Live Voice Intake →'}
            </button>
          </div>
          {err && <p className="mt-3 rounded-lg bg-red-soft p-3 text-[15px] text-red" role="alert">{err}</p>}
          <p className="mt-3 text-[13px] text-ink-3">
            Synthetic hackathon demo only: pre-seeded encounters (<code className="font-mono">D16</code> Ramesh, <code className="font-mono">V1</code> Asha Devi) and instant sessions use fictional data—do not enter real patient identifiers.
          </p>
        </section>

        <section className="mt-6 grid gap-4 md:grid-cols-2">
          <Link href="/staff" className="group rounded-2xl border border-line bg-surface p-5 shadow-card hover:-translate-y-0.5 hover:border-teal hover:shadow-lift">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold uppercase tracking-wide text-teal">Doctor & Nurse Workspace</span>
              <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-[12px] font-semibold text-teal">Side-by-side Kiosk included</span>
            </div>
            <h2 className="mt-2 text-[22px] font-bold">Open Clinician Brief & Live Alerts →</h2>
            <p className="mt-1.5 text-[15px] text-ink-2">
              View live-updating patient transcripts, play back original audio clips, inspect corrections, acknowledge urgent alerts,
              or toggle &ldquo;Show patient kiosk side-by-side&rdquo;.
            </p>
          </Link>

          <Link href="/demo" className="group rounded-2xl border border-line bg-surface p-5 shadow-card hover:-translate-y-0.5 hover:border-teal hover:shadow-lift">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold uppercase tracking-wide text-ink-2">Pre-seeded Patient Brief · No Login</span>
              <span className="rounded-full bg-amber-soft px-2.5 py-0.5 text-[12px] font-semibold text-amber">FIXTURE REPLAY</span>
            </div>
            <h2 className="mt-2 text-[22px] font-bold">Explore Ramesh, 52 (6-Page Cross-Check) →</h2>
            <p className="mt-1.5 text-[15px] text-ink-2">
              See how Parchi layers voice history with prescriptions from 3 clinics—catching a buried penicillin allergy
              when amoxicillin was prescribed.
            </p>
          </Link>
        </section>

        <section className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <h3 className="text-[16px] font-semibold">1. Context-Aware Dictation</h3>
            <p className="mt-1 text-[14px] text-ink-2">
              Seeds Whisper&apos;s decoder prompt with Indian drug names, follow-up context, and terms learned from the patient&apos;s own corrections.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <h3 className="text-[16px] font-semibold">2. Correction Without Erasure</h3>
            <p className="mt-1 text-[14px] text-ink-2">
              Patients re-speak or edit misheard words. Parchi updates the brief while preserving the original audio clip and struck-through transcript.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <h3 className="text-[16px] font-semibold">3. Zero-Key Open-Source Stack</h3>
            <p className="mt-1 text-[14px] text-ink-2">
              Runs locally with Next.js, embedded PGlite, faster-whisper, RapidOCR, and deterministic safety rules—no diagnosis, no cloud lock-in.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
