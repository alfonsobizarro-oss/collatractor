# Stripe — La Colla del Tractor

Pasarela para **cuotas de socio** y **tienda Merchan** con Stripe Checkout.
Ya está implementada y publicada; solo falta conectar la cuenta Stripe que
ya usabais. **Sin claves no se cobra nada** y la app sigue con pago manual.

## Cómo funciona

1. El socio toca «Pagar cuota con Stripe» (carnet/fiestas) o «Pagar con
   Stripe» (tienda / mis pedidos).
2. La Edge Function `colla-api` crea la sesión Checkout en servidor con el
   precio del servidor (cuota de administración o total del pedido) y
   redirige a la página segura de Stripe. La app nunca ve la tarjeta.
3. Stripe avisa al webhook `colla-stripe-webhook`, que verifica la firma
   HMAC y solo entonces marca cuota/pedido como **pagado**.
4. Al volver a la app, el servidor vuelve a verificar la sesión contra la
   API de Stripe; la URL de vuelta por sí sola nunca marca pagado.
5. Cada intento queda en `ct_payments` (pendiente/pagado/fallido/
   caducado/reembolsado) y cada evento en `ct_stripe_events`
   (idempotente: reintentos de Stripe no duplican).

Métodos de pago: los que tenga activados vuestra cuenta Stripe para España
(tarjeta y, si está activado en Stripe → Configuración → Métodos de pago,
Bizum). No hay que tocar código para activarlos.

## Conectar vuestra cuenta Stripe (paso exacto, ~5 minutos)

Nunca pegues claves en el chat, en la app ni en el repo. Van solo en
Supabase como *secrets*.

### 1. Clave secreta en Supabase

1. Entra en https://dashboard.stripe.com con la cuenta de la colla.
2. Desarrolladores → Claves API → copia la **clave secreta**
   (`sk_live_…`; para probar antes, activa «Modo de prueba» y usa
   `sk_test_…`).
3. Entra en https://supabase.com/dashboard/project/doflheuzxanyeetiwwwg
   (proyecto **Colla-Tractores**).
4. Edge Functions → Secrets → añade:
   - `STRIPE_SECRET_KEY` = la clave secreta de Stripe.
   - `COLLA_APP_URL` = `https://app.lacolladeltractor.com`
     (opcional; ya es el valor por defecto).

### 2. Webhook en Stripe

1. En Stripe: Desarrolladores → Webhooks → Añadir endpoint.
2. URL del endpoint:

   ```
   https://doflheuzxanyeetiwwwg.supabase.co/functions/v1/colla-stripe-webhook
   ```

3. Eventos a escuchar:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `charge.refunded`
4. Crea el endpoint, pulsa «Revelar» en el secreto de firma
   (`whsec_…`) y añádelo en Supabase → Edge Functions → Secrets como
   `STRIPE_WEBHOOK_SECRET`.

Ojo: el secreto del webhook de **prueba** y el de **producción** son
distintos; si pruebas con `sk_test_…`, crea también el webhook en modo de
prueba y usa su `whsec_…`, y al pasar a real cambia los dos secrets.

### 3. Comprobar

1. Abre https://app.lacolladeltractor.com → Admin: deben salir
   «Stripe conectado» y «Webhook conectado».
2. En modo de prueba, paga una cuota con la tarjeta de prueba
   `4242 4242 4242 4242`, fecha futura y CVC cualquiera. La cuota debe
   pasar a «pagada» sola.
3. Pasa los secrets a claves reales (`sk_live_…` + webhook real) y haz un
   pago real pequeño (p. ej. un vaso de 1,50 €) para confirmar.

## Reembolsos

Se hacen desde el panel de Stripe. El evento `charge.refunded` devuelve la
cuota/pedido a pendiente de pago automáticamente.

## Seguridad

- Precios siempre del servidor; el navegador no puede cambiar importes.
- Firma del webhook verificada sobre el cuerpo crudo con tolerancia de
  5 minutos; eventos repetidos no se reaplican.
- `ct_payments`/`ct_stripe_events` con RLS cerrado: solo Edge Functions.
- La clave secreta vive solo en Supabase Secrets; rotarla en Stripe exige
  actualizar el secret en Supabase.
