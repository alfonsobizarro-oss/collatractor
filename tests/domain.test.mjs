import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  can, canAssignRole, canClaimSuperadmin, canChooseTier, decidePack, decideScan,
  isAdult, priceCart, signQrToken, verifyQrToken, sha256Hex, allowanceFor, TIER_INFO,
} from '../supabase/functions/_shared/domain.ts';

test('roles: permisos por nivel', () => {
  assert.equal(can('user', 'scan'), false);
  assert.equal(can('editor', 'scan'), true);
  assert.equal(can('editor', 'manage_users'), false);
  assert.equal(can('editor', 'manage_products'), true);
  assert.equal(can('admin', 'manage_users'), true);
  assert.equal(can('admin', 'grant_superadmin'), false);
  assert.equal(can('superadmin', 'grant_superadmin'), true);
});

test('roles: asignación con límites y último superadmin protegido', () => {
  assert.equal(canAssignRole('admin', 'a', 'b', 'editor', 1, 'user'), true);
  assert.equal(canAssignRole('admin', 'a', 'b', 'admin', 1, 'user'), false);
  assert.equal(canAssignRole('admin', 'a', 'b', 'superadmin', 1, 'user'), false);
  assert.equal(canAssignRole('editor', 'a', 'b', 'user', 1, 'user'), false);
  assert.equal(canAssignRole('superadmin', 'a', 'b', 'admin', 1, 'user'), true);
  assert.equal(canAssignRole('superadmin', 'a', 'a', 'user', 2, 'superadmin'), false); // no a sí mismo
  assert.equal(canAssignRole('superadmin', 'a', 'b', 'admin', 1, 'superadmin'), false); // último superadmin
  assert.equal(canAssignRole('superadmin', 'a', 'b', 'admin', 2, 'superadmin'), true);
});

test('QR: token opaco firmado, sin datos personales, verificable', async () => {
  const token = await signQrToken('secreto-test', { uid: 'uuid-123', v: 1, iat: 1700000000 });
  assert.match(token, /^ct1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.ok(!token.includes('uuid-123')); // id no va en claro
  assert.deepEqual(await verifyQrToken('secreto-test', token), { uid: 'uuid-123', v: 1, iat: 1700000000 });
  assert.equal(await verifyQrToken('otro-secreto', token), null);
  const [a, b, c] = token.split('.');
  assert.equal(await verifyQrToken('secreto-test', `${a}.${b}.${c.slice(0, -1)}x`), null); // firma alterada
  assert.equal(await verifyQrToken('secreto-test', 'basura'), null);
  assert.equal(await verifyQrToken('secreto-test', ''), null);
});

test('cuotas reales Soci 1-4: precios, pack y alcohol', () => {
  assert.equal(TIER_INFO.soci1.priceCents, 1000);
  assert.equal(TIER_INFO.soci2.priceCents, 2000);
  assert.equal(TIER_INFO.soci3.priceCents, 5000);
  assert.equal(TIER_INFO.soci4.priceCents, 6000);
  assert.deepEqual([TIER_INFO.soci1.pack, TIER_INFO.soci2.pack, TIER_INFO.soci3.pack, TIER_INFO.soci4.pack], [false, true, false, true]);
  assert.deepEqual(allowanceFor('soci1', 4, 2), { drinks: 4, alcohol: 0 });
  assert.deepEqual(allowanceFor('soci2', 4, 2), { drinks: 4, alcohol: 0 });
  assert.deepEqual(allowanceFor('soci3', 4, 2), { drinks: 4, alcohol: 2 });
  assert.deepEqual(allowanceFor('soci4', 4, 2), { drinks: 4, alcohol: 2 });
});

test('+18: cuota con alcohol exige mayoría de edad y confirmación', () => {
  const now = new Date('2026-12-17T00:00:00Z');
  assert.equal(isAdult('2008-12-17', now), true);
  assert.equal(isAdult('2008-12-18', now), false);
  assert.equal(isAdult(null, now), false);
  assert.equal(canChooseTier('soci1', '2015-01-01', false), true);
  assert.equal(canChooseTier('soci3', '1990-01-01', false), false); // sin confirmar
  assert.equal(canChooseTier('soci3', '2015-01-01', true), false); // menor
  assert.equal(canChooseTier('soci4', '1990-01-01', true), true);
});

test('pack merch: solo Soci 2/4 y una entrega por temporada', () => {
  assert.equal(decidePack('soci1', 0).reason, 'no_pack_in_tier');
  assert.equal(decidePack('soci3', 0).reason, 'no_pack_in_tier');
  assert.equal(decidePack('soci2', 0).ok, true);
  assert.equal(decidePack('soci4', 1).reason, 'pack_already_delivered');
  assert.equal(decidePack(null, 0).reason, 'not_registered');
});

test('escaneo: anti-reutilización y límites de cuota', () => {
  const fresh = { entries: 0, drinksUsed: 0, alcoholUsed: 0 };
  assert.equal(decideScan('entry', null, fresh, 4, 2).reason, 'not_registered');
  assert.equal(decideScan('entry', 'soci1', fresh, 4, 2).ok, true);
  assert.equal(decideScan('entry', 'soci1', { ...fresh, entries: 1 }, 4, 2).reason, 'already_entered');
  assert.equal(decideScan('drink', 'soci2', fresh, 4, 2).reason, 'not_entered_yet');
  assert.equal(decideScan('alcohol', 'soci2', { ...fresh, entries: 1 }, 4, 2).reason, 'no_alcohol_left');
  const last = decideScan('drink', 'soci2', { entries: 1, drinksUsed: 3, alcoholUsed: 0 }, 4, 2);
  assert.equal(last.ok, true); assert.equal(last.remaining.drinks, 0);
  assert.equal(decideScan('drink', 'soci2', { entries: 1, drinksUsed: 4, alcoholUsed: 0 }, 4, 2).reason, 'no_drinks_left');
  assert.equal(decideScan('alcohol', 'soci3', { entries: 1, drinksUsed: 0, alcoholUsed: 1 }, 4, 2).ok, true);
});

test('pedidos: precios siempre del catálogo servidor', () => {
  const catalog = new Map([
    ['p1', { name: 'Camiseta', priceCents: 1500, active: true, sizes: ['M', 'L'] }],
    ['p2', { name: 'Gorra', priceCents: 1000, active: true, sizes: [], stock: 1 }],
    ['p3', { name: 'Oculto', priceCents: 500, active: false, sizes: [] }],
  ]);
  const priced = priceCart([{ productId: 'p1', size: 'M', qty: 2 }, { productId: 'p2', qty: 1 }], catalog);
  assert.equal(priced.totalCents, 4000);
  assert.throws(() => priceCart([], catalog));
  assert.throws(() => priceCart([{ productId: 'p3', qty: 1 }], catalog)); // inactivo
  assert.throws(() => priceCart([{ productId: 'p1', qty: 1 }], catalog)); // sin talla
  assert.throws(() => priceCart([{ productId: 'p1', size: 'XXL', qty: 1 }], catalog)); // talla inválida
  assert.throws(() => priceCart([{ productId: 'p2', qty: 0 }], catalog));
  assert.throws(() => priceCart([{ productId: 'nope', qty: 1 }], catalog));
  assert.throws(() => priceCart([{ productId: 'p2', qty: 2 }], catalog)); // sin stock suficiente
});

test('primer superadmin: email o código de un solo uso, solo si no existe ninguno', async () => {
  const hash = await sha256Hex('codigo-secreto');
  assert.equal(await canClaimSuperadmin({ existingSuperadmins: 0, email: 'Alfonso@Ejemplo.cat', superadminEmail: 'alfonso@ejemplo.cat' }), true);
  assert.equal(await canClaimSuperadmin({ existingSuperadmins: 0, email: 'otro@ejemplo.cat', superadminEmail: 'alfonso@ejemplo.cat' }), false);
  assert.equal(await canClaimSuperadmin({ existingSuperadmins: 0, email: 'x@y.cat', setupCode: 'codigo-secreto', setupCodeSha256: hash }), true);
  assert.equal(await canClaimSuperadmin({ existingSuperadmins: 0, email: 'x@y.cat', setupCode: 'malo', setupCodeSha256: hash }), false);
  // Una vez existe un superadmin, ni email ni código sirven (un solo uso).
  assert.equal(await canClaimSuperadmin({ existingSuperadmins: 1, email: 'alfonso@ejemplo.cat', superadminEmail: 'alfonso@ejemplo.cat' }), false);
  assert.equal(await canClaimSuperadmin({ existingSuperadmins: 1, email: 'x@y.cat', setupCode: 'codigo-secreto', setupCodeSha256: hash }), false);
});

import { stripeForm, checkoutSessionParams, verifyStripeSignature, decideStripeEvent } from '../supabase/functions/_shared/stripe.ts';

test('Stripe: parámetros Checkout con precios servidor y metadata', () => {
  const params = checkoutSessionParams({
    paymentId: 'pay-1', kind: 'quota', userId: 'u1', email: 'a@b.cat',
    lines: [{ name: 'Cuota 2026', amountCents: 2000, quantity: 1 }],
    appUrl: 'https://app.lacolladeltractor.com/', locale: 'ca', tier: 'soci2', quotaYear: 2026,
  });
  assert.equal(params.mode, 'payment');
  assert.equal(params.client_reference_id, 'pay-1');
  assert.equal(params.locale, 'ca');
  assert.match(params.success_url, /pago=ok&payment_id=pay-1/);
  const form = stripeForm(params);
  assert.match(form, /line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=2000/);
  assert.match(form, /metadata%5Bcolla_tier%5D=soci2/);
  assert.ok(!form.includes('payment_method_types')); // métodos de la cuenta
});

test('Stripe: firma webhook válida, caducada y alterada', async () => {
  const secret = 'whsec_test'; const body = '{"id":"evt_1"}'; const t = 1700000000;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key,
    new TextEncoder().encode(`${t}.${body}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, t + 60), true);
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, t + 3600), false);
  assert.equal(await verifyStripeSignature(body + 'x', `t=${t},v1=${sig}`, secret, t), false);
  assert.equal(await verifyStripeSignature(body, null, secret, t), false);
});

test('Stripe: solo eventos pagados marcan paid', () => {
  const base = { data: { object: { id: 'cs_1', client_reference_id: 'pay-1', payment_intent: 'pi_1', metadata: {} } } };
  assert.equal(decideStripeEvent({ type: 'checkout.session.completed', ...base, data: { object: { ...base.data.object, payment_status: 'paid' } } }).status, 'paid');
  assert.equal(decideStripeEvent({ type: 'checkout.session.completed', ...base, data: { object: { ...base.data.object, payment_status: 'unpaid' } } }).status, null);
  assert.equal(decideStripeEvent({ type: 'checkout.session.expired', ...base }).status, 'expired');
  assert.equal(decideStripeEvent({ type: 'checkout.session.async_payment_failed', ...base }).status, 'failed');
  assert.equal(decideStripeEvent({ type: 'payment_intent.created', ...base }).status, null);
});
