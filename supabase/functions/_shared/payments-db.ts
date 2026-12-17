// Aplicar el resultado de un pago Stripe a cuota/pedido.
// Lo usan el webhook firmado y la verificación servidor al volver de
// Checkout. Idempotente: un pago ya 'paid' no se reaplica.
import type { PaymentStatus } from './stripe.ts';

export async function applyPaymentStatus(
  db: any, payment: any, status: PaymentStatus,
  refs: { sessionId?: string | null; paymentIntentId?: string | null } = {},
): Promise<boolean> {
  if (!payment || payment.status === status) return false;
  if (payment.status === 'paid' && status !== 'refunded') return false;
  const now = new Date().toISOString();
  const update: Record<string, unknown> = { status, updated_at: now };
  if (refs.sessionId) update.stripe_checkout_session_id = refs.sessionId;
  if (refs.paymentIntentId) update.stripe_payment_intent_id = refs.paymentIntentId;
  if (status === 'paid') update.paid_at = now;
  const { data: changed, error } = await db.from('ct_payments')
    .update(update).eq('id', payment.id).neq('status', status).select('*').maybeSingle();
  if (error) throw error;
  if (!changed) return false;

  if (status === 'paid') {
    if (payment.kind === 'quota') {
      // Solo si la cuota elegida/año siguen siendo los del pago.
      await db.from('ct_profiles')
        .update({ quota_status: 'paid', quota_year: payment.quota_year })
        .eq('id', payment.user_id).eq('quota_tier', payment.tier);
    } else if (payment.kind === 'order' && payment.order_id) {
      await db.from('ct_orders').update({
        status: 'paid', payment_provider: 'stripe',
        payment_ref: refs.sessionId || payment.stripe_checkout_session_id || '',
        paid_at: now,
      }).eq('id', payment.order_id).eq('status', 'pending_payment');
    }
  }
  if (status === 'refunded') {
    if (payment.kind === 'quota') {
      await db.from('ct_profiles').update({ quota_status: 'pending' })
        .eq('id', payment.user_id).eq('quota_tier', payment.tier)
        .eq('quota_year', payment.quota_year);
    } else if (payment.kind === 'order' && payment.order_id) {
      await db.from('ct_orders').update({ status: 'pending_payment', paid_at: null })
        .eq('id', payment.order_id).eq('status', 'paid');
    }
  }
  await db.from('ct_audit').insert({
    actor_id: null, action: `stripe.${status}`,
    detail: { paymentId: payment.id, kind: payment.kind, orderId: payment.order_id, amountCents: payment.amount_cents },
  });
  return true;
}
