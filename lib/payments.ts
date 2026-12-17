// Arquitectura de pagos preparada, SIN cobrar todavía.
// Los pedidos nacen en `pending_payment`. Cuando administración decida:
//  - Stripe: crear Checkout Session en la Edge Function (secret
//    STRIPE_SECRET_KEY) y marcar `paid` solo desde webhook verificado
//    (STRIPE_WEBHOOK_SECRET) en una función `colla-stripe-webhook`.
//  - Bizum: vía pasarela bancaria/Redsys o Bizum para empresas; guardar la
//    referencia en ct_orders.payment_ref y confirmar igual por webhook o
//    manualmente en administración.
// Nunca se piden ni se guardan claves en el cliente ni en el repo.
export type PaymentProvider = 'manual' | 'stripe' | 'bizum';
export const PAYMENT_PROVIDERS: { id: PaymentProvider; enabled: boolean }[] = [
  { id: 'manual', enabled: true },   // pago en mano / transferencia, confirmado en admin
  { id: 'stripe', enabled: false },  // pendiente de claves
  { id: 'bizum', enabled: false },   // pendiente de alta Bizum empresas
];
