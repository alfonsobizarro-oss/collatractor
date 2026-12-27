# Acceso con Google y Apple — La Colla del Tractor

La app ya está preparada: los botones «Continuar con Google» / «Continuar con
Apple» (en catalán «Continua amb Google/Apple») aparecen solos en la pantalla
de acceso en cuanto el proveedor se activa en Supabase. No hace falta volver a
publicar la app. Mientras estén desactivados no se ve ningún botón y el acceso
con correo y contraseña sigue igual.

**Nunca pegues secretos** (Client Secret de Google, clave `.p8` de Apple) en el
chat, en el repo ni en capturas: van directamente de la consola del proveedor
al panel de Supabase.

Proyecto Supabase: «Colla-Tractores» (`doflheuzxanyeetiwwwg`).
URL de retorno (callback) para ambos proveedores:

```
https://doflheuzxanyeetiwwwg.supabase.co/auth/v1/callback
```

## 1. URL Configuration en Supabase (hacer primero)

Supabase → proyecto Colla-Tractores → Authentication → URL Configuration:

- **Site URL:** `https://app.lacolladeltractor.com`
- **Redirect URLs:** añadir
  - `https://app.lacolladeltractor.com/**`
  - (opcional, para pruebas locales) `http://localhost:5174/**`

## 2. Google

1. Google Cloud Console (console.cloud.google.com) → crea o elige un proyecto.
2. APIs y servicios → Pantalla de consentimiento OAuth: tipo **Externo**,
   nombre de la app «La Colla del Tractor», correo de asistencia y de contacto.
   Publica la pantalla (estado «En producción») para que pueda entrar cualquiera.
3. APIs y servicios → Credenciales → Crear credenciales → ID de cliente de
   OAuth → tipo **Aplicación web**:
   - Orígenes autorizados de JavaScript: `https://app.lacolladeltractor.com`
   - URI de redirección autorizados:
     `https://doflheuzxanyeetiwwwg.supabase.co/auth/v1/callback`
4. Copia el **Client ID** y el **Client Secret**.
5. Supabase → Authentication → Providers → **Google**: actívalo, pega Client ID
   y Client Secret, guarda.
6. Recarga https://app.lacolladeltractor.com/ : debe aparecer «Continua amb
   Google». Prueba con una cuenta tuya y comprueba que caes en «Alta pendent
   d'aprovació» (o en tu cuenta si el correo ya era socio, ver vinculación).

## 3. Apple (requiere cuenta Apple Developer de pago, 99 USD/año)

1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers →
   crea un **App ID** (p. ej. `com.lacolladeltractor.app`) con la capacidad
   «Sign in with Apple» activada.
2. Identifiers → crea un **Services ID** (p. ej. `com.lacolladeltractor.web`),
   actívale «Sign in with Apple» y configúralo:
   - Primary App ID: el App ID anterior.
   - Domains and Subdomains: `doflheuzxanyeetiwwwg.supabase.co`
   - Return URLs: `https://doflheuzxanyeetiwwwg.supabase.co/auth/v1/callback`
3. Keys → crea una clave con «Sign in with Apple», descarga el archivo `.p8`
   (solo se puede descargar una vez) y apunta el **Key ID** y tu **Team ID**
   (visible en Membership).
4. Supabase → Authentication → Providers → **Apple**: actívalo y rellena:
   - Client IDs: el Services ID (`com.lacolladeltractor.web`)
   - Secret Key: el contenido del `.p8` (Supabase genera el JWT; si tu panel
     pide Team ID y Key ID, ponlos también).
5. Recarga la app: debe aparecer «Continua amb Apple». Ojo: Apple solo da el
   nombre la primera vez y puede dar un correo privado `@privaterelay.appleid.com`
   si el socio oculta el suyo; en ese caso administración lo verá así en el alta.

## Cómo funciona el alta (igual que con correo)

- Quien entra con Google/Apple por primera vez crea su perfil en estado
  **pending** (pendiente), rol usuario. Sin aprobación de administración no
  hay carnet QR ni tienda: solo ve la pantalla de alta pendiente.
- En esa pantalla completa sus datos de socio (nombre, DNI, fecha de
  nacimiento, teléfono, cuota, talla) para que administración apruebe con el
  alta completa. El nombre se rellena solo desde Google (`full_name`).
- **Vinculación por correo:** si el correo de Google/Apple coincide con el de
  una cuenta ya existente y está verificado, Supabase vincula el acceso a esa
  misma cuenta (no crea un socio duplicado). Si el correo es distinto, será un
  alta nueva pendiente de aprobación.
- Administración aprueba como siempre desde el panel de socios.

## Si algo falla

- No aparece el botón: el proveedor sigue desactivado en Supabase → Providers,
  o la app no puede leer `auth/v1/settings`. Revisa que guardaste el cambio.
- `redirect_uri_mismatch` en Google: la URI de redirección de la credencial no
  es exactamente la callback de arriba.
- Vuelve a la app con error: la app muestra un mensaje y limpia la URL; prueba
  de nuevo o entra con correo y contraseña.
