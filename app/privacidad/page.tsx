import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Política de privacidad · La Colla del Tractor',
  description: 'Política de privacidad de la app de La Colla del Tractor de Lliçà de Vall.',
};

const s = {
  page: { minHeight: '100vh', background: '#14100c', color: '#fff7ed', fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', padding: '32px 18px 56px' } as const,
  wrap: { maxWidth: 760, margin: '0 auto' } as const,
  head: { textAlign: 'center' as const, marginBottom: 28 },
  logo: { width: 130, height: 130, objectFit: 'contain' as const, borderRadius: 24, background: '#000', border: '3px solid #f97316' },
  h1: { fontSize: 32, lineHeight: 1.15, margin: '18px 0 8px', color: '#fb923c' },
  sub: { color: '#fed7aa', margin: 0 },
  card: { background: '#1f1710', border: '1px solid #7c2d12', borderRadius: 18, padding: '22px 24px', marginBottom: 16, lineHeight: 1.65 },
  h2: { fontSize: 20, margin: '0 0 10px', color: '#fdba74' },
  p: { margin: '0 0 10px' },
  ul: { margin: '0 0 10px', paddingLeft: 22 },
  a: { color: '#fb923c' },
  foot: { textAlign: 'center' as const, color: '#d6c7b8', marginTop: 26, fontSize: 14 },
};

export default function PrivacidadPage() {
  return (
    <main style={s.page}>
      <div style={s.wrap}>
        <header style={s.head}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Logo de La Colla del Tractor" style={s.logo} />
          <h1 style={s.h1}>Política de privacidad</h1>
          <p style={s.sub}>App de La Colla del Tractor · Lliçà de Vall · desde 2009</p>
        </header>

        <section style={s.card}>
          <h2 style={s.h2}>Qué es esta app</h2>
          <p style={s.p}>
            Esta es la aplicación de <strong>La Colla del Tractor</strong>, la colla de Lliçà de Vall.
            Sirve para gestionar los socios de la colla y sus fiestas: registro de socios, carnet digital
            con código QR, cuotas, programa y turnos de fiestas, competiciones, galería y tienda de la colla.
          </p>
        </section>

        <section style={s.card}>
          <h2 style={s.h2}>Datos que tratamos</h2>
          <ul style={s.ul}>
            <li>Datos de la cuenta: correo electrónico y contraseña (guardada de forma cifrada por el proveedor de autenticación, nunca en texto plano).</li>
            <li>Nombre y apellidos del socio.</li>
            <li>DNI, solo para la administración de la colla; no se muestra a otros socios ni en el carnet.</li>
            <li>Fecha de nacimiento, para el control de edad en las fiestas (por ejemplo, bebidas con alcohol solo para mayores de 18 años).</li>
            <li>Cuota de socio elegida y su estado de pago.</li>
            <li>Carnet digital con código QR, que contiene un identificador firmado sin datos personales sensibles.</li>
          </ul>
          <p style={s.p}>No vendemos tus datos ni los usamos para publicidad.</p>
        </section>

        <section style={s.card}>
          <h2 style={s.h2}>Para qué usamos tus datos</h2>
          <p style={s.p}>
            Únicamente para la gestión interna de la colla: dar de alta y administrar socios, emitir el
            carnet QR, controlar el acceso y las cuotas en las fiestas, organizar turnos y competiciones
            y gestionar pedidos de la tienda de la colla.
          </p>
        </section>

        <section style={s.card}>
          <h2 style={s.h2}>Acceso con Google</h2>
          <p style={s.p}>
            Si eliges registrarte o iniciar sesión con tu cuenta de Google, solo recibimos tu
            <strong> nombre y tu correo electrónico</strong> para crear tu cuenta en la app. No accedemos
            a tu correo, tus contactos, tus archivos ni a ningún otro dato de tu cuenta de Google.
          </p>
          <p style={s.p}>
            Las cuentas nuevas quedan <strong>pendientes de aprobación</strong> por la administración de
            la colla (Alfonso): hasta que se aprueban, no tienen acceso a las funciones de socio.
          </p>
        </section>

        <section style={s.card}>
          <h2 style={s.h2}>Cuánto tiempo conservamos los datos</h2>
          <p style={s.p}>
            Conservamos tus datos mientras seas socio de la colla o mientras tu cuenta esté activa.
            Si dejas de ser socio o nos pides la baja, eliminaremos tus datos personales, salvo los que
            debamos conservar por obligaciones legales o de contabilidad interna de la colla.
          </p>
        </section>

        <section style={s.card}>
          <h2 style={s.h2}>Tus derechos</h2>
          <p style={s.p}>
            Puedes pedir en cualquier momento acceder a tus datos, corregirlos, eliminarlos, limitar u
            oponerte a su tratamiento y retirar tu consentimiento. También puedes reclamar ante la
            Agencia Española de Protección de Datos si consideras que no hemos atendido tu petición.
          </p>
        </section>

        <section style={s.card}>
          <h2 style={s.h2}>Contacto</h2>
          <p style={s.p}>
            Para cualquier duda sobre privacidad o para ejercer tus derechos, contacta con la
            administración de la colla a través de la propia app (sección de contacto) o en persona con
            la junta de La Colla del Tractor. Más información de la colla en{' '}
            <a href="https://lacolladeltractor.com" style={s.a}>lacolladeltractor.com</a>.
          </p>
        </section>

        <p style={s.foot}>
          Última actualización: 27 de diciembre de 2026 ·{' '}
          <a href="/" style={s.a}>Volver a la app</a>
        </p>
      </div>
    </main>
  );
}
