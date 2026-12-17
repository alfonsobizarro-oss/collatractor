"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { can, formatEuros, TIERS, TIER_INFO, tierHasAlcohol, tierHasPack, type Tier, type ScanKind } from '@/lib/domain';
import galleryData from '@/lib/gallery-data.json';
import type { AppState, Party, Product } from '@/lib/types';
import { Announcements, ProgramAndShifts, Competition, Branding, PhotoSubmit, AdminRecords, History } from './festes';
import { logoOficial, mascotaOficial } from './branding-data';
import { shopImageFor } from './shop-images';
import { AdminImport } from './admin-import';
import { AdminMembers } from './admin-members';

export type Lang = 'es' | 'ca';
type Tab = 'inici' | 'carnet' | 'festes' | 'competicio' | 'botiga' | 'galeria' | 'imatge' | 'contacte' | 'porta' | 'admin';
type Api = (body: Record<string, unknown>) => Promise<any>;

const ROLE_LABEL: Record<string, [string, string]> = {
  superadmin: ['Superadministrador', 'Superadministrador'],
  admin: ['Administrador', 'Administrador'],
  editor: ['Editor (puerta)', 'Editor (porta)'],
  user: ['Asociado', 'Associat'],
};
const TIER_LABEL: Record<Tier, [string, string]> = {
  soci1: ['Soci 1 · básico', 'Soci 1 · bàsic'],
  soci2: ['Soci 2 · socio + pack merch', 'Soci 2 · soci + pack merch'],
  soci3: ['Soci 3 · socio + alcohol (+18)', 'Soci 3 · soci + alcohol (+18)'],
  soci4: ['Soci 4 · completa: pack + alcohol (+18)', 'Soci 4 · completa: pack + alcohol (+18)'],
};
const TIER_DETAIL: Record<Tier, [string, string]> = {
  soci1: ['Cuota básica de socio.', 'Quota bàsica de soci.'],
  soci2: ['Socio + pack: camiseta técnica logo 2026, vaso y cuelgavaso.', 'Soci + pack: samarreta tècnica logo 2026, got i penjagots.'],
  soci3: ['Socio + alcohol. Solo mayores de 18 años.', 'Soci + alcohol. Només majors de 18 anys.'],
  soci4: ['Socio + pack merch + alcohol. Solo mayores de 18 años.', 'Soci + pack merch + alcohol. Només majors de 18 anys.'],
};
const ORDER_LABEL: Record<string, [string, string]> = {
  pending_payment: ['Pendiente de pago', 'Pendent de pagament'], paid: ['Pagado', 'Pagat'],
  preparing: ['Preparando', 'Preparant'], delivered: ['Entregado', 'Entregat'], cancelled: ['Cancelado', 'Cancel·lat'],
};
const SCAN_REASON: Record<string, [string, string]> = {
  already_entered: ['Ya ha entrado (QR reutilizado)', 'Ja ha entrat (QR reutilitzat)'],
  not_registered: ['No está inscrito en esta fiesta', 'No està inscrit en aquesta festa'],
  no_drinks_left: ['Sin bebidas incluidas restantes', 'Sense begudes incloses restants'],
  no_alcohol_left: ['Sin alcohol incluido restante', 'Sense alcohol inclòs restant'],
  not_entered_yet: ['Primero tiene que registrar la entrada', 'Primer ha de registrar l’entrada'],
  invalid_qr: ['QR no válido o caducado', 'QR no vàlid o caducat'],
  no_pack_in_tier: ['Su cuota no incluye pack (o cuota sin pagar)', 'La seva quota no inclou pack (o quota sense pagar)'],
  pack_already_delivered: ['Pack ya entregado esta temporada', 'Pack ja lliurat aquesta temporada'],
  inactive_user: ['Usuario no activo', 'Usuari no actiu'],
};

async function payWithStripe(run: any, body: Record<string, unknown>) {
  const data = await run({ type: 'payment.checkout', ...body });
  if (data.checkoutUrl) window.location.assign(data.checkoutUrl);
}

export default function Workspace({ state, api, lang, onSignOut }: {
  state: AppState; api: Api; lang: Lang; onSignOut?: () => void;
}) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const [tab, setTab] = useState<Tab>('inici');
  const [current, setCurrent] = useState<AppState>(state);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { setCurrent(state); }, [state]);

  const run = useCallback(async (body: Record<string, unknown>, okMessage?: string) => {
    setError(''); setNotice('');
    try {
      const data = await api(body);
      if (data.state) setCurrent(data.state);
      if (okMessage) setNotice(okMessage);
      return data;
    } catch (e) { setError(e instanceof Error ? e.message : 'Error'); throw e; }
  }, [api]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pago = params.get('pago'); const paymentId = params.get('payment_id');
    if (!pago) return;
    window.history.replaceState({}, '', window.location.pathname);
    if (pago === 'ok' && paymentId) {
      run({ type: 'payment.confirm', paymentId }).then((data: any) => {
        setNotice(data.paymentStatus === 'paid'
          ? t('Pago confirmado. ¡Gracias!', 'Pagament confirmat. Gràcies!')
          : t('Pago recibido por Stripe; en unos segundos quedará confirmado. Recarga si no se actualiza.', 'Pagament rebut per Stripe; en uns segons quedarà confirmat. Recarrega si no s’actualitza.'));
      }).catch(() => {});
    } else if (pago === 'cancelado') {
      setNotice(t('Pago cancelado. No se ha cobrado nada.', 'Pagament cancel·lat. No s’ha cobrat res.'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const me = current.me;
  const staff = can(me.role, 'scan');
  const appName = current.settings?.app?.name || 'La Colla del Tractor';
  const tabs: [Tab, string, string][] = [
    ['inici', 'Inicio', 'Inici'], ['carnet', 'Carnet', 'Carnet'], ['festes', 'Fiestas', 'Festes'],
    ['competicio', 'Competición', 'Competició'], ['botiga', 'Tienda', 'Botiga'], ['galeria', 'Galería', 'Galeria'], ['imatge', 'Imagen', 'Imatge'], ['contacte', 'Contacto', 'Contacte'],
    ...(staff ? [['porta', 'Puerta QR', 'Porta QR'], ['admin', 'Admin', 'Admin']] as [Tab, string, string][] : []),
  ];

  return (
    <div className="wrap">
      {error && <div className="error" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}
      {tab === 'inici' && (
        <section>
          <Announcements state={current} lang={lang} />
          <div className="hero">
            <img className="tractor" src={logoOficial} alt={appName} />
            <h2>{t('La mejor colla de Lliçà de Vall', 'La millor colla de Lliçà de Vall')}</h2>
            <p className="muted">{t('Desde el 2009', 'Des del 2009')} · Lliçà de Vall</p>
          </div>
          <div className="card">
            <p><strong>{me.name || me.email}</strong> <span className="badge">{t(...ROLE_LABEL[me.role])}</span></p>
            <p className="muted">{t('N.º de asociado', 'Núm. d’associat')}: {me.member_no}</p>
            <button className="big" onClick={() => setTab('carnet')}>{t('Mi carnet con QR', 'El meu carnet amb QR')}</button>
            <button className="big secondary" onClick={() => setTab('festes')}>{t('Fiestas y cuotas', 'Festes i quotes')}</button>
            <button className="big secondary" onClick={() => setTab('competicio')}>{t('Competiciones y porra','Competicions i porra')}</button>
            <button className="big secondary" onClick={() => setTab('botiga')}>{t('Merchan · Tienda online', 'Merchan · Botiga online')}</button>
            {onSignOut && <button className="big secondary" onClick={onSignOut}>{t('Cerrar sesión', 'Tanca la sessió')}</button>}
          </div>
          <div className="card" style={{ textAlign: 'center' }}>
            <img src={mascotaOficial} alt={t('Mascota esqueleto de la colla', 'Mascota esquelet de la colla')} style={{ maxHeight: 220 }} />
            <p>{t('Si quieres vivir las fiestas de Vall de otra manera, disfrutando de un ambiente muy familiar en un entorno único y participando en todas las pruebas y escenas… ¡Apúntate a la colla naranja, la mejor colla de Lliçà de Vall!',
              'Si voleu viure les festes de Vall d’una altra manera, gaudint d’un entorn molt familiar amb un entorn únic i participant en totes les proves, escenes, etc.… Apunteu-vos a la colla taronja, la millor colla de Lliçà de Vall!')}</p>
          </div>
          <div className="card">
            <h3>{t('¿Quieres formar parte de la mejor colla de Lliçà de Vall?', 'Vols formar part de la millor colla de Lliçà de Vall?')}</h3>
            <p className="muted">{t('Comparte la app con quien quiera apuntarse: se registra con sus datos y administración aprueba el alta.', 'Comparteix l’app amb qui vulgui apuntar-se: es registra amb les seves dades i administració aprova l’alta.')}</p>
            <button className="big green" onClick={async () => { const url = window.location.origin + '/?apuntarse=1'; const text = t('Apúntate a La Colla del Tractor:', 'Apunta’t a La Colla del Tractor:'); try { if (navigator.share) await navigator.share({ title: 'La Colla del Tractor', text, url }); else { await navigator.clipboard.writeText(text + ' ' + url); alert(t('Enlace copiado: ', 'Enllaç copiat: ') + url); } } catch {} }}>{t('Compartir enlace de inscripción', 'Comparteix l’enllaç d’inscripció')}</button>
          </div>
        </section>
      )}
      {tab === 'carnet' && <Carnet state={current} run={run} lang={lang} appName={appName} />}
      {tab === 'festes' && <><Parties state={current} run={run} lang={lang} /><ProgramAndShifts state={current} run={run} lang={lang} /></>}
      {tab === 'competicio' && <Competition state={current} run={run} lang={lang} />}
      {tab === 'imatge' && <Branding lang={lang} />}
      {tab === 'botiga' && <Shop state={current} run={run} lang={lang} />}
      {tab === 'galeria' && <><Gallery state={current} lang={lang} /><PhotoSubmit state={current} run={run} lang={lang} staff={staff} /></>}
      {tab === 'contacte' && <Contact state={current} run={run} lang={lang} />}
      {tab === 'porta' && staff && <Door state={current} api={api} lang={lang} refresh={() => run({ type: 'state' })} />}
      {tab === 'admin' && staff && <Admin state={current} run={run} lang={lang} />}
      <nav className="tabs" aria-label="Secciones">
        {tabs.map(([id, es, ca]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{t(es, ca)}</button>
        ))}
      </nav>
    </div>
  );
}

function Carnet({ state, run, lang, appName }: { state: AppState; run: any; lang: Lang; appName: string }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const [qrImg, setQrImg] = useState('');
  const [name, setName] = useState(state.me.name);
  const [phone, setPhone] = useState(state.me.phone);
  const [tier, setTier] = useState<Tier>(state.me.quota_tier);
  const [shirt, setShirt] = useState(state.me.shirt_size || '');
  const [birth, setBirth] = useState(state.me.birth_date || '');
  const [dni, setDni] = useState('');
  const [adult, setAdult] = useState(!!state.me.adult_confirmed);
  useEffect(() => {
    run({ type: 'qr.token' }).then(async (data: any) => {
      if (data.qr) setQrImg(await QRCode.toDataURL(data.qr, { width: 480, margin: 1 }));
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.me.qr_version]);
  return (
    <section>
      <div className="carnet">
        <img className="logo" src={logoOficial} alt="" />
        <h2 style={{ margin: '6px 0' }}>{appName}</h2>
        <p className="muted" style={{ margin: 0 }}>Lliçà de Vall · {t('desde el 2009', 'des del 2009')}</p>
        <div className="qr">{qrImg ? <img src={qrImg} alt="QR" /> : <p style={{ color: '#333' }}>…</p>}</div>
        <p style={{ fontSize: 22, fontWeight: 800, margin: '4px 0' }}>{state.me.name || state.me.email}</p>
        <p className="muted">{t('N.º de asociado', 'Núm. d’associat')} {state.me.member_no} · {t(...ROLE_LABEL[state.me.role])}</p>
        <p><span className="badge">{t(...TIER_LABEL[state.me.quota_tier])}</span>{' '}
          <span className={`badge ${state.me.quota_status === 'paid' ? 'ok' : 'bad'}`}>{state.me.quota_status === 'paid' ? t('cuota pagada', 'quota pagada') : t('cuota pendiente de pago', 'quota pendent de pagament')}</span>{' '}
          {tierHasAlcohol(state.me.quota_tier) && <span className="badge">+18</span>}</p>
        <small>{t('Enseña este QR en la puerta. No contiene tus datos personales: es un código firmado que solo valida el servidor.', 'Ensenya aquest QR a la porta. No conté les teves dades personals: és un codi signat que només valida el servidor.')}</small>
        {state.me.quota_status !== 'paid' && (
          state.paymentConfig?.stripe
            ? <button className="big green" onClick={() => payWithStripe(run, { kind: 'quota', lang })}>
                {t('Pagar cuota con Stripe', 'Paga la quota amb Stripe')} · {formatEuros(state.settings?.default_quotas?.[state.me.quota_tier] ?? TIER_INFO[state.me.quota_tier].priceCents)}
              </button>
            : <p><small>{t('Pago online pendiente de conectar Stripe; administración te dirá cómo pagar la cuota.', 'Pagament en línia pendent de connectar Stripe; administració et dirà com pagar la quota.')}</small></p>
        )}
      </div>
      <div className="card">
        <h3>{t('Mis datos', 'Les meves dades')}</h3>
        <label>{t('Nombre y apellidos', 'Nom i cognoms')}<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>{t('Teléfono', 'Telèfon')}<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        <label>{t('Cuota', 'Quota')}
          <select value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
            {TIERS.map((option) => <option key={option} value={option}>{t(...TIER_LABEL[option])} — {formatEuros(state.settings?.default_quotas?.[option] ?? TIER_INFO[option].priceCents)}</option>)}
          </select></label>
        <small>{t(...TIER_DETAIL[tier])}</small>
        <label>{t('Talla camiseta técnica', 'Talla samarreta tècnica')}
          <select value={shirt} onChange={(e) => setShirt(e.target.value)}>
            <option value="">—</option>{['S', 'M', 'L', 'XL'].map((x) => <option key={x} value={x}>{x}</option>)}
          </select></label>
        <label>{t('Fecha de nacimiento', 'Data de naixement')}<input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
        <label>{t('DNI (solo lo ve administración)', 'DNI (només el veu administració)')}<input value={dni} onChange={(e) => setDni(e.target.value)} autoComplete="off" placeholder={state.me.dni ? '••••' : ''} /></label>
        {tierHasAlcohol(tier) && (
          <label className="row"><input type="checkbox" style={{ width: 28, minHeight: 28 }} checked={adult} onChange={(e) => setAdult(e.target.checked)} />
            {t('Confirmo que soy mayor de 18 años (cuota con alcohol)', 'Confirmo que sóc major de 18 anys (quota amb alcohol)')}</label>
        )}
        <button className="big" onClick={() => run({ type: 'profile.update', name, phone, quota_tier: tier, shirt_size: shirt, birth_date: birth || null, adult_confirmed: adult, ...(dni ? { dni } : {}) }, t('Datos guardados.', 'Dades desades.'))}>{t('Guardar', 'Desa')}</button>
        <button className="big secondary" onClick={() => run({ type: 'qr.rotate' }, t('Carnet renovado: el QR anterior ya no sirve.', 'Carnet renovat: el QR anterior ja no serveix.'))}>
          {t('Renovar QR (si perdí el móvil o compartí captura)', 'Renova el QR (si he perdut el mòbil o he compartit captura)')}
        </button>
      </div>
    </section>
  );
}

function Parties({ state, run, lang }: { state: AppState; run: any; lang: Lang }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  return (
    <section><h2>{t('Calendario de fiestas', 'Calendari de festes')}</h2>
      <div className="card">
        <p>{t('Tu cuota', 'La teva quota')}: <strong>{t(...TIER_LABEL[state.me.quota_tier])}</strong>{' '}
          <span className={`badge ${state.me.quota_status === 'paid' ? 'ok' : 'bad'}`}>{state.me.quota_status === 'paid' ? t('pagada', 'pagada') : t('pendiente de pago', 'pendent de pagament')}</span></p>
        <small>{t(...TIER_DETAIL[state.me.quota_tier])} {t('Puedes cambiarla en tu carnet.', 'Pots canviar-la al carnet.')}</small>
        {state.me.quota_status !== 'paid' && state.paymentConfig?.stripe && (
          <button className="big green" onClick={() => payWithStripe(run, { kind: 'quota', lang })}>
            {t('Pagar cuota con Stripe', 'Paga la quota amb Stripe')} · {formatEuros(state.settings?.default_quotas?.[state.me.quota_tier] ?? TIER_INFO[state.me.quota_tier].priceCents)}
          </button>
        )}
      </div>
      {state.parties.length === 0 && <p className="muted">{t('No hay fiestas anunciadas todavía. Administración publica aquí el calendario.', 'No hi ha festes anunciades encara. Administració publica aquí el calendari.')}</p>}
      {state.parties.map((party) => {
        const mine = state.myRegistrations.find((r) => r.party_id === party.id);
        return (
          <article key={party.id} className="card">
            <h3 style={{ marginTop: 0 }}>{party.title}</h3>
            <p className="muted">{new Date(party.starts_at).toLocaleString(lang === 'ca' ? 'ca-ES' : 'es-ES')} {party.place && `· ${party.place}`}</p>
            {party.description && <p>{party.description}</p>}
            <p><small>{t(`Incluye ${party.drinks_included} bebidas${tierHasAlcohol(state.me.quota_tier) ? ` y ${party.alcohol_included} de alcohol` : ''} según tu cuota.`, `Inclou ${party.drinks_included} begudes${tierHasAlcohol(state.me.quota_tier) ? ` i ${party.alcohol_included} d’alcohol` : ''} segons la teva quota.`)}</small></p>
            {party.extra_price_cents > 0 && <p className="price">{t('Suplemento', 'Suplement')}: {formatEuros(party.extra_price_cents)}</p>}
            {mine && <p><span className="badge ok">{t('Inscrito', 'Inscrit')} · {mine.payment_status === 'paid' ? t('pagado', 'pagat') : mine.payment_status === 'free' ? t('incluido en tu cuota', 'inclòs en la teva quota') : t('pendiente de pago', 'pendent de pagament')}</span></p>}
            {!mine && <button className="big green" onClick={() => run({ type: 'party.register', partyId: party.id }, t('Inscripción guardada. Enseña tu carnet QR en la puerta.', 'Inscripció desada. Ensenya el carnet QR a la porta.'))}>{t('Apuntarme', 'Apunta’m')}</button>}
          </article>
        );
      })}
    </section>
  );
}

function Gallery({ state, lang }: { state: AppState; lang: Lang }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const [open, setOpen] = useState<string | null>(null);
  const photos = (galleryData as any).photos as { src: string; date: string; name: string }[];
  const videos = (galleryData as any).videos as string[];
  const groups = new Map<string, typeof photos>();
  for (const photo of photos) groups.set(photo.date, [...(groups.get(photo.date) || []), photo]);
  const monthLabel = (date: string) => {
    const d = new Date(date + 'T00:00:00');
    return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString(lang === 'ca' ? 'ca-ES' : 'es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  return (
    <section><h2>{t('Galería', 'Galeria')}</h2>
      <p className="muted">{t('Fotos de la colla (octubre de 2025, fecha del archivo). Toca una foto para verla grande.', 'Fotos de la colla (octubre de 2025, data de l’arxiu). Toca una foto per veure-la gran.')}</p>
      {[...groups.entries()].map(([date, group]) => (
        <div key={date}><h3>{monthLabel(date)} · {group.length} {t('fotos', 'fotos')}</h3>
          <div className="grid gallery" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {group.map((photo) => (
              <button key={photo.src} onClick={() => setOpen(photo.src)} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer' }}>
                <img src={photo.src} alt={photo.name} loading="lazy" style={{ aspectRatio: '4/3', objectFit: 'cover' }} />
              </button>
            ))}
          </div>
        </div>
      ))}
      {state.gallery.length > 0 && <><h3>{t('Más fotos', 'Més fotos')}</h3><div className="grid gallery">
        {state.gallery.map((g) => (
          <figure key={g.id} className="card" style={{ margin: 0 }}>
            <img src={g.image_url} alt={g.title} loading="lazy" onClick={() => setOpen(g.image_url)} />
            {g.title && <figcaption className="muted">{g.title}</figcaption>}
          </figure>
        ))}</div></>}
      {videos.length > 0 && <div className="card"><h3>{t('Vídeos', 'Vídeos')}</h3>
        {videos.map((v) => <p key={v}><a href={v} target="_blank" rel="noreferrer">{v}</a></p>)}</div>}
      {open && (
        <div onClick={() => setOpen(null)} role="dialog" aria-label={t('Foto ampliada', 'Foto ampliada')}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.92)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <img src={open} alt="" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 12 }} />
        </div>
      )}
    </section>
  );
}

function Shop({ state, run, lang }: { state: AppState; run: any; lang: Lang }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const [cart, setCart] = useState<{ productId: string; size?: string; qty: number }[]>([]);
  const [sizes, setSizes] = useState<Record<string, string>>({}); const [pickup,setPickup]=useState('fiesta');
  const total = cart.reduce((sum, line) => {
    const p = state.products.find((x) => x.id === line.productId);
    return sum + (p ? p.price_cents * line.qty : 0);
  }, 0);
  const add = (p: Product) => {
    const size = p.sizes.length ? (sizes[p.id] || p.sizes[0]) : undefined;
    setCart((prev) => {
      const i = prev.findIndex((l) => l.productId === p.id && l.size === size);
      if (i >= 0) { const next = [...prev]; next[i] = { ...next[i], qty: Math.min(20, next[i].qty + 1) }; return next; }
      return [...prev, { productId: p.id, size, qty: 1 }];
    });
  };
  return (
    <section><div style={{textAlign:'center'}}><img src={logoOficial} alt="" style={{maxWidth:150,width:'45%'}} /></div><h2>{t('Merchan · Tienda online', 'Merchan · Botiga online')}</h2>
      <div className="grid">
        {state.products.map((p) => (
          <article key={p.id} className="card" style={{ margin: 0 }}>
            {(shopImageFor(p.name) || p.image_url) && <img src={shopImageFor(p.name) || p.image_url} alt={p.name} loading="lazy" style={{ width: '100%', aspectRatio: '4/5', objectFit: 'cover', borderRadius: 12 }} />}
            <h3 style={{ margin: '8px 0' }}>{p.name}</h3>
            {p.is_example && <span className="badge example">{t('Pendiente de confirmar artículo/precio real', 'Pendent de confirmar article/preu real')}</span>}
            <p className="muted">{p.description}</p>
            <p className="price">{p.price_cents === 0 ? t('Precio pendiente', 'Preu pendent') : formatEuros(p.price_cents)}</p>
            {p.stock !== null && p.stock !== undefined && <p><span className={`badge ${p.stock > 0 ? 'ok' : 'bad'}`}>{p.stock > 0 ? `${t('Stock', 'Estoc')}: ${p.stock}` : t('Sin stock', 'Sense estoc')}</span></p>}
            {p.sizes.length > 0 && (
              <div className="row">{p.sizes.map((s) => (
                <button key={s} className={`btn ${(sizes[p.id] || p.sizes[0]) === s ? 'on' : ''}`} onClick={() => setSizes({ ...sizes, [p.id]: s })}>{s}</button>
              ))}</div>
            )}
            <button className="big" disabled={p.stock === 0} onClick={() => add(p)}>{t('Añadir al carrito', 'Afegeix a la cistella')}</button>
          </article>
        ))}
      </div>
      <div className="card">
        <h3>{t('Carrito', 'Cistella')}</h3>
        {cart.length === 0 && <p className="muted">{t('Carrito vacío.', 'Cistella buida.')}</p>}
        {cart.map((line, i) => {
          const p = state.products.find((x) => x.id === line.productId);
          return <p key={i}>{line.qty} × {p?.name} {line.size && `(${line.size})`} — {formatEuros((p?.price_cents || 0) * line.qty)}{' '}
            <button className="btn" onClick={() => setCart(cart.filter((_, j) => j !== i))}>✕</button></p>;
        })}
        {cart.length > 0 && <>
          <p className="price">{t('Total', 'Total')}: {formatEuros(total)}</p><label>{t('Recogida','Recollida')}<select value={pickup} onChange={e=>setPickup(e.target.value)}><option value="fiesta">{t('Recoger en la fiesta (sin envío)','Recollir a la festa (sense enviament)')}</option><option value="contactar">{t('Contactad conmigo','Contacteu amb mi')}</option></select></label>
          {state.paymentConfig?.stripe && (
            <button className="big green" onClick={async () => {
              const data = await run({ type: 'order.create', lines: cart, paymentProvider: 'stripe', pickup });
              setCart([]);
              if (data.orderId) await payWithStripe(run, { kind: 'order', orderId: data.orderId, lang });
            }}>{t('Pagar con Stripe', 'Paga amb Stripe')} · {formatEuros(total)}</button>
          )}
          <button className="big secondary" onClick={async () => {
            await run({ type: 'order.create', lines: cart, paymentProvider: 'manual', pickup },
              t('Pedido creado, pendiente de pago. Recogida en la fiesta; administración te dirá cómo pagarlo.', 'Comanda creada, pendent de pagament. Recollida a la festa; administració et dirà com pagar-la.'));
            setCart([]);
          }}>{t('Hacer pedido y pagar en mano', 'Fes la comanda i paga en mà')}</button>
        </>}
      </div>
      <div className="card"><h3>{t('Mis pedidos', 'Les meves comandes')}</h3>
        {state.myOrders.length === 0 && <p className="muted">{t('Sin pedidos todavía.', 'Sense comandes encara.')}</p>}
        {state.myOrders.map((o) => (
          <p key={o.id}><strong>{formatEuros(o.total_cents)}</strong> · <span className="badge">{t(...(ORDER_LABEL[o.status] || [o.status, o.status]))}</span><br />
            <small>{o.items.map((i) => `${i.qty}× ${i.name}${i.size ? ` (${i.size})` : ''}`).join(', ')}{o.pickup==='fiesta'?` · ${t('recogida en fiesta','recollida a la festa')}`:''}</small>
            {o.status === 'pending_payment' && state.paymentConfig?.stripe && (
              <><br /><button className="btn primary" onClick={() => payWithStripe(run, { kind: 'order', orderId: o.id, lang })}>{t('Pagar con Stripe', 'Paga amb Stripe')}</button></>
            )}</p>
        ))}
      </div>
    </section>
  );
}

function Contact({ state, run, lang }: { state: AppState; run: any; lang: Lang }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const contact = state.settings?.contact || {};
  const [name, setName] = useState(state.me.name);
  const [phone, setPhone] = useState(state.me.phone);
  const [tier, setTier] = useState<Tier>(state.me.quota_tier);
  const [shirt, setShirt] = useState(state.me.shirt_size || '');
  const [birth, setBirth] = useState(state.me.birth_date || '');
  const [dni, setDni] = useState('');
  const [adult, setAdult] = useState(!!state.me.adult_confirmed);
  return (
    <section><h2>{t('Contacto', 'Contacte')}</h2>
      <div className="card">
        <p><strong>La Colla del Tractor</strong> · Lliçà de Vall · {t('desde el 2009', 'des del 2009')}</p>
        <p>{t('¿Queréis saber de nosotros? Si queréis vivir las fiestas de Vall de otra manera, disfrutando de un ambiente muy familiar en un entorno único y participando en todas las pruebas y escenas… ¡Apuntaos a la colla naranja, la mejor colla de Lliçà de Vall!',
          'Voleu saber de nosaltres? Si voleu viure les festes de Vall d’una altra manera, gaudint d’un entorn molt familiar amb un entorn únic i participant en totes les proves, escenes, etc.… Apunteu-vos a la colla taronja, la millor colla de Lliçà de Vall!')}</p>
        <img src={mascotaOficial} alt="" style={{ maxHeight: 180 }} />
        {contact.address && <p>{contact.address}</p>}
        {contact.email && <p><a href={`mailto:${contact.email}`}>{contact.email}</a></p>}
        {contact.phone && <p><a href={`tel:${contact.phone}`}>{contact.phone}</a></p>}
        {contact.notes && <p className="muted">{contact.notes}</p>}
        <p><a href="https://lacolladeltractor.com" target="_blank" rel="noreferrer">lacolladeltractor.com</a></p>
      </div>
      <div className="card">
        <h3>{t('¿Quieres formar parte…? ¡Apúntate!', 'Vols formar part…? Apunta’t!')}</h3>
        <p className="muted">{t('Deja tus datos y administración te dará de alta como asociado.', 'Deixa les teves dades i administració et donarà d’alta com a associat.')}</p>
        <label>{t('Nombre y apellidos', 'Nom i cognoms')}<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>{t('Teléfono', 'Telèfon')}<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        <button className="big green" onClick={() => run({ type: 'profile.update', name, phone }, t('¡Gracias! Tus datos están guardados.', 'Gràcies! Les teves dades estan desades.'))}>{t('Apuntarme', 'Apunta’m')}</button>
      </div>
    </section>
  );
}

function Door({ state, api, lang, refresh }: { state: AppState; api: Api; lang: Lang; refresh: () => void }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const [partyId, setPartyId] = useState(state.parties[0]?.id || '');
  const [kind, setKind] = useState<ScanKind>('entry');
  const [manual, setManual] = useState('');
  const [result, setResult] = useState<any>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const submit = useCallback(async (qr: string) => {
    try {
      const data = await api({ type: 'scan', partyId, kind, qr });
      setResult(data.scan);
      if (navigator.vibrate) navigator.vibrate(data.scan.ok ? 80 : [60, 60, 60]);
      refresh();
    } catch (e) { setResult({ ok: false, reason: 'invalid_qr', message: e instanceof Error ? e.message : '' }); }
  }, [api, partyId, kind, refresh]);

  const startCamera = async () => {
    const Detector = (window as any).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setResult({ ok: false, reason: 'invalid_qr', message: t('Este navegador no puede escanear con cámara; pega el código a mano.', 'Aquest navegador no pot escanejar amb càmera; enganxa el codi a mà.') });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream; setScanning(true);
      requestAnimationFrame(async () => {
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}); }
        const detector = new Detector({ formats: ['qr_code'] });
        const tick = async () => {
          if (!streamRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length) { stopCamera(); submit(codes[0].rawValue); return; }
          } catch {}
          setTimeout(tick, 350);
        };
        tick();
      });
    } catch { setResult({ ok: false, reason: 'invalid_qr', message: t('Sin permiso de cámara.', 'Sense permís de càmera.') }); }
  };
  const stopCamera = () => { streamRef.current?.getTracks().forEach((tr) => tr.stop()); streamRef.current = null; setScanning(false); };
  useEffect(() => stopCamera, []);

  return (
    <section><h2>{t('Puerta · Validar QR', 'Porta · Valida QR')}</h2>
      <div className="card">
        <label>{t('Fiesta', 'Festa')}
          <select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
            {state.parties.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select></label>
        <div className="row">
          {([['entry', 'Entrada', 'Entrada'], ['drink', 'Bebida', 'Beguda'], ['alcohol', 'Alcohol', 'Alcohol'], ['pack', 'Entregar pack', 'Lliura pack']] as [ScanKind, string, string][]).map(([k, es, ca]) => (
            <button key={k} className={`btn ${kind === k ? 'on' : ''}`} style={{ minHeight: 60, fontSize: 18 }} onClick={() => setKind(k)}>{t(es, ca)}</button>
          ))}
        </div>
        {scanning
          ? <><video ref={videoRef} className="scanner" playsInline muted /><button className="big danger" onClick={stopCamera}>{t('Parar cámara', 'Atura la càmera')}</button></>
          : <button className="big" onClick={startCamera}>{t('📷 Escanear con la cámara', '📷 Escaneja amb la càmera')}</button>}
        <label>{t('…o pega el código del carnet', '…o enganxa el codi del carnet')}
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="ct1.…" /></label>
        <button className="big secondary" disabled={!manual.trim()} onClick={() => { submit(manual.trim()); setManual(''); }}>{t('Validar código', 'Valida el codi')}</button>
        <small>{t('Anti-reutilización: un solo acceso por fiesta y bebidas según cuota; cada escaneo queda registrado.', 'Antireutilització: un sol accés per festa i begudes segons quota; cada escaneig queda registrat.')}</small>
      </div>
      {result && (
        <div className={`scan-result ${result.ok ? 'ok' : 'bad'}`} role="status">
          {result.ok ? '✅ ' + t('Correcto', 'Correcte') : '⛔ ' + t(...(SCAN_REASON[result.reason] || [result.reason, result.reason]))}
          {result.guest && <div>{result.guest.name} · {t('n.º', 'núm.')} {result.guest.member_no}
            {result.guest.tier && <> · {t(...TIER_LABEL[result.guest.tier as Tier])}</>}</div>}
          {result.ok && result.remaining && kind !== 'pack' && <div className="muted">{t(`Quedan ${result.remaining.drinks} bebidas y ${result.remaining.alcohol} de alcohol.`, `Queden ${result.remaining.drinks} begudes i ${result.remaining.alcohol} d’alcohol.`)}</div>}
          {result.ok && kind === 'pack' && <div className="muted">{t(`Pack: camiseta técnica 2026 talla ${result.guest?.shirt_size || '?'}, vaso y cuelgavaso.`, `Pack: samarreta tècnica 2026 talla ${result.guest?.shirt_size || '?'}, got i penjagots.`)}</div>}
          {result.message && <div className="muted">{result.message}</div>}
        </div>
      )}
    </section>
  );
}

function Admin({ state, run, lang }: { state: AppState; run: any; lang: Lang }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const me = state.me;
  const userName = (id: string | null) => state.users?.find((u) => u.id === id)?.name || id || '—';
  const partyTitle = (id: string) => state.parties.find((p) => p.id === id)?.title || id;
  const [partyForm, setPartyForm] = useState<any>(null);
  const [productForm, setProductForm] = useState<any>(null);
  const [galleryForm, setGalleryForm] = useState({ title: '', image_url: '' });
  const quotas = state.settings?.default_quotas || { soci1: 1000, soci2: 2000, soci3: 5000, soci4: 6000, drinks_included: 4, alcohol_included: 2 };
  const [quotaForm, setQuotaForm] = useState<any>(null);
  const qf = quotaForm || quotas;
  const euros = (cents: number) => (cents / 100).toString();
  const toCents = (v: string) => Math.max(0, Math.round(parseFloat(v.replace(',', '.')) * 100) || 0);

  return (
    <section><h2>{t('Administración', 'Administració')}</h2>
      <AdminRecords state={state} run={run} lang={lang} />
      {can(me.role, 'manage_users') && <AdminImport state={state} run={run} lang={lang} />}

      {can(me.role, 'manage_users') && <AdminMembers state={state} run={run} lang={lang} />}

      {can(me.role, 'manage_settings') && (
        <div className="card"><h3>{t('Pasarela de pago · Stripe', 'Passarel·la de pagament · Stripe')}</h3>
          <p>
            <span className={`badge ${state.paymentConfig?.stripe ? 'ok' : 'bad'}`}>{state.paymentConfig?.stripe ? t('Stripe conectado', 'Stripe connectat') : t('Stripe sin conectar', 'Stripe sense connectar')}</span>{' '}
            <span className={`badge ${state.paymentConfig?.stripeWebhook ? 'ok' : 'bad'}`}>{state.paymentConfig?.stripeWebhook ? t('Webhook conectado', 'Webhook connectat') : t('Webhook sin conectar', 'Webhook sense connectar')}</span>
          </p>
          {(!state.paymentConfig?.stripe || !state.paymentConfig?.stripeWebhook) && (
            <small>{t('Para activarlo: en Supabase (proyecto Colla-Tractores) → Edge Functions → Secrets añade STRIPE_SECRET_KEY de vuestra cuenta Stripe y STRIPE_WEBHOOK_SECRET del webhook. Nunca pegues las claves en el chat ni en la app. Guía completa en docs/STRIPE.md del repo.',
              'Per activar-lo: a Supabase (projecte Colla-Tractores) → Edge Functions → Secrets afegeix STRIPE_SECRET_KEY del vostre compte Stripe i STRIPE_WEBHOOK_SECRET del webhook. Mai enganxis les claus al xat ni a l’app. Guia completa a docs/STRIPE.md del repo.')}</small>
          )}
          <small>{t('Cuotas y tienda se pagan con Stripe Checkout; el estado pagado solo lo confirma el webhook firmado.', 'Quotes i botiga es paguen amb Stripe Checkout; l’estat pagat només el confirma el webhook signat.')}</small>
        </div>
      )}

      {can(me.role, 'manage_settings') && (
        <div className="card"><h3>{t('Cuotas de socio (Soci 1–4)', 'Quotes de soci (Soci 1–4)')}</h3>
          {TIERS.map((tier) => (
            <label key={tier}>{t(...TIER_LABEL[tier])} (€)
              <input inputMode="decimal" value={euros(qf[tier] || 0)} onChange={(e) => setQuotaForm({ ...qf, [tier]: toCents(e.target.value) })} /></label>
          ))}
          <div className="row">
            <label>{t('Bebidas incluidas', 'Begudes incloses')}<input type="number" min="0" value={qf.drinks_included} onChange={(e) => setQuotaForm({ ...qf, drinks_included: Number(e.target.value) })} /></label>
            <label>{t('Alcohol incluido', 'Alcohol inclòs')}<input type="number" min="0" value={qf.alcohol_included} onChange={(e) => setQuotaForm({ ...qf, alcohol_included: Number(e.target.value) })} /></label>
          </div>
          <small>{t('Precios actuales: 10 / 20 / 50 / 60 €. Soci 2 y 4 incluyen pack; Soci 3 y 4, alcohol (+18).', 'Preus actuals: 10 / 20 / 50 / 60 €. Soci 2 i 4 inclouen pack; Soci 3 i 4, alcohol (+18).')}</small>
          <button className="big" onClick={() => run({ type: 'admin.settings', key: 'default_quotas', value: qf }, t('Cuotas guardadas.', 'Quotes desades.'))}>{t('Guardar cuotas', 'Desa les quotes')}</button>
        </div>
      )}

      <div className="card"><h3>{t('Fiestas', 'Festes')}</h3>
        {state.parties.map((p) => (
          <p key={p.id}><strong>{p.title}</strong> <span className="badge">{p.active ? t('activa', 'activa') : t('oculta', 'oculta')}</span><br />
            <small>{new Date(p.starts_at).toLocaleString()} · {p.drinks_included} {t('bebidas', 'begudes')} · {p.alcohol_included} alcohol{p.extra_price_cents > 0 ? ` · +${formatEuros(p.extra_price_cents)}` : ''}</small><br />
            <button className="btn" onClick={() => setPartyForm({ ...p, starts_at: p.starts_at.slice(0, 16) })}>{t('Editar', 'Edita')}</button></p>
        ))}
        <button className="big secondary" onClick={() => setPartyForm({
          title: '', description: '', starts_at: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16), place: 'Lliçà de Vall',
          extra_price_cents: 0,
          drinks_included: quotas.drinks_included, alcohol_included: quotas.alcohol_included, active: true,
        })}>{t('＋ Nueva fiesta', '＋ Nova festa')}</button>
        {partyForm && (
          <div>
            <label>{t('Título', 'Títol')}<input value={partyForm.title} onChange={(e) => setPartyForm({ ...partyForm, title: e.target.value })} /></label>
            <label>{t('Fecha y hora', 'Data i hora')}<input type="datetime-local" value={partyForm.starts_at} onChange={(e) => setPartyForm({ ...partyForm, starts_at: e.target.value })} /></label>
            <label>{t('Lugar', 'Lloc')}<input value={partyForm.place} onChange={(e) => setPartyForm({ ...partyForm, place: e.target.value })} /></label>
            <label>{t('Zona de la colla', 'Zona de la colla')}<input value={partyForm.zone || ''} onChange={(e) => setPartyForm({ ...partyForm, zone: e.target.value })} /></label>
            <label>{t('Enlace al mapa', 'Enllaç al mapa')}<input value={partyForm.map_url || ''} onChange={(e) => setPartyForm({ ...partyForm, map_url: e.target.value })} placeholder="https://maps…" /></label>
            <label>{t('Descripción', 'Descripció')}<textarea value={partyForm.description} onChange={(e) => setPartyForm({ ...partyForm, description: e.target.value })} /></label>
            <label>{t('Suplemento (€, 0 = incluido en cuota)', 'Suplement (€, 0 = inclòs en la quota)')}<input inputMode="decimal" value={euros(partyForm.extra_price_cents || 0)}
              onChange={(e) => setPartyForm({ ...partyForm, extra_price_cents: toCents(e.target.value) })} /></label>
            <div className="row">
              <label>{t('Bebidas incl.', 'Begudes incl.')}<input type="number" min="0" value={partyForm.drinks_included} onChange={(e) => setPartyForm({ ...partyForm, drinks_included: Number(e.target.value) })} /></label>
              <label>{t('Alcohol incl.', 'Alcohol incl.')}<input type="number" min="0" value={partyForm.alcohol_included} onChange={(e) => setPartyForm({ ...partyForm, alcohol_included: Number(e.target.value) })} /></label>
            </div>
            <label className="row" style={{ alignItems: 'center' }}><input type="checkbox" style={{ width: 28, minHeight: 28 }} checked={partyForm.active}
              onChange={(e) => setPartyForm({ ...partyForm, active: e.target.checked })} /> {t('Visible para asociados', 'Visible per a associats')}</label>
            <button className="big" onClick={async () => {
              await run({ type: 'admin.party', party: { ...partyForm, starts_at: new Date(partyForm.starts_at).toISOString() } }, t('Fiesta guardada.', 'Festa desada.'));
              setPartyForm(null);
            }}>{t('Guardar fiesta', 'Desa la festa')}</button>
          </div>
        )}
        <h4>{t('Inscripciones', 'Inscripcions')}</h4>
        {(state.registrations || []).length === 0 && <p className="muted">—</p>}
        {(state.registrations || []).map((r) => (
          <p key={r.id}>{userName(r.user_id)} · {partyTitle(r.party_id)} · {t(...TIER_LABEL[r.tier])} · {formatEuros(r.price_cents)} · {r.payment_status}
            {r.payment_status === 'pending' && <> <button className="btn" onClick={() => run({ type: 'admin.registration_payment', registrationId: r.id, paymentStatus: 'paid' })}>{t('Marcar pagada', 'Marca pagada')}</button></>}</p>
        ))}
      </div>

      <div className="card"><h3>{t('Productos (Merchan)', 'Productes (Merchan)')}</h3>
        {state.products.map((p) => (
          <p key={p.id}><strong>{p.name}</strong> {p.is_example && <span className="badge example">{t('ejemplo', 'exemple')}</span>}<br />
            <small>{formatEuros(p.price_cents)} · {p.sizes.join(', ') || t('sin tallas', 'sense talles')} · {p.stock === null || p.stock === undefined ? t('sin control de stock', 'sense control d’estoc') : `${t('stock', 'estoc')} ${p.stock}`} · {p.active ? t('visible', 'visible') : t('oculto', 'ocult')}</small><br />
            <button className="btn" onClick={() => setProductForm({ ...p, sizes: p.sizes.join(',') })}>{t('Editar', 'Edita')}</button></p>
        ))}
        <button className="big secondary" onClick={() => setProductForm({ name: '', description: '', price_cents: 0, sizes: 'S,M,L,XL', image_url: '', active: true, is_example: false, sort: 99, stock: '' })}>{t('＋ Nuevo producto', '＋ Nou producte')}</button>
        {productForm && (
          <div>
            <label>{t('Nombre', 'Nom')}<input value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} /></label>
            <label>{t('Descripción', 'Descripció')}<textarea value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} /></label>
            <label>{t('Precio (€)', 'Preu (€)')}<input inputMode="decimal" value={euros(productForm.price_cents)} onChange={(e) => setProductForm({ ...productForm, price_cents: toCents(e.target.value) })} /></label>
            <label>{t('Tallas separadas por comas (vacío = sin tallas)', 'Talles separades per comes (buit = sense talles)')}<input value={productForm.sizes} onChange={(e) => setProductForm({ ...productForm, sizes: e.target.value })} /></label>
            <label>{t('URL de imagen', 'URL d’imatge')}<input value={productForm.image_url} onChange={(e) => setProductForm({ ...productForm, image_url: e.target.value })} /></label>
            <label>{t('Stock (vacío = sin control)', 'Estoc (buit = sense control)')}<input type="number" min="0" value={productForm.stock ?? ''} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value === '' ? '' : Number(e.target.value) })} /></label>
            <label className="row"><input type="checkbox" style={{ width: 28, minHeight: 28 }} checked={productForm.active} onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })} /> {t('Visible en tienda', 'Visible a la botiga')}</label>
            <label className="row"><input type="checkbox" style={{ width: 28, minHeight: 28 }} checked={productForm.is_example} onChange={(e) => setProductForm({ ...productForm, is_example: e.target.checked })} /> {t('Marcado como ejemplo/pendiente', 'Marcat com a exemple/pendent')}</label>
            <button className="big" onClick={async () => {
              await run({ type: 'admin.product', product: { ...productForm, sizes: String(productForm.sizes).split(',').map((s: string) => s.trim()).filter(Boolean) } }, t('Producto guardado.', 'Producte desat.'));
              setProductForm(null);
            }}>{t('Guardar producto', 'Desa el producte')}</button>
          </div>
        )}
      </div>

      <div className="card"><h3>{t('Pedidos', 'Comandes')}</h3>
        {(state.orders || []).length === 0 && <p className="muted">—</p>}
        {(state.orders || []).map((o) => (
          <div key={o.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
            <strong>{userName(o.user_id)}</strong> · {formatEuros(o.total_cents)} · {o.payment_provider} · {o.pickup==='contactar'?t('contactar','contactar'):t('recogida en fiesta','recollida a la festa')}<br />
            <small>{o.items.map((i) => `${i.qty}× ${i.name}${i.size ? ` (${i.size})` : ''}`).join(', ')}</small>
            <select value={o.status} onChange={(e) => run({ type: 'admin.order_status', orderId: o.id, status: e.target.value })}>
              {Object.keys(ORDER_LABEL).map((s) => <option key={s} value={s}>{t(...ORDER_LABEL[s])}</option>)}
            </select>
          </div>
        ))}
      </div>

      <div className="card"><h3>{t('Galería', 'Galeria')}</h3>
        {state.gallery.map((g) => (
          <p key={g.id}>{g.title || g.image_url} <button className="btn" onClick={() => run({ type: 'admin.gallery', item: { id: g.id, remove: true } })}>{t('Quitar', 'Treu')}</button></p>
        ))}
        <label>{t('Título', 'Títol')}<input value={galleryForm.title} onChange={(e) => setGalleryForm({ ...galleryForm, title: e.target.value })} /></label>
        <label>{t('URL de la foto', 'URL de la foto')}<input value={galleryForm.image_url} onChange={(e) => setGalleryForm({ ...galleryForm, image_url: e.target.value })} /></label>
        <button className="big secondary" disabled={!galleryForm.image_url} onClick={async () => {
          await run({ type: 'admin.gallery', item: galleryForm }, t('Foto añadida.', 'Foto afegida.'));
          setGalleryForm({ title: '', image_url: '' });
        }}>{t('Añadir foto', 'Afegeix foto')}</button>
      </div>

      <div className="card"><h3>{t('Escaneos recientes', 'Escanejos recents')}</h3>
        {(state.scans || []).length === 0 && <p className="muted">—</p>}
        <table><tbody>
          {(state.scans || []).slice(0, 50).map((s) => (
            <tr key={s.id}><td>{new Date(s.created_at).toLocaleString()}</td><td>{partyTitle(s.party_id)}</td>
              <td>{userName(s.user_id)}</td><td>{s.kind}</td>
              <td><span className={`badge ${s.result === 'ok' ? 'ok' : 'bad'}`}>{s.result}</span></td></tr>
          ))}
        </tbody></table>
      </div>
    </section>
  );
}
