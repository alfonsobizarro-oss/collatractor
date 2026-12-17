// Lógica de dominio compartida: cliente (lib/domain.ts), Edge Function
// (colla-api) y tests. Sin dependencias; sintaxis TS "erasable" para que
// Node pueda importarlo directamente en los tests.
// La validación de seguridad SIEMPRE se repite en servidor (Edge Function);
// estas funciones son la única fuente de reglas de roles/cuotas/QR/pedidos.

export type Role = 'superadmin' | 'admin' | 'editor' | 'user';
export type UserStatus = 'pending' | 'active' | 'blocked';
export type Tier = 'soci1' | 'soci2' | 'soci3' | 'soci4';
export type OrderStatus = 'pending_payment' | 'paid' | 'preparing' | 'delivered' | 'cancelled';
export type ScanKind = 'entry' | 'drink' | 'alcohol' | 'pack';

export const ROLES: Role[] = ['superadmin', 'admin', 'editor', 'user'];
export const TIERS: Tier[] = ['soci1', 'soci2', 'soci3', 'soci4'];
// Cuotas reales actuales de La Colla del Tractor (editables en administración):
// Soci 1 básico 10 € · Soci 2 +pack merch 20 € · Soci 3 +alcohol (+18) 50 €
// Soci 4 completa pack+alcohol 60 €. Pack = camiseta técnica logo 2026,
// vaso y cuelgavaso.
export interface TierInfo { priceCents: number; pack: boolean; alcohol: boolean }
export const TIER_INFO: Record<Tier, TierInfo> = {
  soci1: { priceCents: 1000, pack: false, alcohol: false },
  soci2: { priceCents: 2000, pack: true, alcohol: false },
  soci3: { priceCents: 5000, pack: false, alcohol: true },
  soci4: { priceCents: 6000, pack: true, alcohol: true },
};
export const tierHasPack = (t: Tier): boolean => TIER_INFO[t].pack;
export const tierHasAlcohol = (t: Tier): boolean => TIER_INFO[t].alcohol;

// Mayoría de edad para cuotas con alcohol. Se calcula de la fecha de
// nacimiento; la confirmación +18 del formulario es requisito adicional.
export function isAdult(birthDate: string | null | undefined, now: Date = new Date()): boolean {
  if (!birthDate) return false;
  const birth = new Date(birthDate + 'T00:00:00Z');
  if (Number.isNaN(birth.getTime())) return false;
  const age = now.getUTCFullYear() - birth.getUTCFullYear()
    - (now.getUTCMonth() < birth.getUTCMonth()
      || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate()) ? 1 : 0);
  return age >= 18;
}
export function canChooseTier(tier: Tier, birthDate: string | null | undefined, adultConfirmed: boolean): boolean {
  if (!tierHasAlcohol(tier)) return true;
  return adultConfirmed && isAdult(birthDate);
}

const RANK: Record<Role, number> = { user: 0, editor: 1, admin: 2, superadmin: 3 };
export const rank = (r: Role): number => RANK[r] ?? -1;
export const isStaff = (r: Role): boolean => rank(r) >= 1; // editor+
export const isAdmin = (r: Role): boolean => rank(r) >= 2; // admin+

// Qué puede hacer cada rol. `actor` es quien ejecuta (validado en servidor).
export type Permission =
  | 'scan' // validar QR en puerta
  | 'manage_parties' | 'manage_products' | 'manage_orders' | 'view_scans'
  | 'manage_users' // aprobar, bloquear, roles editor/user
  | 'manage_settings' // nombre, cuotas por defecto, contacto
  | 'grant_admin' // dar/quitar admin
  | 'grant_superadmin';

export function can(role: Role, permission: Permission): boolean {
  switch (permission) {
    case 'scan': case 'manage_parties': case 'manage_products':
    case 'manage_orders': case 'view_scans':
      return isStaff(role);
    case 'manage_users': case 'manage_settings': case 'grant_admin':
      return isAdmin(role);
    case 'grant_superadmin':
      return role === 'superadmin';
    default: return false;
  }
}

// Un actor solo puede asignar roles por debajo del suyo, salvo el
// superadministrador, que puede asignar cualquiera (incluido superadmin).
// Nadie puede cambiarse el rol a sí mismo (evita quedarse sin superadmin
// por accidente; el último superadmin tampoco puede ser degradado).
export function canAssignRole(actor: Role, actorId: string, targetId: string, next: Role, superadminCount: number, targetCurrent: Role): boolean {
  if (actorId === targetId) return false;
  if (targetCurrent === 'superadmin' && next !== 'superadmin' && superadminCount <= 1) return false;
  if (actor === 'superadmin') return true;
  if (actor === 'admin') return next === 'editor' || next === 'user';
  return false;
}

// --- Cuotas de socio --------------------------------------------------------
// 4 niveles configurables en administración. Precios en céntimos.
export interface QuotaPrices { soci1: number; soci2: number; soci3: number; soci4: number }
export const DEFAULT_QUOTAS: QuotaPrices = { soci1: 1000, soci2: 2000, soci3: 5000, soci4: 6000 };

// Bebidas incluidas por fiesta (configurable por fiesta): las bebidas sin
// alcohol para todos los socios; el alcohol solo cuotas Soci 3/4 (+18).
export interface DrinkAllowance { drinks: number; alcohol: number }
export function allowanceFor(tier: Tier, drinksIncluded: number, alcoholIncluded: number): DrinkAllowance {
  return {
    drinks: Math.max(0, drinksIncluded),
    alcohol: tierHasAlcohol(tier) ? Math.max(0, alcoholIncluded) : 0,
  };
}

export function validQuotaPrices(q: QuotaPrices): boolean {
  return TIERS.every((t) => Number.isInteger(q[t]) && q[t] >= 0 && q[t] <= 100000);
}

// --- Escaneo QR / anti-reutilización ---------------------------------------
// Reglas: 1 acceso (entry) por usuario y fiesta; bebidas/alcohol hasta el
// límite de su cuota. Cada escaneo queda registrado (auditoría) aunque se
// rechace. La unicidad del acceso la refuerza además un índice único parcial
// en SQL, así ni dos escaneos simultáneos pueden colar un segundo acceso.
export interface ScanState { entries: number; drinksUsed: number; alcoholUsed: number }
export type ScanDecision =
  | { ok: true; remaining: DrinkAllowance }
  | { ok: false; reason: 'not_registered' | 'already_entered' | 'no_drinks_left' | 'no_alcohol_left' | 'not_entered_yet' | 'no_pack_in_tier' | 'pack_already_delivered' };

export function decideScan(kind: ScanKind, tier: Tier | null, state: ScanState, drinksIncluded: number, alcoholIncluded: number): ScanDecision {
  if (!tier) return { ok: false, reason: 'not_registered' };
  const allow = allowanceFor(tier, drinksIncluded, alcoholIncluded);
  if (kind === 'pack') {
    // Entrega del pack merch sin duplicados: state.entries reutilizado aquí
    // como nº de packs ya entregados esta temporada (ver decidePack).
    return decidePack(tier, state.entries);
  }
  if (kind === 'entry') {
    if (state.entries >= 1) return { ok: false, reason: 'already_entered' };
    return { ok: true, remaining: { drinks: allow.drinks - state.drinksUsed, alcohol: allow.alcohol - state.alcoholUsed } };
  }
  if (state.entries < 1) return { ok: false, reason: 'not_entered_yet' };
  if (kind === 'drink') {
    if (state.drinksUsed >= allow.drinks) return { ok: false, reason: 'no_drinks_left' };
    return { ok: true, remaining: { drinks: allow.drinks - state.drinksUsed - 1, alcohol: allow.alcohol - state.alcoholUsed } };
  }
  if (state.alcoholUsed >= allow.alcohol) return { ok: false, reason: 'no_alcohol_left' };
  return { ok: true, remaining: { drinks: allow.drinks - state.drinksUsed, alcohol: allow.alcohol - state.alcoholUsed - 1 } };
}

// Pack merch (Soci 2 y Soci 4): una entrega por socio y temporada.
export function decidePack(tier: Tier | null, packsDeliveredThisSeason: number): ScanDecision {
  if (!tier) return { ok: false, reason: 'not_registered' };
  if (!tierHasPack(tier)) return { ok: false, reason: 'no_pack_in_tier' };
  if (packsDeliveredThisSeason >= 1) return { ok: false, reason: 'pack_already_delivered' };
  return { ok: true, remaining: { drinks: 0, alcohol: 0 } };
}

// --- Carnet QR: token opaco firmado ----------------------------------------
// Formato: ct1.<payload base64url>.<firma HMAC-SHA256 base64url>
// El payload SOLO lleva el id opaco del usuario, la versión del carnet y la
// fecha de emisión. Nunca nombre, email, teléfono ni rol en claro.
// Subir qr_version (rotar carnet) invalida todos los QR anteriores.
export interface QrPayload { uid: string; v: number; iat: number }

const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string): Uint8Array => {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
}

export async function signQrToken(secret: string, payload: QrPayload): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = b64url(await hmac(secret, 'ct1.' + body));
  return `ct1.${body}.${sig}`;
}

export async function verifyQrToken(secret: string, token: string): Promise<QrPayload | null> {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'ct1') return null;
  const expected = b64url(await hmac(secret, 'ct1.' + parts[1]));
  // Comparación en tiempo constante (longitudes iguales en base64url de 32B).
  if (expected.length !== parts[2].length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ parts[2].charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(unb64url(parts[1]))) as QrPayload;
    if (typeof p.uid !== 'string' || !p.uid || !Number.isInteger(p.v) || p.v < 1) return null;
    return p;
  } catch { return null; }
}

// --- Tienda / pedidos -------------------------------------------------------
export interface CartLine { productId: string; size?: string; qty: number }
export interface PricedLine extends CartLine { name: string; unitCents: number; totalCents: number }

export function priceCart(lines: CartLine[], catalog: Map<string, { name: string; priceCents: number; active: boolean; sizes: string[]; stock?: number | null }>): { lines: PricedLine[]; totalCents: number } {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 50) throw new Error('El carrito está vacío o es demasiado grande.');
  const priced: PricedLine[] = [];
  let total = 0;
  for (const line of lines) {
    const product = catalog.get(line.productId);
    if (!product || !product.active) throw new Error('Hay un artículo que ya no está disponible.');
    if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > 20) throw new Error('Cantidad no válida.');
    if (product.stock !== null && product.stock !== undefined && line.qty > product.stock) throw new Error('No hay stock suficiente de un artículo.');
    if (product.sizes.length > 0 && (!line.size || !product.sizes.includes(line.size))) throw new Error('Elige una talla válida.');
    const totalCents = product.priceCents * line.qty; // precio SIEMPRE del catálogo servidor
    total += totalCents;
    priced.push({ ...line, name: product.name, unitCents: product.priceCents, totalCents });
  }
  return { lines: priced, totalCents: total };
}

export const formatEuros = (cents: number): string =>
  (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

// --- Primer superadministrador ---------------------------------------------
// Mecanismo: (a) email en variable de entorno COLLA_SUPERADMIN_EMAIL de la
// Edge Function, o (b) código de un solo uso cuyo SHA-256 va en
// COLLA_SETUP_CODE_SHA256; al reclamarlo, el código queda consumido porque
// solo funciona mientras no exista ningún superadministrador.
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function canClaimSuperadmin(opts: {
  existingSuperadmins: number; email: string;
  superadminEmail?: string; setupCode?: string; setupCodeSha256?: string;
}): Promise<boolean> {
  if (opts.existingSuperadmins > 0) return false;
  if (opts.superadminEmail && opts.email.trim().toLowerCase() === opts.superadminEmail.trim().toLowerCase()) return true;
  if (opts.setupCode && opts.setupCodeSha256) {
    return (await sha256Hex(opts.setupCode.trim())) === opts.setupCodeSha256.trim().toLowerCase();
  }
  return false;
}
