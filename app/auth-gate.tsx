"use client";
import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { APP_NAME, DEMO_MODE } from '@/lib/config';
import { supabase, collaApi } from '@/lib/supabase-client';
import { demoApi, demoReset, demoSetUser, demoUsers } from '@/lib/demo';
import type { AppState } from '@/lib/types';
import Workspace, { type Lang } from './workspace';
import { logoOficial, mascotaOficial } from './branding-data';
import { TIERS, TIER_INFO, formatEuros, tierHasAlcohol, type Tier } from '@/lib/domain';
const REG_TIER_LABEL: Record<Tier, [string, string]> = {
  soci1: ['Soci 1 · básico', 'Soci 1 · bàsic'],
  soci2: ['Soci 2 · + pack merch (camiseta técnica 2026, vaso, cuelgavaso)', 'Soci 2 · + pack merch (samarreta tècnica 2026, got, penjagots)'],
  soci3: ['Soci 3 · + alcohol (+18)', 'Soci 3 · + alcohol (+18)'],
  soci4: ['Soci 4 · completa: pack + alcohol (+18)', 'Soci 4 · completa: pack + alcohol (+18)'],
};

type Mode = 'login' | 'register' | 'confirm' | 'reset' | 'claim';

export default function AuthGate() {
  const [lang, setLang] = useState<Lang>('ca');
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<AppState | null>(null);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [dni, setDni] = useState(''); const [birth, setBirth] = useState('');
  const [shirt, setShirt] = useState('M'); const [tier, setTier] = useState<Tier>('soci1');
  const [adult, setAdult] = useState(false);
  const [code, setCode] = useState(''); const [setupCode, setSetupCode] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [demoUserId, setDemoUserId] = useState('demo-super');
  const [splash, setSplash] = useState(true);

  useEffect(() => {
    // Animación de entrada corta: no bloquea el acceso y respeta reduced-motion.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setSplash(false);
    const splashTimer = setTimeout(() => setSplash(false), 1500);
    try { setLang((localStorage.getItem('colla-language') as Lang) || 'ca'); } catch {}
    try { const params = new URLSearchParams(window.location.search); if (params.has('apuntarse') || params.has('inscripcio')) setMode('register'); } catch {}
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (DEMO_MODE) {
      demoApi({ type: 'state' }).then((d) => { setState(d.state); setDemoUserId(d.state.me.id); setReady(true); });
      return;
    }
    // Nunca quedarse en «…»: si Auth tarda o falla, se muestra el acceso.
    const fallback = setTimeout(() => setReady(true), 2500);
    let subscription: { unsubscribe: () => void } | undefined;
    try {
      const client = supabase();
      subscription = client.auth.onAuthStateChange((_event, next) => { setSession(next); setReady(true); }).data.subscription;
      client.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); }).catch(() => setReady(true));
    } catch { setReady(true); }
    return () => { clearTimeout(fallback); clearTimeout(splashTimer); subscription?.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (DEMO_MODE || !session) { if (!session && !DEMO_MODE) setState(null); return; }
    (async () => {
      try {
        const pendingDni = sessionStorage.getItem('colla-pending-dni');
        if (pendingDni) { await collaApi({ type: 'profile.update', dni: pendingDni }); sessionStorage.removeItem('colla-pending-dni'); }
      } catch {}
      const d = await collaApi({ type: 'state' }); setState(d.state);
    })()
      .catch((e) => setError(e instanceof Error ? e.message : 'Error'));
  }, [session]);

  const changeLang = (next: Lang) => { setLang(next); try { localStorage.setItem('colla-language', next); } catch {} };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const auth = supabase().auth;
      if (mode === 'login') {
        const { error } = await auth.signInWithPassword({ email: email.trim(), password });
        if (error) { if (error.code === 'email_not_confirmed') setMode('confirm'); throw error; }
      } else if (mode === 'register') {
        // DNI nunca en metadata de Auth: se envía al servidor tras confirmar.
        try { sessionStorage.setItem('colla-pending-dni', dni.trim().toUpperCase()); } catch {}
        const { data, error } = await auth.signUp({
          email: email.trim(), password,
          options: { data: { name: name.trim(), phone: phone.trim(), birth_date: birth || null, shirt_size: shirt, quota_tier: tier, adult_confirmed: adult } },
        });
        if (error) throw error;
        if (!data.session) {
          setMode('confirm');
          setMessage(t('Introduce el código enviado a tu correo. Después, administración aprobará tu alta como asociado.',
            'Introdueix el codi enviat al correu. Després, administració aprovarà la teva alta com a associat.'));
        }
      } else if (mode === 'confirm') {
        const { error } = await auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' });
        if (error) throw error;
      } else if (mode === 'reset') {
        const { error } = await auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/' });
        if (error) throw error;
        setMessage(t('Si el correo tiene cuenta, recibirás instrucciones.', 'Si el correu té compte, rebràs instruccions.'));
      }
      setPassword(''); setCode('');
    } catch (err) {
      const failure = err as { code?: string; message?: string };
      setError(failure.code === 'invalid_credentials'
        ? t('Correo o contraseña incorrectos.', 'Correu o contrasenya incorrectes.')
        : failure.message || t('No se ha podido completar. Inténtalo de nuevo.', 'No s’ha pogut completar. Torna-ho a provar.'));
    } finally { setBusy(false); }
  }

  const header = (
    <header className="top">
      <img className="logo" src={logoOficial} alt="" />
      <div><h1>{APP_NAME}</h1><div className="sub">Lliçà de Vall · {t('desde el 2009', 'des del 2009')}</div></div>
      <div className="lang">
        <button className={`btn ${lang === 'ca' ? 'on' : ''}`} onClick={() => changeLang('ca')}>CA</button>
        <button className={`btn ${lang === 'es' ? 'on' : ''}`} onClick={() => changeLang('es')}>ES</button>
      </div>
    </header>
  );

  const splashOverlay = splash ? (
    <div className="splash" aria-hidden="true" onClick={() => setSplash(false)}>
      <img className="splash-logo" src={logoOficial} alt="" />
      <img className="splash-mascota" src={mascotaOficial} alt="" />
      <div className="splash-name">{APP_NAME}</div>
    </div>
  ) : null;

  if (!ready) return <>{splashOverlay}{header}<div className="wrap"><p className="muted">…</p></div></>;

  if (DEMO_MODE) {
    return (
      <>{splashOverlay}{header}
        <div className="demo-banner">
          <strong>{t('Modo demo local', 'Mode demo local')}</strong> — {t('datos de ejemplo en este navegador; aún sin servidor. Prueba los roles:', 'dades d’exemple en aquest navegador; encara sense servidor. Prova els rols:')}{' '}
          <select style={{ width: 'auto', minHeight: 44, display: 'inline-block', margin: 0 }} value={demoUserId}
            onChange={async (e) => { demoSetUser(e.target.value); setDemoUserId(e.target.value); const d = await demoApi({ type: 'state' }); setState(d.state); }}>
            {demoUsers().map((u) => <option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}
          </select>{' '}
          <button className="btn" onClick={() => { demoReset(); window.location.reload(); }}>{t('Reiniciar demo', 'Reinicia la demo')}</button>
        </div>
        {state && <Workspace state={state} api={demoApi} lang={lang} />}
      </>
    );
  }

  if (!session) {
    return (
      <>{splashOverlay}{header}<div className="wrap">
        <div className="hero">
          <img className="tractor" src={logoOficial} alt="" />
          <h2>{t('La mejor colla de Lliçà de Vall', 'La millor colla de Lliçà de Vall')}</h2>
          <p className="muted">{t('¿Quieres formar parte…? ¡Apúntate!', 'Vols formar part…? Apunta’t!')}</p>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        {message && <div className="notice" role="status">{message}</div>}
        <form className="card" onSubmit={submit}>
          {mode === 'register' && <>
            <label>{t('Nombre completo', 'Nom complet')}<input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></label>
            <label>DNI<input value={dni} onChange={(e) => setDni(e.target.value)} required autoComplete="off" /></label>
            <label>{t('Fecha de nacimiento', 'Data de naixement')}<input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} required /></label>
            <label>{t('Teléfono', 'Telèfon')}<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" /></label>
            <label>{t('Cuota', 'Quota')}
              <select value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
                {TIERS.map((option) => <option key={option} value={option}>{t(...REG_TIER_LABEL[option])} — {formatEuros(TIER_INFO[option].priceCents)}</option>)}
              </select></label>
            <label>{t('Talla camiseta técnica', 'Talla samarreta tècnica')}
              <select value={shirt} onChange={(e) => setShirt(e.target.value)}>
                {['S', 'M', 'L', 'XL'].map((x) => <option key={x} value={x}>{x}</option>)}
              </select></label>
            {tierHasAlcohol(tier) && (
              <label className="row"><input type="checkbox" style={{ width: 28, minHeight: 28 }} checked={adult} onChange={(e) => setAdult(e.target.checked)} required />
                {t('Confirmo que soy mayor de 18 años (cuota con alcohol)', 'Confirmo que sóc major de 18 anys (quota amb alcohol)')}</label>
            )}
          </>}
          <label>{t('Correo electrónico', 'Correu electrònic')}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
          {(mode === 'login' || mode === 'register') && (
            <label>{t('Contraseña', 'Contrasenya')}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
          )}
          {mode === 'confirm' && (
            <label>{t('Código recibido por correo', 'Codi rebut per correu')}
              <input value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" autoComplete="one-time-code" /></label>
          )}
          <button className="big" disabled={busy}>
            {mode === 'login' ? t('Entrar', 'Entra') : mode === 'register' ? t('Apuntarme', 'Apunta’m')
              : mode === 'confirm' ? t('Confirmar correo', 'Confirma el correu') : t('Recuperar contraseña', 'Recupera la contrasenya')}
          </button>
        </form>
        {mode !== 'register' && <button className="big green" onClick={() => setMode('register')}>{t('Quiero formar parte · Apuntarme', 'Vull formar part · Apunta’m')}</button>}
        {mode !== 'login' && <button className="big secondary" onClick={() => setMode('login')}>{t('Ya tengo cuenta · Entrar', 'Ja tinc compte · Entra')}</button>}
        {mode === 'login' && <button className="big secondary" onClick={() => setMode('reset')}>{t('Olvidé mi contraseña', 'He oblidat la contrasenya')}</button>}
      </div></>
    );
  }

  if (!state) return <>{splashOverlay}{header}<div className="wrap">{error ? <div className="error">{error}</div> : <p className="muted">…</p>}</div></>;

  if (state.pendingApproval) {
    return (
      <>{splashOverlay}{header}<div className="wrap">
        <div className="card">
          <h2>{t('Alta pendiente de aprobación', 'Alta pendent d’aprovació')}</h2>
          <p>{t('Gracias por apuntarte a La Colla del Tractor. Administración tiene que aprobar tu alta; cuando lo haga, aquí tendrás tu carnet con QR, las fiestas y la tienda.',
            'Gràcies per apuntar-te a La Colla del Tractor. Administració ha d’aprovar la teva alta; quan ho faci, aquí tindràs el carnet amb QR, les festes i la botiga.')}</p>
          {error && <div className="error">{error}</div>}
          {message && <div className="notice">{message}</div>}
          <label>{t('Código de configuración inicial (solo primer superadministrador)', 'Codi de configuració inicial (només primer superadministrador)')}
            <input value={setupCode} onChange={(e) => setSetupCode(e.target.value)} autoComplete="off" /></label>
          <button className="big secondary" disabled={busy} onClick={async () => {
            setBusy(true); setError('');
            try { const d = await collaApi({ type: 'claim_superadmin', code: setupCode }); setState(d.state); }
            catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setBusy(false); }
          }}>{t('Reclamar administración inicial', 'Reclama l’administració inicial')}</button>
          <button className="big secondary" onClick={() => supabase().auth.signOut()}>{t('Cerrar sesión', 'Tanca la sessió')}</button>
        </div>
      </div></>
    );
  }

  return <>{splashOverlay}{header}<Workspace state={state} api={collaApi} lang={lang} onSignOut={() => supabase().auth.signOut()} /></>;
}
