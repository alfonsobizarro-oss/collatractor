import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config';
let client: ReturnType<typeof createClient> | undefined;
export function supabase() {
  // Sin navigator.locks: en Safari iOS / navegadores in-app el lock de Auth
  // puede quedarse colgado y la app no pasa de la pantalla de carga.
  return client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { flowType: 'pkce', lock: async (_name, _timeout, fn) => fn() },
  });
}
// Todas las acciones de datos pasan por la Edge Function colla-api con el
// JWT de sesión; el servidor valida rol en cada acción.
export async function collaApi(body: Record<string, unknown>): Promise<any> {
  const { data: { session } } = await supabase().auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/colla-api`, {
    method: 'POST', cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session?.access_token || SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Error de conexión con el servidor.');
  return data;
}
