"use client";
import { useMemo, useState } from 'react';
import { TIERS, tierHasAlcohol, type Tier } from '@/lib/domain';
import type { AppState } from '@/lib/types';
import type { Lang } from './workspace';

const TIER_LABEL: Record<Tier, [string, string]> = {
  soci1: ['Soci 1 · básico', 'Soci 1 · bàsic'],
  soci2: ['Soci 2 · + pack', 'Soci 2 · + pack'],
  soci3: ['Soci 3 · + alcohol (+18)', 'Soci 3 · + alcohol (+18)'],
  soci4: ['Soci 4 · completa (+18)', 'Soci 4 · completa (+18)'],
};
const ROLE_LABEL: Record<string, [string, string]> = {
  superadmin: ['Superadministrador', 'Superadministrador'], admin: ['Administrador', 'Administrador'],
  editor: ['Editor', 'Editor'], user: ['Asociado', 'Associat'],
};

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const htmlEsc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function AdminMembers({ state, run, lang }: { state: AppState; run: any; lang: Lang }) {
  const t = (es: string, ca: string) => (lang === 'ca' ? ca : es);
  const me = state.me;
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [paid, setPaid] = useState('all');
  const [tier, setTier] = useState('all');
  const [shirt, setShirt] = useState('all');
  const [shared, setShared] = useState('');

  const users = state.users || [];
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return users.filter((u: any) => {
      if (status !== 'all' && u.status !== status) return false;
      if (paid !== 'all' && u.quota_status !== paid) return false;
      if (tier !== 'all' && u.quota_tier !== tier) return false;
      if (shirt !== 'all' && (u.shirt_size || '') !== shirt) return false;
      if (!needle) return true;
      const hay = [u.name, u.email, u.phone, u.dni, u.member_no].join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return hay.includes(needle);
    });
  }, [users, q, status, paid, tier, shirt]);

  const counts = {
    total: users.length,
    active: users.filter((u: any) => u.status === 'active').length,
    pending: users.filter((u: any) => u.status !== 'active' && u.status !== 'blocked').length,
    paid: users.filter((u: any) => u.quota_status === 'paid').length,
    unpaid: users.filter((u: any) => u.quota_status !== 'paid').length,
  };
  const byTier = TIERS.map((x) => [x, users.filter((u: any) => u.quota_tier === x).length] as const);
  const byShirt = ['S', 'M', 'L', 'XL'].map((x) => [x, users.filter((u: any) => u.shirt_size === x).length] as const);

  const headers = [t('N.º asociado', 'Núm. associat'), t('Nombre', 'Nom'), 'Email', t('Teléfono', 'Telèfon'), 'DNI',
    t('Nacimiento', 'Naixement'), '+18', t('Cuota', 'Quota'), t('Pago', 'Pagament'), t('Talla', 'Talla'),
    t('Estado', 'Estat'), t('Rol', 'Rol'), t('Alta', 'Alta')];
  const rows = filtered.map((u: any) => [u.member_no, u.name || '', u.email, u.phone || '', u.dni || '', u.birth_date || '',
    u.adult_confirmed ? t('Sí', 'Sí') : t('No', 'No'), t(...TIER_LABEL[u.quota_tier as Tier]),
    u.quota_status === 'paid' ? t('Pagada', 'Pagada') : t('Pendiente', 'Pendent'), u.shirt_size || '',
    u.status, t(...(ROLE_LABEL[u.role] || [u.role, u.role])), u.created_at ? String(u.created_at).slice(0, 10) : '']);
  const stamp = new Date().toISOString().slice(0, 10);

  const exportCsv = () => download(`socios-colla-${stamp}.csv`,
    '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  const exportExcel = () => download(`socios-colla-${stamp}.xls`,
    `<html><head><meta charset="utf-8"></head><body><table border="1"><tr>${headers.map((h) => `<th>${htmlEsc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${htmlEsc(c)}</td>`).join('')}</tr>`).join('')}</table></body></html>`,
    'application/vnd.ms-excel;charset=utf-8');

  const shareLink = async () => {
    const url = `${window.location.origin}/?apuntarse=1`;
    const text = t('Apúntate a La Colla del Tractor:', 'Apunta’t a La Colla del Tractor:');
    try {
      if (navigator.share) await navigator.share({ title: 'La Colla del Tractor', text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); setShared(t('Enlace copiado: ', 'Enllaç copiat: ') + url); }
    } catch { setShared(url); }
  };

  return (
    <div className="card">
      <h3>{t('Base de datos de socios (este año, sin Google Forms)', 'Base de dades de socis (aquest any, sense Google Forms)')}</h3>
      <p className="muted">{t('Quien se apunte con el enlace queda guardado aquí: administración aprueba el alta y marca la cuota pagada. El socio tiene su carnet QR en la app.',
        'Qui s’apunti amb l’enllaç queda desat aquí: administració aprova l’alta i marca la quota pagada. El soci té el carnet QR a l’app.')}</p>
      <button className="big green" onClick={shareLink}>{t('Compartir enlace de inscripción', 'Comparteix l’enllaç d’inscripció')}</button>
      {shared && <p className="notice">{shared}</p>}
      <p><strong>{counts.total}</strong> {t('socios', 'socis')} · <strong>{counts.active}</strong> {t('activos', 'actius')} ·{' '}
        <strong>{counts.pending}</strong> {t('pendientes de aprobar', 'pendents d’aprovar')} ·{' '}
        <strong>{counts.paid}</strong> {t('cuota pagada', 'quota pagada')} · <strong>{counts.unpaid}</strong> {t('pendiente de pago', 'pendent de pagament')}</p>
      <p className="muted">{byTier.map(([x, n]) => `${t(...TIER_LABEL[x])}: ${n}`).join(' · ')}<br />
        {t('Tallas', 'Talles')}: {byShirt.map(([x, n]) => `${x}: ${n}`).join(' · ')}</p>

      <label>{t('Buscar por nombre, email, teléfono, DNI o n.º', 'Cerca per nom, email, telèfon, DNI o núm.')}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Buscar socio…', 'Cerca soci…')} /></label>
      <div className="row">
        <label>{t('Estado', 'Estat')}<select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">{t('Todos', 'Tots')}</option><option value="active">{t('Activos', 'Actius')}</option>
          <option value="pending">{t('Pendientes', 'Pendents')}</option><option value="blocked">{t('Bloqueados', 'Bloquejats')}</option></select></label>
        <label>{t('Pago', 'Pagament')}<select value={paid} onChange={(e) => setPaid(e.target.value)}>
          <option value="all">{t('Todos', 'Tots')}</option><option value="paid">{t('Pagada', 'Pagada')}</option>
          <option value="pending">{t('Pendiente', 'Pendent')}</option></select></label>
        <label>{t('Cuota', 'Quota')}<select value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="all">{t('Todas', 'Totes')}</option>
          {TIERS.map((x) => <option key={x} value={x}>{t(...TIER_LABEL[x])}</option>)}</select></label>
        <label>{t('Talla', 'Talla')}<select value={shirt} onChange={(e) => setShirt(e.target.value)}>
          <option value="all">{t('Todas', 'Totes')}</option>
          {['S', 'M', 'L', 'XL'].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
      </div>
      <p className="muted">{filtered.length} {t('socios en la lista (la exportación respeta los filtros)', 'socis a la llista (l’exportació respecta els filtres)')}</p>
      <div className="row">
        <button className="btn primary" onClick={exportExcel}>{t('Exportar Excel', 'Exporta Excel')}</button>
        <button className="btn" onClick={exportCsv}>{t('Exportar CSV', 'Exporta CSV')}</button>
      </div>

      <table><tbody>
        {filtered.map((u: any) => (
          <tr key={u.id}><td><strong>{u.name || u.email}</strong><br />
            <small>{u.email}{u.phone ? ` · ${u.phone}` : ''} · {t('n.º', 'núm.')} {u.member_no} · {u.status}<br />
              {t(...TIER_LABEL[u.quota_tier as Tier])} · {u.quota_status === 'paid' ? t('cuota pagada', 'quota pagada') : t('cuota pendiente', 'quota pendent')}
              {u.shirt_size ? ` · ${t('talla', 'talla')} ${u.shirt_size}` : ''}
              {tierHasAlcohol(u.quota_tier) ? ` · +18 ${u.adult_confirmed ? '✓' : '✗'}` : ''}
              {u.dni && <><br />DNI: {u.dni}</>}{u.birth_date && <> · {u.birth_date}</>}</small></td>
            <td>
              <select value={u.role} disabled={u.id === me.id} onChange={(e) => run({ type: 'admin.user', userId: u.id, role: e.target.value })}>
                {['superadmin', 'admin', 'editor', 'user'].map((r) => <option key={r} value={r}>{t(...ROLE_LABEL[r])}</option>)}
              </select>
              <div className="row">
                {u.quota_status !== 'paid'
                  ? <button className="btn primary" onClick={() => run({ type: 'admin.user', userId: u.id, quota_status: 'paid' })}>{t('Cuota pagada', 'Quota pagada')}</button>
                  : <button className="btn" onClick={() => run({ type: 'admin.user', userId: u.id, quota_status: 'pending' })}>{t('Marcar pendiente', 'Marca pendent')}</button>}
                {u.status !== 'active' && <button className="btn primary" onClick={() => run({ type: 'admin.user', userId: u.id, status: 'active' })}>{t('Aprobar', 'Aprova')}</button>}
                {u.status === 'active' && u.id !== me.id && <button className="btn" onClick={() => run({ type: 'admin.user', userId: u.id, status: 'blocked' })}>{t('Bloquear', 'Bloqueja')}</button>}
              </div>
            </td></tr>
        ))}
      </tbody></table>
      {filtered.length === 0 && <p className="muted">{t('Ningún socio con esos filtros.', 'Cap soci amb aquests filtres.')}</p>}
    </div>
  );
}
