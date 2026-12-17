// Webhook Stripe de La Colla del Tractor.
// Endpoint: https://<proyecto>.supabase.co/functions/v1/colla-stripe-webhook
// Secrets (Supabase → Edge Functions → Secrets, nunca en el repo/chat):
//   STRIPE_WEBHOOK_SECRET  secreto de firma whsec_… del endpoint en Stripe
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY son automáticas.
// verify_jwt=false en config.toml: Stripe no manda JWT; manda firma HMAC,
// que se verifica aquí sobre el cuerpo crudo antes de tocar nada.
import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { decideStripeEvent, verifyStripeSignature } from '../_shared/stripe.ts';
import { applyPaymentStatus } from '../_shared/payments-db.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!secret) return Response.json({ error: 'Stripe webhook no configurado' }, { status: 503 });
  const rawBody = await req.text();
  const valid = await verifyStripeSignature(rawBody, req.headers.get('stripe-signature'), secret);
  if (!valid) return Response.json({ error: 'Firma no válida' }, { status: 400 });

  let event: any;
  try { event = JSON.parse(rawBody); } catch { return Response.json({ error: 'JSON no válido' }, { status: 400 }); }
  if (!event?.id || !event?.type) return Response.json({ error: 'Evento no válido' }, { status: 400 });

  const decision = decideStripeEvent(event);
  try {
    // Idempotencia: si el evento ya se procesó, 200 sin reaplicar.
    const { data: seen } = await db.from('ct_stripe_events').select('event_id').eq('event_id', event.id).maybeSingle();
    if (seen) return Response.json({ received: true, duplicate: true });

    let payment: any = null;
    if (decision.paymentId) {
      ({ data: payment } = await db.from('ct_payments').select('*').eq('id', decision.paymentId).maybeSingle());
    }
    if (!payment && decision.sessionId) {
      ({ data: payment } = await db.from('ct_payments').select('*')
        .eq('stripe_checkout_session_id', decision.sessionId).maybeSingle());
    }
    if (!payment && decision.paymentIntentId) {
      ({ data: payment } = await db.from('ct_payments').select('*')
        .eq('stripe_payment_intent_id', decision.paymentIntentId).maybeSingle());
    }

    if (payment && decision.status) {
      // Importe/moneda deben cuadrar con lo que el servidor creó.
      const obj = event.data?.object || {};
      const amount = obj.amount_total ?? obj.amount ?? obj.amount_refunded;
      if (decision.status === 'paid' && Number.isInteger(amount) && amount !== payment.amount_cents) {
        console.error('stripe amount mismatch', payment.id);
        return Response.json({ error: 'Importe no coincide' }, { status: 400 });
      }
      await applyPaymentStatus(db, payment, decision.status, {
        sessionId: decision.sessionId, paymentIntentId: decision.paymentIntentId,
      });
    }
    await db.from('ct_stripe_events').insert({
      event_id: event.id, type: event.type, payment_id: payment?.id || null,
    });
    return Response.json({ received: true });
  } catch (error) {
    console.error('colla-stripe-webhook failed', error instanceof Error ? error.message : 'unknown');
    // 500 = Stripe reintentará; la idempotencia evita duplicados.
    return Response.json({ error: 'Error procesando evento' }, { status: 500 });
  }
});
