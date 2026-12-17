// Stripe Checkout helpers puros: cliente, Edge Functions y tests.
// La clave secreta y el secreto del webhook viven SOLO como secrets de
// Supabase; aquí no hay ninguna clave ni se cobra desde el navegador.

export type PaymentKind = 'quota' | 'order';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'refunded';

export interface CheckoutLine { name: string; amountCents: number; quantity: number; description?: string }

// Stripe espera application/x-www-form-urlencoded con claves anidadas tipo
// line_items[0][price_data][unit_amount]. Este encoder aplana objetos/arrays.
export function stripeForm(params: Record<string, unknown>): string {
  const out = new URLSearchParams();
  const add = (key: string, value: unknown) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) { value.forEach((v, i) => add(`${key}[${i}]`, v)); return; }
    if (typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) add(`${key}[${k}]`, v);
      return;
    }
    out.append(key, String(value));
  };
  for (const [k, v] of Object.entries(params)) add(k, v);
  return out.toString();
}

export function checkoutSessionParams(opts: {
  paymentId: string; kind: PaymentKind; userId: string; email: string;
  lines: CheckoutLine[]; appUrl: string; locale?: string;
  orderId?: string; tier?: string; quotaYear?: number;
}): Record<string, unknown> {
  const base = opts.appUrl.replace(/\/$/, '');
  const metadata: Record<string, string> = {
    colla_payment_id: opts.paymentId,
    colla_kind: opts.kind,
    colla_user_id: opts.userId,
    ...(opts.orderId ? { colla_order_id: opts.orderId } : {}),
    ...(opts.tier ? { colla_tier: opts.tier } : {}),
    ...(opts.quotaYear ? { colla_quota_year: String(opts.quotaYear) } : {}),
  };
  return {
    mode: 'payment',
    // Sin payment_method_types: Stripe muestra los métodos activados en la
    // cuenta existente (tarjeta y, si está activado para España, Bizum…).
    customer_email: opts.email,
    client_reference_id: opts.paymentId,
    locale: opts.locale === 'ca' ? 'ca' : 'es',
    success_url: `${base}/?pago=ok&payment_id=${encodeURIComponent(opts.paymentId)}`,
    cancel_url: `${base}/?pago=cancelado&payment_id=${encodeURIComponent(opts.paymentId)}`,
    metadata,
    payment_intent_data: { metadata },
    line_items: opts.lines.map((line) => ({
      quantity: line.quantity,
      price_data: {
        currency: 'eur',
        unit_amount: line.amountCents,
        product_data: { name: line.name, ...(line.description ? { description: line.description } : {}) },
      },
    })),
  };
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

// Verificación de firma de webhook Stripe: cabecera
// "t=<unix>,v1=<hmac hex>" sobre "<t>.<raw body>", tolerancia 5 minutos.
export async function verifyStripeSignature(
  rawBody: string, header: string | null, secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000), toleranceSeconds = 300,
): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => {
    const i = p.indexOf('='); return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
  }));
  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  if (!parts.v1) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key,
    new TextEncoder().encode(`${timestamp}.${rawBody}`)));
  const expected = hex(digest);
  if (expected.length !== parts.v1.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ parts.v1.charCodeAt(i);
  return diff === 0;
}

export interface StripeEventDecision {
  paymentId: string | null;
  sessionId: string | null;
  paymentIntentId: string | null;
  status: PaymentStatus | null; // null = evento que no cambia estado
}

// Qué hacer con cada evento. Solo checkout.session.completed /
// async_payment_succeeded con payment_status=paid marcan pagado; la vuelta
// del navegador a success_url NUNCA basta por sí sola.
export function decideStripeEvent(event: any): StripeEventDecision {
  const obj = event?.data?.object || {};
  const metadata = obj.metadata || {};
  const paymentId = metadata.colla_payment_id || obj.client_reference_id || null;
  const sessionId = typeof obj.id === 'string' && obj.id.startsWith('cs_') ? obj.id : null;
  const paymentIntentId = typeof obj.payment_intent === 'string' ? obj.payment_intent
    : typeof obj.id === 'string' && obj.id.startsWith('pi_') ? obj.id : null;
  let status: PaymentStatus | null = null;
  switch (event?.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (obj.payment_status === 'paid') status = 'paid';
      break;
    case 'checkout.session.async_payment_failed': status = 'failed'; break;
    case 'checkout.session.expired': status = 'expired'; break;
    case 'charge.refunded': status = 'refunded'; break;
    default: break;
  }
  return { paymentId, sessionId, paymentIntentId, status };
}
