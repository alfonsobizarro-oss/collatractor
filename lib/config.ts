// Nombre y marca configurables (también editables en administración →
// ct_settings.app). Valores por defecto: la colla real.
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'La Colla del Tractor';
export const APP_TOWN = 'Lliçà de Vall';
export const APP_SINCE = 2009;
export const APP_WEB = 'https://lacolladeltractor.com';
// Supabase PROPIO de la colla (proyecto separado). Sin estas variables la
// app funciona en modo demo local; con ellas, Auth + Edge Function colla-api.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
export const DEMO_MODE = !SUPABASE_URL || !SUPABASE_ANON_KEY;
