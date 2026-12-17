// Pasarela de pago: Stripe Checkout creado en servidor (Edge Function
// colla-api) y confirmado solo por webhook firmado
// (colla-stripe-webhook) o verificación servidor contra la API de Stripe.
// Claves SOLO como secrets de Supabase: STRIPE_SECRET_KEY y
// STRIPE_WEBHOOK_SECRET. Nunca en cliente, repo ni chat. Ver docs/STRIPE.md.
// Sin clave, la app sigue con pago manual confirmado en administración.
export type PaymentProvider = 'manual' | 'stripe' | 'bizum';
export const PAYMENT_PROVIDERS: { id: PaymentProvider; enabled: boolean }[] = [
  { id: 'manual', enabled: true },
  { id: 'stripe', enabled: true }, // activo cuando STRIPE_SECRET_KEY existe en Supabase
  { id: 'bizum', enabled: false }, // vía Stripe si la cuenta lo tiene activado
];
