// Edge Function `colla-api` — único acceso a datos de La Colla del Tractor.
// Patrón Staff Taximés: Supabase Auth verifica la sesión, esta función usa
// service_role y valida rol/estado en servidor en CADA acción. Las tablas
// ct_* tienen RLS sin permisos para anon/authenticated (ver migración).
//
// Variables (secrets de la función, nunca en el repo):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (automáticas en Supabase)
//   COLLA_QR_SECRET            secreto HMAC para firmar los QR del carnet
//   COLLA_SUPERADMIN_EMAIL     email que puede reclamar el primer superadmin
//   COLLA_SETUP_CODE_SHA256    alternativa: SHA-256 de un código de un solo uso
import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import {
  can, canAssignRole, canClaimSuperadmin, canChooseTier, decidePack, decideScan, priceCart, signQrToken,
  verifyQrToken, validQuotaPrices, TIERS,
  type Role, type Tier, type ScanKind,
} from '../_shared/domain.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const QR_SECRET = Deno.env.get('COLLA_QR_SECRET') || '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (value: Record<string, unknown>, status = 200) =>
  Response.json(value, { status, headers: { ...CORS, 'Cache-Control': 'private, no-store' } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const int = (v: unknown, min: number, max: number) => {
  const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

type Profile = { id: string; email: string; name: string; phone: string; dni: string; birth_date: string | null; shirt_size: string; adult_confirmed: boolean; quota_tier: Tier; quota_status: string; quota_year: number | null; member_no: number; role: Role; status: string; qr_version: number; created_at: string };

async function audit(actorId: string, action: string, detail: Record<string, unknown>) {
  await db.from('ct_audit').insert({ actor_id: actorId, action, detail });
}

async function loadState(me: Profile) {
  const staff = can(me.role, 'view_scans');
  const [settings, parties, products, gallery, myRegs, myOrders] = await Promise.all([
    db.from('ct_settings').select('*'),
    db.from('ct_parties').select('*').order('starts_at', { ascending: true }),
    db.from('ct_products').select('*').order('sort'),
    db.from('ct_gallery').select('*').eq('active', true).order('sort'),
    db.from('ct_party_registrations').select('*').eq('user_id', me.id),
    db.from('ct_orders').select('*, items:ct_order_items(*)').eq('user_id', me.id).order('created_at', { ascending: false }),
  ]);
  const { dni: _dni, ...meSafe } = me; // DNI: solo admin/superadmin en el listado
  const state: Record<string, unknown> = {
    me: meSafe, settings: Object.fromEntries((settings.data || []).map((s) => [s.key, s.value])),
    parties: (parties.data || []).filter((p) => staff || p.active),
    products: (products.data || []).filter((p) => staff || p.active),
    gallery: gallery.data || [], myRegistrations: myRegs.data || [], myOrders: myOrders.data || [],
  };
  const extraTables: Record<string, any> = {
    program: db.from('ct_program_items').select('*').order('starts_at'),
    collas: db.from('ct_collas').select('*').order('sort'),
    events: db.from('ct_events').select('*').order('starts_at'),
    results: db.from('ct_results').select('*'),
    bets: db.from('ct_bets').select('event_id,colla_id,user_id'),
    shifts: db.from('ct_shifts').select('*').order('starts_at'),
    shiftSignups: db.from('ct_shift_signups').select('shift_id,user_id'),
    photos: db.from('ct_photos').select('*').order('created_at',{ascending:false}).limit(300),
    announcements: db.from('ct_announcements').select('*').order('created_at',{ascending:false}).limit(50),
    trophies: db.from('ct_trophies').select('*').order('year',{ascending:false}),
  };
  for (const [key, query] of Object.entries(extraTables)) {
    const { data } = await query; // si la migración aún no llegó, lista vacía
    let rows = data || [];
    if (!staff && ['program','events','shifts','announcements'].includes(key)) rows = rows.filter((r:any)=>r.active!==false);
    if (!staff && key==='photos') rows = rows.filter((r:any)=>r.status==='approved' || r.user_id===me.id);
    state[key]=rows;
  }
  state.myBets=(state.bets as any[]).filter((b:any)=>b.user_id===me.id);
  if (staff) {
    const [users, regs, orders, scans] = await Promise.all([
      db.from('ct_profiles').select('*').order('created_at'),
      db.from('ct_party_registrations').select('*'),
      db.from('ct_orders').select('*, items:ct_order_items(*)').order('created_at', { ascending: false }).limit(200),
      db.from('ct_scans').select('*').order('created_at', { ascending: false }).limit(200),
    ]);
    // Los editores ven usuarios para la puerta, pero emails/teléfonos solo admin+.
    state.users = (users.data || []).map((u: Profile) =>
      can(me.role, 'manage_users') ? u : { ...u, email: '', phone: '', dni: '', birth_date: null });
    state.registrations = regs.data || [];
    if (can(me.role,'manage_users')) {
      const [im,io]=await Promise.all([db.from('ct_imported_members').select('*').order('created_at',{ascending:false}).limit(500),db.from('ct_imported_orders').select('*').order('created_at',{ascending:false}).limit(500)]);
      state.importedMembers=im.data||[]; state.importedOrders=io.data||[];
    }
    state.orders = orders.data || [];
    state.scans = scans.data || [];
  }
  return state;
}

Deno.serve(async (req: Request) => {
  try {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return fail('Inicia sesión para acceder.', 401);
    const { data: identity, error: authError } = await db.auth.getUser(token);
    if (authError || !identity.user) return fail('Tu sesión ha caducado. Vuelve a entrar.', 401);
    const account = identity.user;
    if (!account.email_confirmed_at) return fail('Confirma primero tu correo electrónico.', 403);

    // Perfil: se crea en estado pending al primer acceso (alta = registro con
    // sus datos; administración aprueba). El email viene de Auth verificado.
    let { data: me } = await db.from('ct_profiles').select('*').eq('id', account.id).maybeSingle();
    if (!me) {
      const meta = account.user_metadata || {};
      const { data, error } = await db.from('ct_profiles').insert({
        id: account.id, email: account.email, name: str(meta.name, 120), phone: str(meta.phone, 30),
        birth_date: meta.birth_date || null, shirt_size: ['S','M','L','XL'].includes(meta.shirt_size) ? meta.shirt_size : '',
        adult_confirmed: meta.adult_confirmed === true,
        quota_tier: TIERS.includes(meta.quota_tier) && canChooseTier(meta.quota_tier, meta.birth_date, meta.adult_confirmed === true) ? meta.quota_tier : 'soci1',
        quota_year: new Date().getFullYear(),
      }).select('*').single();
      if (error) throw error;
      me = data;
    }
    const profile = me as Profile;
    // Datos de registro (nombre completo, DNI, nacimiento, talla, cuota, +18).
    // La cuota con alcohol exige +18 verificado por fecha de nacimiento.
    const profileUpdate = async () => {
      const tier = (TIERS.includes(body.quota_tier) ? body.quota_tier : profile.quota_tier) as Tier;
      const birth = body.birth_date ? str(body.birth_date, 10) : profile.birth_date;
      const adult = body.adult_confirmed !== undefined ? body.adult_confirmed === true : profile.adult_confirmed;
      if (!canChooseTier(tier, birth, adult)) throw Object.assign(new Error('La cuota con alcohol requiere ser mayor de 18 años y confirmarlo.'), { status: 400 });
      const update: Record<string, unknown> = { quota_tier: tier, adult_confirmed: adult };
      if (body.name !== undefined) update.name = str(body.name, 120);
      if (body.phone !== undefined) update.phone = str(body.phone, 30);
      if (body.dni !== undefined) update.dni = str(body.dni, 20).toUpperCase();
      if (body.birth_date !== undefined) update.birth_date = birth || null;
      if (['S', 'M', 'L', 'XL', ''].includes(body.shirt_size)) update.shirt_size = body.shirt_size;
      if (tier !== profile.quota_tier) { update.quota_status = 'pending'; update.quota_year = new Date().getFullYear(); }
      await db.from('ct_profiles').update(update).eq('id', profile.id);
    };

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const action = str(body.type, 60);

    // Reclamar primer superadministrador (solo si aún no existe ninguno).
    if (action === 'claim_superadmin') {
      const { count } = await db.from('ct_profiles').select('id', { count: 'exact', head: true }).eq('role', 'superadmin');
      const allowed = await canClaimSuperadmin({
        existingSuperadmins: count || 0, email: profile.email,
        superadminEmail: Deno.env.get('COLLA_SUPERADMIN_EMAIL'),
        setupCode: str(body.code, 100), setupCodeSha256: Deno.env.get('COLLA_SETUP_CODE_SHA256'),
      });
      if (!allowed) return fail('No se puede reclamar la administración inicial.', 403);
      await db.from('ct_profiles').update({ role: 'superadmin', status: 'active' }).eq('id', profile.id);
      await audit(profile.id, 'claim_superadmin', {});
      const { data: updated } = await db.from('ct_profiles').select('*').eq('id', profile.id).single();
      return json({ state: await loadState(updated as Profile) });
    }

    if (profile.status === 'blocked') return fail('Tu acceso está desactivado. Contacta con administración.', 403);
    if (profile.status !== 'active') {
      // Pendiente de aprobación: solo puede ver su estado y completar datos.
      if (action === 'profile.update') await profileUpdate();
      const { data: fresh } = await db.from('ct_profiles').select('*').eq('id', profile.id).single();
      return json({ state: { me: fresh, pendingApproval: true } });
    }

    const need = (permission: Parameters<typeof can>[1]) => {
      if (!can(profile.role, permission)) throw Object.assign(new Error('No tienes permiso para esta acción.'), { status: 403 });
    };

    switch (action) {
      case 'state': break; // solo devolver estado

      case 'profile.update': await profileUpdate(); break;

      case 'qr.token': {
        if (!QR_SECRET) return fail('El carnet QR aún no está configurado (falta COLLA_QR_SECRET).', 503);
        const qr = await signQrToken(QR_SECRET, { uid: profile.id, v: profile.qr_version, iat: Math.floor(Date.now() / 1000) });
        return json({ qr });
      }
      case 'qr.rotate': // invalida QR anteriores (p. ej. móvil perdido)
        await db.from('ct_profiles').update({ qr_version: profile.qr_version + 1 }).eq('id', profile.id);
        await audit(profile.id, 'qr_rotate', {});
        break;

      case 'party.register': {
        const { data: party } = await db.from('ct_parties').select('*').eq('id', str(body.partyId, 60)).eq('active', true).maybeSingle();
        if (!party) return fail('Fiesta no encontrada.', 404);
        const { error } = await db.from('ct_party_registrations').upsert({
          party_id: party.id, user_id: profile.id, tier: profile.quota_tier,
          price_cents: party.extra_price_cents,
          payment_status: party.extra_price_cents === 0 ? 'free' : 'pending',
        }, { onConflict: 'party_id,user_id' });
        if (error) throw error;
        break;
      }

      case 'order.create': {
        const { data: products } = await db.from('ct_products').select('*');
        const catalog = new Map((products || []).map((p) => [p.id, { name: p.name, priceCents: p.price_cents, active: p.active, sizes: p.sizes || [], stock: p.stock }]));
        const priced = priceCart(body.lines, catalog); // lanza si algo no cuadra
        const provider = ['manual', 'stripe', 'bizum'].includes(body.paymentProvider) ? body.paymentProvider : 'manual';
        const { data: order, error } = await db.from('ct_orders').insert({
          user_id: profile.id, status: 'pending_payment', total_cents: priced.totalCents,
          payment_provider: provider, note: str(body.note, 300), pickup: ['fiesta','contactar'].includes(body.pickup)?body.pickup:'fiesta',
        }).select('*').single();
        if (error) throw error;
        const { error: itemsError } = await db.from('ct_order_items').insert(priced.lines.map((l) => ({
          order_id: order.id, product_id: l.productId, name: l.name, size: l.size || '', qty: l.qty, unit_cents: l.unitCents,
        })));
        if (itemsError) throw itemsError;
        // Reserva de stock al crear el pedido (se devuelve si se cancela).
        for (const line of priced.lines) {
          const product = (products || []).find((p) => p.id === line.productId);
          if (product && product.stock !== null) await db.from('ct_products').update({ stock: Math.max(0, product.stock - line.qty) }).eq('id', product.id);
        }
        // TODO pagos: aquí se creará la sesión Stripe Checkout / solicitud
        // Bizum cuando haya claves; el pedido queda pending_payment y solo
        // pasa a paid por webhook verificado o confirmación manual admin.
        return json({ orderId: order.id, state: await loadState(profile) });
      }

      case 'scan': {
        need('scan');
        if (!QR_SECRET) return fail('Escaneo no configurado (falta COLLA_QR_SECRET).', 503);
        const kind = str(body.kind, 20) as ScanKind;
        if (!['entry', 'drink', 'alcohol', 'pack'].includes(kind)) return fail('Tipo de escaneo no válido.');
        const { data: party } = await db.from('ct_parties').select('*').eq('id', str(body.partyId, 60)).maybeSingle();
        if (!party) return fail('Elige una fiesta.', 404);
        const payload = await verifyQrToken(QR_SECRET, str(body.qr, 500));
        const season = new Date().getFullYear();
        const record = async (userId: string | null, result: string) =>
          db.from('ct_scans').insert({ party_id: party.id, user_id: userId, scanned_by: profile.id, kind, result, season });
        if (!payload) { await record(null, 'invalid_qr'); return json({ scan: { ok: false, reason: 'invalid_qr' } }); }
        const { data: guest } = await db.from('ct_profiles').select('*').eq('id', payload.uid).maybeSingle();
        if (!guest || guest.qr_version !== payload.v) { await record(guest?.id ?? null, 'invalid_qr'); return json({ scan: { ok: false, reason: 'invalid_qr' } }); }
        if (guest.status !== 'active') { await record(guest.id, 'inactive_user'); return json({ scan: { ok: false, reason: 'inactive_user', guest: { name: guest.name, member_no: guest.member_no } } }); }
        const [{ data: reg }, { data: scans }] = await Promise.all([
          db.from('ct_party_registrations').select('*').eq('party_id', party.id).eq('user_id', guest.id).maybeSingle(),
          db.from('ct_scans').select('kind').eq('party_id', party.id).eq('user_id', guest.id).eq('result', 'ok'),
        ]);
        const state = {
          entries: (scans || []).filter((s) => s.kind === 'entry').length,
          drinksUsed: (scans || []).filter((s) => s.kind === 'drink').length,
          alcoholUsed: (scans || []).filter((s) => s.kind === 'alcohol').length,
        };
        const guestTier = (reg?.tier as Tier) ?? guest.quota_tier;
        let decision;
        if (kind === 'pack') {
          const { count } = await db.from('ct_scans').select('id', { count: 'exact', head: true })
            .eq('user_id', guest.id).eq('kind', 'pack').eq('result', 'ok').eq('season', season);
          decision = decidePack(guest.quota_status === 'paid' ? guestTier : null, count || 0);
          if (guest.quota_status !== 'paid' && decision.reason === 'not_registered') decision = { ok: false, reason: 'no_pack_in_tier' } as const;
        } else {
          decision = decideScan(kind, (reg?.tier as Tier) ?? null, state, party.drinks_included, party.alcohol_included);
        }
        const { error: insertError } = await record(guest.id, decision.ok ? 'ok' : decision.reason);
        // Índice único de acceso: si otro móvil ganó la carrera, es reutilización.
        if (insertError && decision.ok && (kind === 'entry' || kind === 'pack')) {
          const reason = kind === 'entry' ? 'already_entered' : 'pack_already_delivered';
          await record(guest.id, reason);
          return json({ scan: { ok: false, reason, guest: { name: guest.name, member_no: guest.member_no, tier: guestTier } } });
        }
        if (insertError) throw insertError;
        return json({ scan: { ...decision, guest: { name: guest.name, member_no: guest.member_no, tier: guestTier, shirt_size: guest.shirt_size } } });
      }

      case 'bet.set': {
        const { error } = await db.from('ct_bets').upsert({event_id:str(body.eventId,60),colla_id:str(body.collaId,60),user_id:profile.id},{onConflict:'event_id,user_id'});
        if(error) throw error; break;
      }
      case 'shift.signup': {
        const { data: shift } = await db.from('ct_shifts').select('*').eq('id',str(body.shiftId,60)).eq('active',true).maybeSingle();
        if(!shift) return fail('Turno no encontrado.',404);
        const { count } = await db.from('ct_shift_signups').select('id',{count:'exact',head:true}).eq('shift_id',shift.id);
        const { data: mine } = await db.from('ct_shift_signups').select('id').eq('shift_id',shift.id).eq('user_id',profile.id).maybeSingle();
        if(!mine && (count||0)>=shift.slots) return fail('Turno completo.');
        const { error } = await db.from('ct_shift_signups').upsert({shift_id:shift.id,user_id:profile.id},{onConflict:'shift_id,user_id'});
        if(error) throw error; break;
      }
      case 'shift.cancel':
        await db.from('ct_shift_signups').delete().eq('shift_id',str(body.shiftId,60)).eq('user_id',profile.id); break;
      case 'photo.submit': {
        const url=str(body.image_url,2000000);
        if(!/^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(url)) return fail('Foto no válida.');
        const { error } = await db.from('ct_photos').insert({user_id:profile.id,title:str(body.title,160),year:int(body.year,2009,2100)??new Date().getFullYear(),image_url:url,status:'pending'});
        if(error) throw error; break;
      }
      case 'admin.record': {
        need('manage_parties');
        const tables: Record<string,[string,string[]]> = {
          program:['ct_program_items',['party_id','title','description','starts_at','place','map_url','sort','active']],
          collas:['ct_collas',['name','color','sort','active']],
          events:['ct_events',['party_id','title','description','starts_at','place','status','sort','active']],
          results:['ct_results',['event_id','colla_id','points','position','note']],
          shifts:['ct_shifts',['party_id','title','area','starts_at','ends_at','slots','active']],
          announcements:['ct_announcements',['title','body','active']],
          trophies:['ct_trophies',['year','title','description','position']],
          photos:['ct_photos',['title','year','status']],
        };
        const spec=tables[str(body.table,30)]; if(!spec) return fail('Apartado no válido.');
        const [table,fields]=spec; const r=body.row||{};
        if(r.id && r.remove){ const {error}=await db.from(table).delete().eq('id',str(r.id,60)); if(error) throw error; break; }
        const row:Record<string,unknown>={};
        for(const f of fields){ if(r[f]===undefined) continue;
          if(['sort','points','position','slots','year'].includes(f)) row[f]=r[f]===''||r[f]===null?null:int(r[f],-100000,100000);
          else if(f==='active') row[f]=r[f]!==false;
          else if(f.endsWith('_id')) row[f]=r[f]?str(r[f],60):null;
          else row[f]=str(r[f],f==='body'||f==='description'?2000:500);
        }
        if(table==='ct_announcements' && !r.id) row.created_by=profile.id;
        const q=r.id?db.from(table).update(row).eq('id',str(r.id,60)):db.from(table).insert(row);
        const {error}=await q; if(error) throw error;
        await audit(profile.id,'admin.record',{table}); break;
      }
      // --- Administración -------------------------------------------------
      case 'admin.user': {
        need('manage_users');
        const targetId = str(body.userId, 60);
        const { data: target } = await db.from('ct_profiles').select('*').eq('id', targetId).maybeSingle();
        if (!target) return fail('Usuario no encontrado.', 404);
        const update: Record<string, unknown> = {};
        if (body.status && ['pending', 'active', 'blocked'].includes(body.status)) {
          if (targetId === profile.id) return fail('No puedes cambiar tu propio estado.');
          update.status = body.status;
        }
        if (body.quota_status && ['pending', 'paid'].includes(body.quota_status)) {
          update.quota_status = body.quota_status;
          if (body.quota_status === 'paid') update.quota_year = new Date().getFullYear();
        }
        if (body.quota_tier && TIERS.includes(body.quota_tier)) update.quota_tier = body.quota_tier;
        if (body.role && ['superadmin', 'admin', 'editor', 'user'].includes(body.role)) {
          const { count } = await db.from('ct_profiles').select('id', { count: 'exact', head: true }).eq('role', 'superadmin');
          if (!canAssignRole(profile.role, profile.id, targetId, body.role, count || 0, target.role)) {
            return fail('No puedes asignar ese rol.', 403);
          }
          update.role = body.role;
        }
        if (Object.keys(update).length) {
          await db.from('ct_profiles').update(update).eq('id', targetId);
          await audit(profile.id, 'admin.user', { targetId, update });
        }
        break;
      }
      case 'admin.settings': {
        need('manage_settings');
        const key = str(body.key, 40);
        if (!['app', 'default_quotas', 'contact'].includes(key)) return fail('Ajuste no válido.');
        if (key === 'default_quotas' && !validQuotaPrices(body.value)) return fail('Precios de cuota no válidos.');
        await db.from('ct_settings').upsert({ key, value: body.value });
        await audit(profile.id, 'admin.settings', { key });
        break;
      }
      case 'admin.party': {
        need('manage_parties');
        const p = body.party || {};
        const extra = int(p.extra_price_cents ?? 0, 0, 100000);
        if (!str(p.title, 120) || !p.starts_at || extra === null) return fail('Datos de fiesta no válidos.');
        const row = {
          title: str(p.title, 120), description: str(p.description, 1000), starts_at: p.starts_at,
          place: str(p.place, 200), extra_price_cents: extra,
          drinks_included: int(p.drinks_included, 0, 50) ?? 0, alcohol_included: int(p.alcohol_included, 0, 50) ?? 0,
          active: p.active !== false, map_url: str(p.map_url,500), zone: str(p.zone,300),
        };
        if (p.id) await db.from('ct_parties').update(row).eq('id', str(p.id, 60));
        else await db.from('ct_parties').insert({ ...row, created_by: profile.id });
        await audit(profile.id, 'admin.party', { title: row.title });
        break;
      }
      case 'admin.product': {
        need('manage_products');
        const p = body.product || {};
        const price = int(p.price_cents, 0, 1000000);
        if (!str(p.name, 160) || price === null) return fail('Datos de producto no válidos.');
        const row = {
          name: str(p.name, 160), description: str(p.description, 1000), price_cents: price,
          sizes: Array.isArray(p.sizes) ? p.sizes.map((s: unknown) => str(s, 10)).filter(Boolean).slice(0, 12) : [],
          image_url: str(p.image_url, 500), active: p.active !== false, is_example: p.is_example === true,
          stock: p.stock === null || p.stock === '' || p.stock === undefined ? null : int(p.stock, 0, 100000),
          sort: int(p.sort, -1000, 1000) ?? 0,
        };
        if (p.id) await db.from('ct_products').update(row).eq('id', str(p.id, 60));
        else await db.from('ct_products').insert(row);
        await audit(profile.id, 'admin.product', { name: row.name });
        break;
      }
      case 'admin.order_status': {
        need('manage_orders');
        if (!['pending_payment', 'paid', 'preparing', 'delivered', 'cancelled'].includes(body.status)) return fail('Estado no válido.');
        const { data: prevOrder } = await db.from('ct_orders').select('*, items:ct_order_items(*)').eq('id', str(body.orderId, 60)).maybeSingle();
        await db.from('ct_orders').update({ status: body.status }).eq('id', str(body.orderId, 60));
        if (prevOrder && prevOrder.status !== 'cancelled' && body.status === 'cancelled') {
          for (const item of prevOrder.items || []) {
            if (!item.product_id) continue;
            const { data: product } = await db.from('ct_products').select('stock').eq('id', item.product_id).maybeSingle();
            if (product && product.stock !== null) await db.from('ct_products').update({ stock: product.stock + item.qty }).eq('id', item.product_id);
          }
        }
        await audit(profile.id, 'admin.order_status', { orderId: body.orderId, status: body.status });
        break;
      }
      case 'admin.registration_payment': {
        need('manage_orders');
        if (!['pending', 'paid', 'free'].includes(body.paymentStatus)) return fail('Estado no válido.');
        await db.from('ct_party_registrations').update({ payment_status: body.paymentStatus }).eq('id', str(body.registrationId, 60));
        break;
      }
      case 'admin.gallery': {
        need('manage_products');
        const g = body.item || {};
        if (g.id && g.remove) await db.from('ct_gallery').delete().eq('id', str(g.id, 60));
        else if (str(g.image_url, 500)) await db.from('ct_gallery').insert({ title: str(g.title, 160), image_url: str(g.image_url, 500), sort: int(g.sort, -1000, 1000) ?? 0 });
        else return fail('Falta la URL de la foto.');
        break;
      }

      case 'admin.import': {
        need('manage_users');
        const kind=str(body.kind,20); if(!['members','orders'].includes(kind)) return fail('Tipo de importación no válido.');
        const rows=Array.isArray(body.rows)?body.rows.slice(0,2000):[]; if(!rows.length) return fail('Archivo sin filas válidas.');
        const {data:batch,error:be}=await db.from('ct_import_batches').insert({kind,source:str(body.source,80)||'web',filename:str(body.filename,200),rows_count:rows.length,imported_by:profile.id}).select('*').single();
        if(be) throw be;
        const {data:users}=await db.from('ct_profiles').select('*');
        const byEmail=new Map((users||[]).map((u:any)=>[String(u.email).toLowerCase(),u]));
        let matched=0;
        for(const r of rows){
          const email=str(r.email,160).toLowerCase(); const user=byEmail.get(email);
          if(kind==='members'){
            const row={batch_id:batch.id,email,name:str(r.name,120),phone:str(r.phone,30),dni:str(r.dni,20).toUpperCase(),birth_date:r.birth_date||null,shirt_size:['S','M','L','XL'].includes(r.shirt_size)?r.shirt_size:'',quota_tier:TIERS.includes(r.quota_tier)?r.quota_tier:'soci1',quota_paid:r.quota_paid===true,matched_user_id:user?.id||null,raw:r.raw||{}};
            const q=email?db.from('ct_imported_members').upsert(row,{onConflict:'email'}):db.from('ct_imported_members').insert(row);
            // upsert por índice parcial no siempre resuelve: buscar antes
            if(email){const {data:ex}=await db.from('ct_imported_members').select('id').ilike('email',email).maybeSingle(); const {error}=ex?await db.from('ct_imported_members').update(row).eq('id',ex.id):await db.from('ct_imported_members').insert(row); if(error) throw error;}
            else {const {error}=await q; if(error) throw error;}
            if(user){matched++; const upd:any={}; if(row.name&&!user.name)upd.name=row.name; if(row.phone&&!user.phone)upd.phone=row.phone; if(row.dni&&!user.dni)upd.dni=row.dni; if(row.birth_date&&!user.birth_date)upd.birth_date=row.birth_date; if(row.shirt_size&&!user.shirt_size)upd.shirt_size=row.shirt_size; upd.quota_tier=row.quota_tier; if(row.quota_paid){upd.quota_status='paid';upd.quota_year=new Date().getFullYear();} await db.from('ct_profiles').update(upd).eq('id',user.id);}
          } else {
            const row={batch_id:batch.id,order_ref:str(r.order_ref,120),email,name:str(r.name,120),phone:str(r.phone,30),product:str(r.product,300),qty:int(r.qty,1,20)??1,amount_cents:int(r.amount_cents,0,10000000)??0,status:str(r.status,60)||'pending',ordered_at:r.ordered_at||null,note:str(r.note,500),matched_user_id:user?.id||null,raw:r.raw||{}};
            if(user)matched++;
            if(row.order_ref){const {data:ex}=await db.from('ct_imported_orders').select('id').eq('order_ref',row.order_ref).maybeSingle(); const {error}=ex?await db.from('ct_imported_orders').update(row).eq('id',ex.id):await db.from('ct_imported_orders').insert(row); if(error) throw error;}
            else {const {error}=await db.from('ct_imported_orders').insert(row); if(error) throw error;}
          }
        }
        await audit(profile.id,'admin.import',{kind,rows:rows.length,matched,filename:str(body.filename,200)});
        return json({imported:rows.length,matched,state:await loadState(profile)});
      }
      default:
        if (action) return fail('Acción no reconocida.', 404);
    }
    const { data: fresh } = await db.from('ct_profiles').select('*').eq('id', profile.id).single();
    return json({ state: await loadState(fresh as Profile) });
  } catch (error) {
    const e = error as Error & { status?: number; code?: string };
    if (e.status) return fail(e.message, e.status);
    // Mensajes de dominio (carrito, etc.) son seguros; los de infraestructura no.
    if (e instanceof Error && !e.code) return fail(e.message || 'No se pudo completar la acción.');
    console.error('colla-api failed', e.code || 'unknown');
    return fail('No se pudo completar la operación. Vuelve a intentarlo.', 503);
  }
});
