# La Colla del Tractor — app v1

App independiente de **La Colla del Tractor** (Lliçà de Vall, desde el 2009,
la colla naranja), reutilizando los patrones de Staff Taximés (Next/vinext,
Supabase Auth + Edge Function, PWA, ES/CA, botones grandes móvil primero)
pero con proyecto, datos y marca totalmente separados. Sin datos ni marca
de Taximés.

Web actual: https://lacolladeltractor.com (Inici, Galería, Merchan,
Contacte). El nombre es configurable (`NEXT_PUBLIC_APP_NAME` y en
administración).

## Qué incluye la v1

- **Registro de socios** con sus datos: nombre completo, DNI, fecha de
  nacimiento, email, teléfono, cuota, talla de camiseta técnica (S/M/L/XL)
  y confirmación +18 para cuotas con alcohol. Alta pendiente de aprobación
  por administración. El DNI es dato sensible: solo lo ve
  admin/superadministrador, nunca va en el QR ni en la metadata de Auth.
- **Roles validados en servidor**: superadministrador (Alfonso),
  administradores, editores (puerta/fiestas/productos/pedidos/escaneos) y
  usuarios normales. Un admin solo asigna editor/usuario; el último
  superadministrador no puede ser degradado.
- **Cuotas reales actuales**, editables en administración:
  Soci 1 básico 10 € · Soci 2 socio+pack merch 20 € (camiseta técnica logo
  2026, vaso, cuelgavaso) · Soci 3 socio+alcohol +18 50 € · Soci 4 completa
  pack+alcohol 60 €. La cuota con alcohol exige mayoría de edad calculada
  de la fecha de nacimiento + confirmación.
- **Carnet digital con QR** naranja/negro: nivel de cuota, estado de pago y
  marca +18. El QR es un token opaco firmado (HMAC-SHA256) validado en
  servidor; no contiene datos personales en claro. Renovable (invalida el
  anterior) si se pierde el móvil.
- **Calendario de fiestas** editable en administración (la web actual no
  publica fechas): inscripción por socio, bebidas/alcohol incluidos por
  fiesta según cuota, suplemento opcional.
- **Validación en puerta** por admin/editor (cámara con BarcodeDetector o
  código pegado): entrada, bebida, alcohol y **entrega de pack** (con la
  talla del socio). Anti-reutilización: un acceso por fiesta, bebidas según
  cuota, un pack por socio y temporada; índices únicos parciales en SQL
  refuerzan acceso y pack ante escaneos simultáneos; cada escaneo (también
  los rechazados) queda registrado y visible en administración.
- **Tienda Merchan** con catálogo real (Camiseta 2026 tractopiedra 11 €,
  Camiseta algodón colla 11 €, Camiseta Junior old school 8 €, Camiseta old
  school técnica 10 €, Sudadera old school naranja 25 €, Pañuelo 6 €,
  Cuelgavaso 1,50 €, Vaso 1,50 €), tallas, stock opcional (reserva al
  pedir, devolución al cancelar), carrito y pedidos `pending_payment`.
  Arquitectura preparada para Stripe/Bizum (`lib/payments.ts`,
  `payment_provider`/`payment_ref`) sin cobrar ni pedir claves todavía.
- **Galería**: 89 fotos públicas de lacolladeltractor.com/galeria
  descargadas a `public/galeria/` (máx. 1200 px, JPEG q80, ~13 MB),
  agrupadas por fecha del nombre de archivo (17/20/22 octubre 2025) con
  visor. Sin vídeos en la página actual. Regenerable con
  `python3 scripts/download-gallery.py`. Administración puede añadir más
  fotos por URL.
- **Inici / Contacte** con los textos de la web («La millor colla de Lliçà
  de Vall, desde el 2009», «Vols formar part…? Apúntat», colla naranja,
  mascota esqueleto), logo engranaje naranja/negro y tractor oficiales.
- **PWA instalable** (manifest + service worker que solo cachea el shell
  público, nunca datos), **CA/ES**, diseño naranja/negro/tierra.

## Modo demo local

Sin variables de Supabase, la app arranca en **modo demo** con datos de
ejemplo en el navegador y selector de rol para probar superadmin, editor,
socio y alta pendiente. Las reglas son las mismas que en servidor
(`supabase/functions/_shared/domain.ts`).

```bash
npm install
npm run dev        # http://localhost:5174 (modo demo)
npm test           # tests de roles, QR, cuotas, +18, pack, pedidos, setup
npm run typecheck
npm run build      # vinext build + config Cloudflare en dist/
```

## Despliegue (cuando infraestructura cree el proyecto)

No hay repo GitHub ni proyecto Supabase creados todavía: eso va en paralelo.
Pasos:

1. **Supabase** (proyecto nuevo y separado):
   - Aplicar `supabase/migrations/20261217000000_init.sql` (o
     `supabase/schema.sql`, mismo contenido). Crea tablas `ct_*` con RLS
     activado y sin permisos para `anon`/`authenticated`: todo pasa por la
     Edge Function con `service_role`, que valida sesión y rol en cada
     acción (patrón Staff Taximés).
   - Auth: activar email+contraseña con confirmación por código.
   - Desplegar la Edge Function `supabase/functions/colla-api`
     (`supabase functions deploy colla-api`).
   - Secrets de la función (`supabase secrets set …`, nunca en el repo):
     - `COLLA_QR_SECRET` — secreto largo aleatorio para firmar los QR.
     - `COLLA_SUPERADMIN_EMAIL` — email de Alfonso (primer superadmin), **o**
     - `COLLA_SETUP_CODE_SHA256` — SHA-256 de un código de un solo uso
       generado en el despliegue. El reclamo solo funciona mientras no
       exista ningún superadministrador; después queda consumido.
     - (`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` son automáticas.)
2. **Frontend** (Cloudflare Workers, como Staff Taximés): build con
   variables públicas `NEXT_PUBLIC_SUPABASE_URL` y
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable) y desplegar
   `dist/server/cloudflare-wrangler.json` con wrangler. Con esas variables
   desaparece el modo demo.
3. **Primer superadministrador**: Alfonso se registra con su email, confirma
   el correo y, en la pantalla de alta pendiente, pulsa «Reclamar
   administración inicial» (con el código de un solo uso si se usó esa vía;
   si se configuró su email, sin código). Desde ahí aprueba altas, marca
   cuotas pagadas y asigna roles.
4. **Pagos** (fase posterior): crear cuenta Stripe y/o Bizum empresas,
   guardar claves como secrets de la Edge Function, crear sesión de pago al
   crear el pedido y marcar `paid` solo desde webhook verificado. Hasta
   entonces los pedidos quedan `pending_payment` y administración confirma
   el pago manualmente.

## Estructura

```
app/            layout, auth-gate (login/registro ES-CA), workspace (secciones)
lib/            config, dominio (re-export), cliente Supabase, demo, pagos, galería
supabase/
  migrations/   esquema SQL ct_* con RLS server-only + catálogo real
  schema.sql    mismo esquema para aplicar de una vez
  functions/
    colla-api/  Edge Function: auth, roles, QR, escaneos, pedidos, admin
    _shared/    domain.ts: reglas puras compartidas cliente/servidor/tests
public/         logo, tractor, mascota, iconos PWA, manifest, sw, galeria/
scripts/        prepare-cloudflare, download-gallery
tests/          node --test sobre domain.ts
```

## Pendiente / decisiones

- Crear proyecto Supabase + repo GitHub + despliegue (infraestructura).
- Confirmar stock real por artículo/talla y si el pack se entrega una vez
  por temporada (así está implementado) y bebidas incluidas por fiesta
  (defecto 4 + 2 alcohol, editable).
- Fechas reales de fiestas para el calendario; email/teléfono de contacto
  reales (la web muestra un correo de ejemplo).
- Pagos Stripe/Bizum cuando haya claves; subida de fotos a Storage;
  notificaciones push.
