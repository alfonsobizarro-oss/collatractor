"use client";
import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { APP_NAME, DEMO_MODE, SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/config';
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
  // Proveedores OAuth activados en Supabase (se detectan en runtime: los
  // botones solo aparecen si Google/Apple están configurados; sin redeploy).
  const [oauth, setOauth] = useState<{ google: boolean; apple: boolean }>({ google: false, apple: false });
  const [oauthBusy, setOauthBusy] = useState<'google' | 'apple' | null>(null);
  const [oauthUrlError, setOauthUrlError] = useState(false);
  // Datos de socio a completar en la pantalla de alta pendiente.
  const [pName, setPName] = useState(''); const [pDni, setPDni] = useState('');
  const [pBirth, setPBirth] = useState(''); const [pPhone, setPPhone] = useState('');
  const [pTier, setPTier] = useState<Tier>('soci1'); const [pShirt, setPShirt] = useState('M');
  const [pAdult, setPAdult] = useState(false);
  const [splash, setSplash] = useState(true);

  useEffect(() => {
    // Animación de entrada corta: no bloquea el acceso y respeta reduced-motion.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setSplash(false);
    const splashTimer = setTimeout(() => setSplash(false), 1500);
    try { setLang((localStorage.getItem('colla-language') as Lang) || 'ca'); } catch {}
    try { const params = new URLSearchParams(window.location.search); if (params.has('apuntarse') || params.has('inscripcio')) setMode('register'); } catch {}
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    // Vuelta de OAuth con error (p. ej. cancelado): mensaje claro y URL limpia.
    try {
      const url = new URL(window.location.href);
      const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
      if (url.searchParams.has('error') || url.searchParams.has('error_description') || hash.has('error')) {
        setOauthUrlError(true);
        for (const k of ['error', 'error_code', 'error_description']) url.searchParams.delete(k);
        url.hash = '';
        window.history.replaceState(null, '', url.pathname + (url.search || ''));
      }
    } catch {}
    if (!DEMO_MODE) {
      fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } })
        .then((r) => (r.ok ? r.json() as Promise<any> : null))
        .then((d) => { if (d?.external) setOauth({ google: d.external.google === true, apple: d.external.apple === true }); })
        .catch(() => {}); // si falla, no se muestra ningún botón OAuth
    }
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

  useEffect(() => {
    const me = state?.me; if (!me) return;
    setPName(me.name || ''); setPDni(me.dni || ''); setPBirth(me.birth_date || '');
    setPPhone(me.phone || ''); setPTier(me.quota_tier || 'soci1');
    setPShirt(me.shirt_size || 'M'); setPAdult(me.adult_confirmed === true);
  }, [state?.me?.id]);

  async function signInOAuth(provider: 'google' | 'apple') {
    if (oauthBusy || busy) return;
    setOauthBusy(provider); setError(''); setMessage(''); setOauthUrlError(false);
    try {
      const { error } = await supabase().auth.signInWithOAuth({
        provider, options: { redirectTo: window.location.origin + '/' },
      });
      if (error) throw error; // si todo va bien, el navegador sale hacia el proveedor
    } catch {
      setOauthBusy(null);
      setError(provider === 'google'
        ? t('No se ha podido entrar con Google. Inténtalo de nuevo o entra con tu correo.', 'No s’ha pogut entrar amb Google. Torna-ho a provar o entra amb el correu.')
        : t('No se ha podido entrar con Apple. Inténtalo de nuevo o entra con tu correo.', 'No s’ha pogut entrar amb Apple. Torna-ho a provar o entra amb el correu.'));
    }
  }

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
        {oauthUrlError && !error && <div className="error" role="alert">{t('No se ha podido completar el acceso con Google/Apple (puede que lo hayas cancelado). Inténtalo de nuevo o entra con tu correo.', 'No s’ha pogut completar l’accés amb Google/Apple (potser l’has cancel·lat). Torna-ho a provar o entra amb el correu.')}</div>}
        {message && <div className="notice" role="status">{message}</div>}
        {(mode === 'login' || mode === 'register') && (oauth.google || oauth.apple) && (
          <div className="card">
            {oauth.google && (
              <button type="button" className="big oauth" disabled={!!oauthBusy || busy} onClick={() => signInOAuth('google')}>
                <svg width="26" height="26" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>
                {oauthBusy === 'google' ? t('Conectando con Google…', 'Connectant amb Google…') : t('Continuar con Google', 'Continua amb Google')}
              </button>
            )}
            {oauth.apple && (
              <button type="button" className="big oauth apple" disabled={!!oauthBusy || busy} onClick={() => signInOAuth('apple')}>
                <svg width="24" height="24" viewBox="0 0 384 512" aria-hidden="true"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>
                {oauthBusy === 'apple' ? t('Conectando con Apple…', 'Connectant amb Apple…') : t('Continuar con Apple', 'Continua amb Apple')}
              </button>
            )}
            <p className="muted">{t('Con Google o Apple también hace falta la aprobación de administración. Al entrar podrás completar tus datos de socio (DNI, fecha de nacimiento y cuota) antes de la aprobación.',
              'Amb Google o Apple també cal l’aprovació d’administració. En entrar podràs completar les dades de soci (DNI, data de naixement i quota) abans de l’aprovació.')}</p>
          </div>
        )}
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
          {(!state.me.name || !state.me.dni || !state.me.birth_date) && (
            <form onSubmit={async (e) => {
              e.preventDefault(); if (busy) return;
              setBusy(true); setError(''); setMessage('');
              try {
                const d = await collaApi({ type: 'profile.update', name: pName.trim(), dni: pDni.trim().toUpperCase(),
                  birth_date: pBirth || null, phone: pPhone.trim(), quota_tier: pTier, shirt_size: pShirt, adult_confirmed: pAdult });
                setState(d.state);
                setMessage(t('Datos guardados. Tu alta queda completa a la espera de aprobación de administración.',
                  'Dades desades. La teva alta queda completa a l’espera de l’aprovació d’administració.'));
              } catch (err) { setError(err instanceof Error ? err.message : 'Error'); }
              finally { setBusy(false); }
            }}>
              <h3>{t('Completa tus datos de socio', 'Completa les teves dades de soci')}</h3>
              <p className="muted">{t('Para que administración pueda aprobar tu alta necesitamos estos datos. Hasta la aprobación no tendrás acceso al carnet ni a la tienda.',
                'Perquè administració pugui aprovar la teva alta necessitem aquestes dades. Fins a l’aprovació no tindràs accés al carnet ni a la botiga.')}</p>
              <label>{t('Nombre completo', 'Nom complet')}<input value={pName} onChange={(e) => setPName(e.target.value)} required autoComplete="name" /></label>
              <label>DNI<input value={pDni} onChange={(e) => setPDni(e.target.value)} required autoComplete="off" /></label>
              <label>{t('Fecha de nacimiento', 'Data de naixement')}<input type="date" value={pBirth} onChange={(e) => setPBirth(e.target.value)} required /></label>
              <label>{t('Teléfono', 'Telèfon')}<input value={pPhone} onChange={(e) => setPPhone(e.target.value)} inputMode="tel" autoComplete="tel" /></label>
              <label>{t('Cuota', 'Quota')}
                <select value={pTier} onChange={(e) => setPTier(e.target.value as Tier)}>
                  {TIERS.map((option) => <option key={option} value={option}>{t(...REG_TIER_LABEL[option])} — {formatEuros(TIER_INFO[option].priceCents)}</option>)}
                </select></label>
              <label>{t('Talla camiseta técnica', 'Talla samarreta tècnica')}
                <select value={pShirt} onChange={(e) => setPShirt(e.target.value)}>
                  {['S', 'M', 'L', 'XL'].map((x) => <option key={x} value={x}>{x}</option>)}
                </select></label>
              {tierHasAlcohol(pTier) && (
                <label className="row"><input type="checkbox" style={{ width: 28, minHeight: 28 }} checked={pAdult} onChange={(e) => setPAdult(e.target.checked)} required />
                  {t('Confirmo que soy mayor de 18 años (cuota con alcohol)', 'Confirmo que sóc major de 18 anys (quota amb alcohol)')}</label>
              )}
              <button className="big" disabled={busy}>{t('Guardar mis datos', 'Desa les meves dades')}</button>
            </form>
          )}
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
