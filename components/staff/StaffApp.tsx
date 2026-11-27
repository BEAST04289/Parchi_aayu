'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { api, ApiError, timeHM } from '@/lib/client';
import BriefView from './BriefView';
import { Brand } from './ui';
import EvidenceDrawer from './EvidenceDrawer';
import type { Encounter, StaffAlert, StaffRole } from '@/lib/types';

interface Me { name: string; role: StaffRole; actor: string; system: { db: 'supabase' | 'local'; providers: { ocr: { provider: string; configured: boolean }; extraction: { provider: string; configured: boolean } }; ml_ok: boolean; ollama_ok: boolean } }
type EncRow = Omit<Encounter, 'token'> & { open_alert: boolean };

export default function StaffApp({ demoPasscode = null }: { demoPasscode?: string | null }) {
  const [me, setMe] = useState<Me | null | 'out'>(null);
  const load = useCallback(() => api<Me>('/api/staff/me').then(setMe).catch(() => setMe('out')), []);
  useEffect(() => { load(); }, [load]);
  if (me === null) return <div className="flex min-h-screen items-center justify-center bg-page p-6 text-[15px] text-ink-2">Loading clinician workspace…</div>;
  if (me === 'out') return <Login onDone={load} demoPasscode={demoPasscode} />;
  return <Workspace me={me} onLogout={async () => { await api('/api/staff/logout', { method: 'POST' }).catch(() => {}); setMe('out'); }} />;
}

function Login({ onDone, demoPasscode }: { onDone: () => void; demoPasscode: string | null }) {
  const [passcode, setPasscode] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('doctor');
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="min-h-screen bg-page">
      <header className="border-b border-line/80 bg-surface px-4 py-3 shadow-card">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-3">
          <Link href="/" className="hover:opacity-85"><Brand suffix="Clinician Workspace" /></Link>
          <div className="flex items-center gap-2 text-[13px]">
            <Link href="/" className="rounded-full border border-line bg-page px-3.5 py-1.5 font-medium text-ink hover:border-teal">← Voice Launchpad</Link>
            <Link href="/demo" className="rounded-full border border-teal/30 bg-teal-soft px-3.5 py-1.5 font-semibold text-teal hover:border-teal">Read-only Demo</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto mt-10 max-w-[460px] px-4 pb-12">
        <div className="rounded-2xl border border-line/80 bg-surface p-7 shadow-lift">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-0.5 text-[11.5px] font-semibold uppercase tracking-wide text-teal">
            Clinician &amp; Nurse Portal
          </div>
          <h1 className="mt-3 text-[24px] font-bold tracking-tight text-ink">Sign in to review patient briefs</h1>
          <p className="mt-1 text-[14px] text-ink-2">Synthetic hackathon demo. Review voice intakes, original clips, and source-checked records.</p>
          {demoPasscode && (
            <div className="mt-4 rounded-xl border border-teal/30 bg-teal-soft/80 p-3.5 text-[14px]" data-testid="demo-passcode">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><strong>Judges:</strong> demo passcode <code className="select-all rounded-md bg-surface px-2 py-0.5 font-mono text-[14px] font-semibold text-ink ring-1 ring-line">{demoPasscode}</code></span>
                <button type="button" onClick={() => { setPasscode(demoPasscode); if (!name.trim()) setName('Judge'); }} className="rounded-lg bg-teal px-3 py-1.5 text-[13px] font-semibold text-white shadow-card hover:opacity-95">Fill in for me</button>
              </div>
            </div>
          )}
          <form className="mt-5 grid gap-4" onSubmit={async (e) => {
            e.preventDefault(); setErr(null);
            unlockAudio();
            try { await api('/api/staff/login', { method: 'POST', json: { passcode, name, role } }); onDone(); } catch (x) { setErr((x as Error).message); }
          }}>
            <label className="grid gap-1.5 text-[13.5px] font-medium text-ink">
              Staff passcode
              <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} className="rounded-xl border border-line bg-page/50 px-3.5 py-2.5 text-[15.5px] focus:border-teal focus:bg-surface focus:outline-none" autoComplete="current-password" />
            </label>
            <label className="grid gap-1.5 text-[13.5px] font-medium text-ink">
              Your name
              <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-line bg-page/50 px-3.5 py-2.5 text-[15.5px] focus:border-teal focus:bg-surface focus:outline-none" placeholder="e.g. Sharma" />
            </label>
            <fieldset className="grid gap-1.5 text-[13.5px]">
              <legend className="font-medium text-ink">Demo roles</legend>
              <div className="grid grid-cols-2 gap-2.5">
                {(['doctor', 'nurse'] as const).map((r) => (
                  <label key={r} className={clsx('cursor-pointer rounded-xl border-2 px-3 py-2.5 text-center', role === r ? 'border-teal bg-teal-soft/80 shadow-card' : 'border-line bg-surface hover:border-teal/40')}>
                    <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                    <span className="block text-[14.5px] font-semibold text-ink">{r === 'doctor' ? 'Doctor' : 'Nurse'}</span>
                    <span className="block text-[11.5px] text-ink-2">{r === 'doctor' ? 'Brief & review' : 'Source check queue'}</span>
                  </label>
                ))}
              </div>
              <span className="text-[12px] text-ink-2">Anyone with the staff passcode can choose a role. This is a demo convenience, not production access control.</span>
            </fieldset>
            {err && <p className="rounded-xl border border-red/30 bg-red-soft p-3 text-[14px] text-red" role="alert">{err}</p>}
            <button className="mt-1 min-h-[46px] rounded-xl bg-teal px-4 py-2.5 text-[15.5px] font-semibold text-white shadow-card hover:bg-ink">Sign in</button>
          </form>
        </div>
      </main>
    </div>
  );
}

function Workspace({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [encs, setEncs] = useState<EncRow[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [side, setSide] = useState(false);
  const [drawer, setDrawer] = useState<{ sourceId: string; factId: string | null; trigger: HTMLElement | null } | null>(null);

  const loadEncs = useCallback(() => api<{ encounters: EncRow[] }>('/api/encounters').then((r) => setEncs(r.encounters)).catch(() => {}), []);
  useEffect(() => { loadEncs(); const t = setInterval(loadEncs, 4000); return () => clearInterval(t); }, [loadEncs]);
  const mode = encs.find((x) => x.id === sel)?.mode ?? 'live';

  const openSource = useCallback((sourceId: string, factId?: string | null, trigger?: HTMLElement | null) => setDrawer({ sourceId, factId: factId ?? null, trigger: trigger ?? null }), []);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const p = me.system.providers;
  const ocrLocal = p.ocr.provider.includes('local');

  return (
    <div className="flex min-h-screen flex-col bg-page">
      <AlertBar onOpenEncounter={(id) => { setSel(id); setCreating(false); }} />
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-2.5 gap-y-2 border-b border-line/80 bg-surface/95 px-4 py-2.5 shadow-card backdrop-blur">
        <Link href="/" className="shrink-0 hover:opacity-85" title="Back to Voice Launchpad">
          <Brand suffix="Staff workspace" />
        </Link>
        {me.system.db === 'local' && (
          <span className="shrink-0 rounded-full bg-amber-soft px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-amber ring-1 ring-amber/25" data-testid="local-db">
            LOCAL DEV DATABASE
          </span>
        )}
        <span className="hidden min-w-0 max-w-[320px] xl:max-w-[440px] items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-[11.5px] text-ink-2 ring-1 ring-line lg:inline-flex" data-testid="providers" title={`OCR: ${p.ocr.provider} · Extraction: ${p.extraction.provider}`}>
          <span className={clsx('h-2 w-2 shrink-0 rounded-full', me.system.ml_ok ? 'bg-teal' : 'bg-amber')} aria-hidden />
          <span className="truncate">
            OCR: {p.ocr.provider}{ocrLocal ? (me.system.ml_ok ? ' ✓' : ' · not running') : p.ocr.configured ? ' ✓' : ' · not configured'} · Extraction: {p.extraction.provider}{p.extraction.provider.includes('Ollama') ? (me.system.ollama_ok ? ' ✓' : ' · not running') : p.extraction.configured ? ' ✓' : ' · not configured'}
          </span>
        </span>
        {sel && (
          <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-page p-0.5 text-[12px] ring-1 ring-line" aria-label="Processing mode for new uploads">
            {(['live', 'replay'] as const).map((m) => (
              <button key={m} onClick={async () => { try { await api(`/api/encounters/${sel}/mode`, { method: 'POST', json: { mode: m } }); await loadEncs(); } catch (e) { alert((e as Error).message); } }}
                className={clsx('rounded-full px-2.5 py-1 text-[11.5px] font-semibold tracking-wide', mode === m ? (m === 'live' ? 'bg-teal text-white shadow-card' : 'bg-amber text-white shadow-card') : 'text-ink-2 hover:text-ink')}>
                {m === 'live' ? 'LIVE' : 'FIXTURE REPLAY'}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2 text-[13px]">
          <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-teal ring-1 ring-teal/20" title="Demo role chosen at sign-in">Demo role: {me.role === 'doctor' ? 'Doctor' : 'Nurse'}</span>
          <span className="font-medium text-ink">{me.actor}</span>
          <button onClick={onLogout} className="rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-medium text-ink-2 hover:border-ink hover:text-ink">Sign out</button>
        </div>
      </header>
      <div className="flex flex-1">
        <aside className="w-[248px] shrink-0 border-r border-line/80 bg-surface p-3.5">
          <button onClick={() => setCreating(true)} className="mb-2.5 w-full rounded-xl bg-teal px-3 py-2.5 text-[14px] font-semibold text-white shadow-card hover:bg-ink">+ Create encounter</button>
          <div className="mb-4 flex flex-col gap-1.5">
            <Link href="/demo" className="block w-full rounded-xl border border-teal/30 bg-teal-soft/60 px-3 py-2 text-center text-[13px] font-semibold text-teal hover:border-teal hover:bg-teal-soft" data-testid="open-demo">View demo patient (read-only)</Link>
            <Link href="/" className="block w-full rounded-xl border border-line bg-page/70 px-3 py-1.5 text-center text-[12.5px] font-medium text-ink-2 hover:border-ink hover:text-ink">← Voice Intake Launchpad</Link>
          </div>
          <div className="mb-2 flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-2">
            <span>Synthetic encounters</span>
            <span className="rounded-full bg-page px-1.5 py-0.5 font-mono text-[10.5px] text-ink">{encs.length}</span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {encs.map((e) => {
              const active = sel === e.id && !creating;
              const statusDot = e.status === 'paused_urgent' ? 'bg-red' : e.status === 'ready' ? 'bg-teal' : 'bg-amber';
              return (
                <li key={e.id} className="min-w-0">
                  <button
                    onClick={() => { setSel(e.id); setCreating(false); }}
                    className={clsx(
                      'block w-full min-w-0 rounded-xl border px-3 py-2 text-left',
                      active
                        ? 'border-teal/40 bg-teal-soft/80 shadow-card ring-1 ring-teal/15'
                        : 'border-line/70 bg-page/40 hover:border-line hover:bg-surface',
                    )}
                    data-testid={`enc-${e.alias}`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[13px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 font-mono text-ink">
                        <span className={clsx('h-2 w-2 rounded-full', statusDot)} aria-hidden />
                        {e.alias}
                      </span>
                      {e.open_alert && <span className="rounded-md bg-red px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-white">HELP</span>}
                    </div>
                    <div className="mt-0.5 truncate text-[13.5px] font-medium text-ink">{e.patient_name}{e.patient_age !== null ? `, ${e.patient_age}` : ''}</div>
                    <div className="text-[11.5px] text-ink-2">
                      {e.status === 'ready' ? 'Intake complete' : e.status === 'paused_urgent' ? 'Paused · alert open' : 'Intake active'}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
        <main className="min-w-0 flex-1">
          {creating ? <CreateEncounter onCreated={(id) => { loadEncs(); setSel(id); }} onClose={() => setCreating(false)} />
            : sel ? (
              <div className="flex min-w-0 flex-col xl:flex-row">
                <div className="min-w-0 flex-1">
                  <div className="mx-auto flex max-w-[1100px] items-center justify-between gap-2 px-5 pt-3.5">
                    <span className="text-[12.5px] font-medium text-ink-2">Live clinician view · auto-syncing every 2 s</span>
                    <button onClick={() => setSide((v) => !v)} className={clsx('rounded-full border px-3.5 py-1.5 text-[13px] font-semibold shadow-card', side ? 'border-ink bg-ink text-white' : 'border-teal bg-surface text-teal hover:bg-teal-soft')} data-testid="toggle-kiosk">
                      {side ? 'Hide patient kiosk' : 'Show patient kiosk side-by-side'}
                    </button>
                  </div>
                  <BriefView key={sel} encounterId={sel} role={me.role} onOpen={openSource} />
                </div>
                {side && <KioskSide key={sel} encounterId={sel} />}
              </div>
            )
              : (
                <div className="mx-auto max-w-[780px] p-8">
                  <div className="rounded-2xl border border-line/80 bg-surface p-7 shadow-card">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-3 py-1 text-[12px] font-semibold text-teal">
                      Clinician Workspace Ready
                    </span>
                    <h2 className="mt-3 text-[24px] font-bold tracking-tight text-ink">No encounter selected.</h2>
                    <p className="mt-1.5 max-w-[58ch] text-[15px] leading-relaxed text-ink-2">
                      Select any patient encounter on the left rail to inspect their 60-second voice brief, audio recordings, and source evidence—or create a new encounter with a QR kiosk link.
                    </p>
                    <div className="mt-5 flex flex-wrap gap-3">
                      <button onClick={() => setCreating(true)} className="rounded-xl bg-teal px-4 py-2.5 text-[14.5px] font-semibold text-white shadow-card hover:bg-ink">+ Create patient encounter</button>
                      {encs.slice(0, 2).map((e) => (
                        <button key={e.id} onClick={() => setSel(e.id)} className="rounded-xl border border-line bg-page px-4 py-2.5 text-[14px] font-medium text-ink hover:border-teal hover:bg-teal-soft/50">
                          Open {e.alias} ({e.patient_name}) →
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
        </main>
      </div>
      {drawer && <EvidenceDrawer key={`${drawer.sourceId}:${drawer.factId}`} sourceId={drawer.sourceId} factId={drawer.factId} onClose={closeDrawer} returnFocus={drawer.trigger} />}
    </div>
  );
}

function CreateEncounter({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<{ id: string; alias: string; kiosk_url: string; qr_data_url: string } | null>(null);
  if (made) return (
    <div className="mx-auto max-w-[660px] p-6" data-testid="created">
      <div className="rounded-2xl border border-line/80 bg-surface p-6 shadow-lift">
        <div className="inline-flex rounded-full bg-teal-soft px-3 py-0.5 text-[12px] font-semibold text-teal">Kiosk link active</div>
        <h2 className="mt-2 text-[24px] font-bold tracking-tight text-ink">Encounter {made.alias} created</h2>
        <p className="mt-1 text-[14.5px] text-ink-2">Scan on the patient device, or open the link there. Anyone with this link can add to this encounter only.</p>
        <div className="mt-4 inline-block rounded-2xl border border-line bg-page p-3">
          <img src={made.qr_data_url} alt="QR code for the kiosk link" className="h-[220px] w-[220px] rounded-lg bg-white" />
        </div>
        <p className="mt-4 break-all rounded-xl border border-line bg-page px-3.5 py-2.5 font-mono text-[13px] text-ink" data-testid="kiosk-url">{made.kiosk_url}</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <a href={made.kiosk_url} target="_blank" rel="noreferrer" className="rounded-xl border border-line bg-surface px-4 py-2 text-[14.5px] font-medium text-ink hover:border-teal">Open kiosk in a new tab</a>
          <button onClick={() => { onCreated(made.id); onClose(); }} className="rounded-xl bg-teal px-4 py-2 text-[14.5px] font-semibold text-white shadow-card hover:bg-ink">Go to brief</button>
        </div>
      </div>
    </div>
  );
  return (
    <div className="mx-auto max-w-[500px] p-6">
      <form className="grid gap-4 rounded-2xl border border-line/80 bg-surface p-6 shadow-card" onSubmit={async (e) => {
        e.preventDefault(); setErr(null);
        try {
          const r = await api<{ encounter: { id: string; alias: string }; kiosk_url: string; qr_data_url: string }>('/api/encounters', { method: 'POST', json: { patient_name: name, patient_age: age, patient_ref: ref } });
          setMade({ id: r.encounter.id, alias: r.encounter.alias, kiosk_url: r.kiosk_url, qr_data_url: r.qr_data_url });
          onCreated(r.encounter.id);
        } catch (x) { setErr((x as Error).message); }
      }}>
        <h2 className="text-[22px] font-bold tracking-tight text-ink">Create encounter</h2>
        <p className="text-[14px] text-ink-2">Staff record identity once; the patient is not asked to register again.</p>
        <label className="grid gap-1 text-[13.5px] font-medium text-ink">Patient name<input value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-line bg-page/50 px-3.5 py-2 text-[15px] focus:border-teal focus:bg-surface focus:outline-none" required /></label>
        <label className="grid gap-1 text-[13.5px] font-medium text-ink">Age<input value={age} onChange={(e) => setAge(e.target.value)} inputMode="numeric" className="rounded-xl border border-line bg-page/50 px-3.5 py-2 text-[15px] focus:border-teal focus:bg-surface focus:outline-none" /></label>
        <label className="grid gap-1 text-[13.5px] font-medium text-ink">Patient ID (optional)<input value={ref} onChange={(e) => setRef(e.target.value)} className="rounded-xl border border-line bg-page/50 px-3.5 py-2 text-[15px] focus:border-teal focus:bg-surface focus:outline-none" /></label>
        {err && <p className="rounded-xl bg-red-soft p-3 text-[14px] text-red" role="alert">{err}</p>}
        <div className="flex gap-2.5 pt-1"><button className="rounded-xl bg-teal px-4 py-2 text-[14.5px] font-semibold text-white shadow-card hover:bg-ink">Create</button><button type="button" onClick={onClose} className="rounded-xl border border-line px-4 py-2 text-[14.5px] font-medium text-ink-2 hover:text-ink">Cancel</button></div>
      </form>
    </div>
  );
}

// ---------- Urgent alerts: polled for ALL encounters, on every staff screen ----------
let audioCtx: AudioContext | null = null;
function unlockAudio() {
  try { audioCtx = audioCtx ?? new AudioContext(); void audioCtx.resume(); } catch { /* no audio */ }
}
function chime() {
  try {
    if (!audioCtx || audioCtx.state !== 'running') return false;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; g.gain.value = 0.15;
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.35);
    return true;
  } catch { return false; }
}

function AlertBar({ onOpenEncounter }: { onOpenEncounter: (id: string) => void }) {
  const [alerts, setAlerts] = useState<StaffAlert[]>([]);
  const [offline, setOffline] = useState<string | null>(null);
  const [soundOk, setSoundOk] = useState(true);
  const lastChime = useRef(0);
  useEffect(() => {
    const tick = async () => {
      try {
        const r = await api<{ alerts: StaffAlert[] }>('/api/staff/alerts');
        setOffline(null);
        for (const a of r.alerts.filter((x) => !x.delivered_at)) await api(`/api/alerts/${a.id}/delivered`, { method: 'POST' }).catch(() => {});
        setAlerts(r.alerts);
        if (r.alerts.some((a) => !a.acked_at) && Date.now() - lastChime.current > 10_000) { lastChime.current = Date.now(); setSoundOk(chime()); }
      } catch (e) {
        setOffline(e instanceof ApiError && e.status === 0 ? 'Disconnected: alerts may not arrive. Check the network.' : (e as Error).message);
      }
    };
    tick();
    const t = setInterval(tick, 2000);
    return () => clearInterval(t);
  }, []);
  const act = async (id: string, action: 'ack' | 'resume') => {
    try { await api(`/api/alerts/${id}/${action}`, { method: 'POST' }); const r = await api<{ alerts: StaffAlert[] }>('/api/staff/alerts'); setAlerts(r.alerts); } catch (e) { alert((e as Error).message); }
  };
  if (!alerts.length && !offline) return null;
  return (
    <div role="alert" aria-live="assertive" data-testid="alert-bar">
      {offline && <div className="bg-amber px-4 py-1.5 text-[14px] font-medium text-white">{offline}</div>}
      {alerts.map((a) => (
        <div key={a.id} className={clsx('flex flex-wrap items-center gap-3 border-b border-black/10 px-4 py-2.5', a.acked_at ? 'bg-red-soft text-red' : 'bg-red text-white')} data-testid="alert-row">
          <strong className="text-[15.5px] tracking-tight">URGENT · {a.alias} · {a.patient_name}</strong>
          <span className="deva font-medium">{a.quote ? `patient said: “${a.quote}”` : 'Help requested from kiosk'}</span>
          <span className="text-[12.5px] opacity-90">Requested {timeHM(a.requested_at)} · {a.acked_at ? `Acknowledged by ${a.acked_by} ${timeHM(a.acked_at)}` : 'Not yet acknowledged'}</span>
          <span className="ml-auto flex gap-2">
            <button onClick={() => onOpenEncounter(a.encounter_id)} className="rounded-lg border border-current/70 px-2.5 py-1 text-[13.5px] font-medium hover:bg-white/10">Open {a.alias}</button>
            {!a.acked_at
              ? <button onClick={() => act(a.id, 'ack')} className="rounded-lg bg-white px-3.5 py-1 text-[13.5px] font-semibold text-red shadow-card hover:bg-page">Acknowledge</button>
              : <button onClick={() => act(a.id, 'resume')} className="rounded-lg bg-red px-3.5 py-1 text-[13.5px] font-semibold text-white shadow-card hover:bg-ink">Resume intake</button>}
          </span>
          {!soundOk && !a.acked_at && <button onClick={() => { unlockAudio(); setSoundOk(chime()); }} className="text-[12px] font-medium underline opacity-90 hover:opacity-100">Enable alert sound</button>}
        </div>
      ))}
    </div>
  );
}

/** The patient's kiosk for this encounter, live beside the brief (same origin, real kiosk, real actions). */
function KioskSide({ encounterId }: { encounterId: string }) {
  const [path, setPath] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ kiosk_url: string }>(`/api/encounters/${encounterId}/kiosk-link`).then((r) => setPath(new URL(r.kiosk_url).pathname)).catch((e) => setErr((e as Error).message));
  }, [encounterId]);
  return (
    <aside className="flex h-[640px] w-full shrink-0 flex-col border-t border-line/80 bg-surface/70 p-3 backdrop-blur xl:sticky xl:top-[57px] xl:h-[calc(100vh-57px)] xl:w-[416px] xl:border-l xl:border-t-0" aria-label="Patient kiosk" data-testid="kiosk-side">
      <div className="mb-2 flex items-center justify-between text-[12.5px] text-ink-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <span className="h-2 w-2 rounded-full bg-teal" aria-hidden />
          Patient Kiosk (live preview)
        </span>
        {path && <a href={path} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal hover:underline">Open in new tab ↗</a>}
      </div>
      {err && <p className="rounded-lg bg-red-soft p-2 text-[13px] text-red">Kiosk link unavailable: {err}</p>}
      {path && <iframe src={path} title="Patient kiosk" className="mx-auto w-full max-w-[392px] flex-1 rounded-2xl border-2 border-line bg-surface shadow-lift" allow="camera; microphone" />}
    </aside>
  );
}
