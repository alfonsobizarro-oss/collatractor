// Modo demo local: sin proyecto Supabase configurado, la app funciona con
// datos de ejemplo en el navegador (localStorage) aplicando las MISMAS
// reglas de dominio que la Edge Function. Sirve para probar la v1; en
// producción manda siempre el servidor. El selector de rol de la demo NO
// existe en modo Supabase.
import { can, canAssignRole, canChooseTier, decidePack, decideScan, priceCart, signQrToken, verifyQrToken, type Role, type Tier, type ScanKind } from './domain';
import type { AppState, Profile } from './types';

const KEY = 'colla-demo-v2';
const DEMO_QR_SECRET = 'demo-local-only-not-a-real-secret';
const uid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();
const inDays = (d: number) => new Date(Date.now() + d * 86400000).toISOString();

function seed() {
  const users: Profile[] = [
    { id: 'demo-super', email: 'alfonso@demo.local', name: 'Alfonso (demo)', phone: '', member_no: 1, role: 'superadmin', status: 'active', qr_version: 1, created_at: now(), dni: '00000000T', birth_date: '1980-01-01', shirt_size: 'L', adult_confirmed: true, quota_tier: 'soci4', quota_status: 'paid', quota_year: 2026 },
    { id: 'demo-editor', email: 'editora@demo.local', name: 'Editora Puerta (demo)', phone: '', member_no: 2, role: 'editor', status: 'active', qr_version: 1, created_at: now(), birth_date: '1990-05-05', shirt_size: 'M', adult_confirmed: true, quota_tier: 'soci2', quota_status: 'paid', quota_year: 2026 },
    { id: 'demo-user', email: 'soci@demo.local', name: 'Soci de Prova (demo)', phone: '', member_no: 3, role: 'user', status: 'active', qr_version: 1, created_at: now(), birth_date: '2000-03-03', shirt_size: 'M', adult_confirmed: true, quota_tier: 'soci2', quota_status: 'paid', quota_year: 2026 },
    { id: 'demo-pending', email: 'nova@demo.local', name: 'Nova Alta (demo)', phone: '', member_no: 4, role: 'user', status: 'pending', qr_version: 1, created_at: now(), birth_date: '2012-01-01', shirt_size: 'S', adult_confirmed: false, quota_tier: 'soci1', quota_status: 'pending', quota_year: 2026 },
  ];
  return {
    meId: 'demo-super', users,
    settings: {
      app: { name: 'La Colla del Tractor', town: 'Lliçà de Vall', since: 2009 },
      default_quotas: { soci1: 1000, soci2: 2000, soci3: 5000, soci4: 6000, drinks_included: 4, alcohol_included: 2 },
      contact: { email: '', phone: '', address: 'Lliçà de Vall', notes: '' },
    },
    parties: [{
      id: 'party-demo', title: 'Festa de la Colla (exemple)', description: 'Fiesta de ejemplo para probar cuotas y escaneo QR. Edítala o bórrala en administración.',
      starts_at: inDays(14), place: 'Lliçà de Vall', extra_price_cents: 0,
      drinks_included: 4, alcohol_included: 2, active: true,
    }],
    products: [
      // stock: null = sin control de stock
      { id: 'p1', name: 'Camiseta 2026 tractopiedra', description: 'Camiseta técnica logo 2026 (la del pack Soci 2/4).', price_cents: 1100, sizes: ['S','M','L','XL'], image_url: '', active: true, is_example: false, sort: 1, stock: null },
      { id: 'p2', name: 'Camiseta algodón colla', description: '', price_cents: 1100, sizes: ['S','M','L','XL'], image_url: '', active: true, is_example: false, sort: 2, stock: null },
      { id: 'p3', name: 'Camiseta Junior old school', description: '', price_cents: 800, sizes: ['S','M','L'], image_url: '', active: true, is_example: false, sort: 3, stock: null },
      { id: 'p4', name: 'Camiseta old school técnica', description: '', price_cents: 1000, sizes: ['S','M','L','XL'], image_url: '', active: true, is_example: false, sort: 4, stock: null },
      { id: 'p5', name: 'Sudadera old school naranja', description: '', price_cents: 2500, sizes: ['S','M','L','XL'], image_url: '', active: true, is_example: false, sort: 5, stock: null },
      { id: 'p6', name: 'Pañuelo', description: '', price_cents: 600, sizes: [], image_url: '', active: true, is_example: false, sort: 6, stock: null },
      { id: 'p7', name: 'Cuelgavaso', description: 'Incluido en el pack Soci 2/4.', price_cents: 150, sizes: [], image_url: '', active: true, is_example: false, sort: 7, stock: null },
      { id: 'p8', name: 'Vaso', description: 'Incluido en el pack Soci 2/4.', price_cents: 150, sizes: [], image_url: '', active: true, is_example: false, sort: 8, stock: null },
    ] as { id: string; name: string; description: string; price_cents: number; sizes: string[]; image_url: string; active: boolean; is_example: boolean; sort: number; stock: number | null }[],
    gallery: [] as { id: string; title: string; image_url: string; sort: number; active: boolean }[],
    registrations: [] as any[], orders: [] as any[], scans: [] as any[],
  };
}

type Store = ReturnType<typeof seed>;
function load(): Store {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch {}
  const s = seed(); save(s); return s;
}
function save(s: Store) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
export function demoReset() { localStorage.removeItem(KEY); }
export function demoSetUser(id: string) { const s = load(); s.meId = id; save(s); }
export function demoUsers(): Profile[] { return load().users; }

function stateOf(s: Store): AppState {
  const me = s.users.find((u) => u.id === s.meId) || s.users[0];
  const staff = can(me.role, 'view_scans');
  const { dni: _dni, ...meSafe } = me as any;
  return {
    me: meSafe, settings: s.settings,
    parties: s.parties.filter((p) => staff || p.active),
    products: s.products.filter((p) => staff || p.active),
    gallery: s.gallery.filter((g) => g.active),
    myRegistrations: s.registrations.filter((r) => r.user_id === me.id),
    myOrders: s.orders.filter((o) => o.user_id === me.id),
    ...(staff ? { users: can(me.role, 'manage_users') ? s.users : s.users.map((u) => ({ ...u, email: '', phone: '', dni: '', birth_date: null })), registrations: s.registrations, orders: s.orders, scans: s.scans } : {}),
  } as AppState;
}

// Misma forma de respuesta que la Edge Function: { state } / { qr } / { scan }.
export async function demoApi(body: Record<string, any>): Promise<any> {
  const s = load();
  const me = s.users.find((u) => u.id === s.meId) || s.users[0];
  const need = (p: Parameters<typeof can>[1]) => { if (!can(me.role, p)) throw new Error('No tienes permiso para esta acción.'); };
  switch (body.type) {
    case 'state': break;
    case 'profile.update': {
      const tier = (body.quota_tier || me.quota_tier) as Tier;
      const birth = body.birth_date !== undefined ? body.birth_date : me.birth_date;
      const adult = body.adult_confirmed !== undefined ? body.adult_confirmed === true : !!me.adult_confirmed;
      if (!canChooseTier(tier, birth, adult)) throw new Error('La cuota con alcohol requiere ser mayor de 18 años y confirmarlo.');
      if (body.name !== undefined) me.name = String(body.name).slice(0, 120);
      if (body.phone !== undefined) me.phone = String(body.phone).slice(0, 30);
      if (body.dni !== undefined) me.dni = String(body.dni).slice(0, 20).toUpperCase();
      if (body.birth_date !== undefined) me.birth_date = birth;
      if (body.shirt_size !== undefined) me.shirt_size = body.shirt_size;
      me.adult_confirmed = adult;
      if (tier !== me.quota_tier) { me.quota_tier = tier; me.quota_status = 'pending'; }
      break;
    }
    case 'qr.token': return { qr: await signQrToken(DEMO_QR_SECRET, { uid: me.id, v: me.qr_version, iat: Math.floor(Date.now() / 1000) }) };
    case 'qr.rotate': me.qr_version += 1; break;
    case 'party.register': {
      const party = s.parties.find((p) => p.id === body.partyId && p.active);
      if (!party) throw new Error('Fiesta no encontrada.');
      const existing = s.registrations.find((r) => r.party_id === party.id && r.user_id === me.id);
      const row = { id: existing?.id || uid(), party_id: party.id, user_id: me.id, tier: me.quota_tier, price_cents: party.extra_price_cents, payment_status: party.extra_price_cents === 0 ? 'free' : 'pending' };
      if (existing) Object.assign(existing, row); else s.registrations.push(row);
      break;
    }
    case 'order.create': {
      const catalog = new Map(s.products.map((p) => [p.id, { name: p.name, priceCents: p.price_cents, active: p.active, sizes: p.sizes, stock: p.stock }]));
      const priced = priceCart(body.lines, catalog);
      const order = {
        id: uid(), user_id: me.id, status: 'pending_payment', total_cents: priced.totalCents,
        payment_provider: body.paymentProvider || 'manual', payment_ref: '', note: String(body.note || ''),
        created_at: now(), items: priced.lines.map((l) => ({ id: uid(), name: l.name, size: l.size || '', qty: l.qty, unit_cents: l.unitCents })),
      };
      for (const line of priced.lines) { const prod = s.products.find((p) => p.id === line.productId); if (prod && prod.stock !== null) prod.stock = Math.max(0, prod.stock - line.qty); }
      s.orders.unshift(order); save(s);
      return { orderId: order.id, state: stateOf(s) };
    }
    case 'scan': {
      need('scan');
      const party = s.parties.find((p) => p.id === body.partyId);
      if (!party) throw new Error('Elige una fiesta.');
      const kind = body.kind as ScanKind;
      const payload = await verifyQrToken(DEMO_QR_SECRET, String(body.qr || ''));
      const record = (userId: string | null, result: string) =>
        s.scans.unshift({ id: uid(), party_id: party.id, user_id: userId, scanned_by: me.id, kind, result, created_at: now() });
      if (!payload) { record(null, 'invalid_qr'); save(s); return { scan: { ok: false, reason: 'invalid_qr' } }; }
      const guest = s.users.find((u) => u.id === payload.uid);
      if (!guest || guest.qr_version !== payload.v) { record(guest?.id ?? null, 'invalid_qr'); save(s); return { scan: { ok: false, reason: 'invalid_qr' } }; }
      if (guest.status !== 'active') { record(guest.id, 'inactive_user'); save(s); return { scan: { ok: false, reason: 'inactive_user', guest: { name: guest.name, member_no: guest.member_no } } }; }
      const reg = s.registrations.find((r) => r.party_id === party.id && r.user_id === guest.id);
      const ok = s.scans.filter((x) => x.party_id === party.id && x.user_id === guest.id && x.result === 'ok');
      if (kind === 'pack') {
        const delivered = s.scans.filter((x) => x.user_id === guest.id && x.kind === 'pack' && x.result === 'ok').length;
        const decision = guest.quota_status === 'paid' ? decidePack(guest.quota_tier, delivered) : { ok: false, reason: 'no_pack_in_tier' } as const;
        record(guest.id, decision.ok ? 'ok' : decision.reason); save(s);
        return { scan: { ...decision, guest: { name: guest.name, member_no: guest.member_no, tier: guest.quota_tier, shirt_size: guest.shirt_size } } };
      }
      const decision = decideScan(kind, reg?.tier ?? null, {
        entries: ok.filter((x) => x.kind === 'entry').length,
        drinksUsed: ok.filter((x) => x.kind === 'drink').length,
        alcoholUsed: ok.filter((x) => x.kind === 'alcohol').length,
      }, party.drinks_included, party.alcohol_included);
      record(guest.id, decision.ok ? 'ok' : decision.reason); save(s);
      return { scan: { ...decision, guest: { name: guest.name, member_no: guest.member_no, tier: reg?.tier ?? guest.quota_tier, shirt_size: guest.shirt_size } } };
    }
    case 'admin.user': {
      need('manage_users');
      const target = s.users.find((u) => u.id === body.userId);
      if (!target) throw new Error('Usuario no encontrado.');
      if (body.status) { if (target.id === me.id) throw new Error('No puedes cambiar tu propio estado.'); target.status = body.status; }
      if (body.quota_status) target.quota_status = body.quota_status;
      if (body.quota_tier) target.quota_tier = body.quota_tier;
      if (body.role) {
        const supers = s.users.filter((u) => u.role === 'superadmin').length;
        if (!canAssignRole(me.role, me.id, target.id, body.role as Role, supers, target.role)) throw new Error('No puedes asignar ese rol.');
        target.role = body.role;
      }
      break;
    }
    case 'admin.settings': need('manage_settings'); (s.settings as Record<string, any>)[body.key] = body.value; break;
    case 'admin.party': {
      need('manage_parties');
      const p = body.party;
      if (p.id) { const i = s.parties.findIndex((x) => x.id === p.id); if (i >= 0) s.parties[i] = { ...s.parties[i], ...p }; }
      else s.parties.push({ ...p, id: uid() });
      break;
    }
    case 'admin.product': {
      need('manage_products');
      const p = body.product;
      if (p.id) { const i = s.products.findIndex((x) => x.id === p.id); if (i >= 0) s.products[i] = { ...s.products[i], ...p }; }
      else s.products.push({ ...p, id: uid() });
      break;
    }
    case 'admin.order_status': {
      need('manage_orders');
      const order = s.orders.find((o) => o.id === body.orderId); if (order) order.status = body.status;
      break;
    }
    case 'admin.registration_payment': {
      need('manage_orders');
      const reg = s.registrations.find((r) => r.id === body.registrationId); if (reg) reg.payment_status = body.paymentStatus;
      break;
    }
    case 'admin.gallery': {
      need('manage_products');
      const g = body.item;
      if (g.id && g.remove) s.gallery = s.gallery.filter((x) => x.id !== g.id);
      else s.gallery.push({ id: uid(), title: g.title || '', image_url: g.image_url, sort: g.sort || 0, active: true });
      break;
    }
    default: throw new Error('Acción no reconocida.');
  }
  save(s);
  return { state: stateOf(s) };
}
