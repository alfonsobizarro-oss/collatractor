-- Idempotente: esta migración ya se aplicó a mano en Colla-Tractores antes
-- de conectar el despliegue GitHub de Supabase; reejecutarla no debe fallar
-- ni duplicar datos semilla.
-- La Colla del Tractor — esquema inicial (proyecto Supabase PROPIO, separado
-- de cualquier otro). Patrón server-only como Staff Taximés: RLS activado en
-- todas las tablas y sin permisos para anon/authenticated; el navegador nunca
-- lee ni escribe estas tablas. Todo pasa por la Edge Function `colla-api`,
-- que usa service_role y valida sesión + rol en servidor en cada acción.
-- Por eso no hay políticas permisivas: la política efectiva es "denegar todo"
-- a los roles de navegador y autorizar en la Edge Function.

create extension if not exists pgcrypto;

-- Perfiles: 1 fila por usuario de Supabase Auth.
create table if not exists public.ct_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  phone text not null default '',
  -- DNI: dato sensible. Solo lo devuelve la Edge Function a admin/superadmin;
  -- nunca va en el QR ni en respuestas a editores/usuarios.
  dni text not null default '',
  birth_date date,
  shirt_size text not null default '' check (shirt_size in ('','S','M','L','XL')),
  adult_confirmed boolean not null default false,
  quota_tier text not null default 'soci1' check (quota_tier in ('soci1','soci2','soci3','soci4')),
  quota_status text not null default 'pending' check (quota_status in ('pending','paid')),
  quota_year integer,
  member_no bigint generated always as identity unique,
  role text not null default 'user' check (role in ('superadmin','admin','editor','user')),
  status text not null default 'pending' check (status in ('pending','active','blocked')),
  qr_version integer not null default 1 check (qr_version >= 1),
  created_at timestamptz not null default now()
);

-- Ajustes editables en administración (nombre, cuotas por defecto, contacto…).
create table if not exists public.ct_settings (
  key text primary key,
  value jsonb not null
);
insert into public.ct_settings(key, value) values
  ('app', '{"name":"La Colla del Tractor","town":"Lliçà de Vall","since":2009,"tagline_es":"La mejor colla de Lliçà de Vall","tagline_ca":"La millor colla de Lliçà de Vall"}'),
  -- Cuotas reales actuales (céntimos), editables en administración:
  -- Soci 1 básico 10 € · Soci 2 +pack merch 20 € · Soci 3 +alcohol +18 50 €
  -- Soci 4 completa pack+alcohol 60 €.
  ('default_quotas', '{"soci1":1000,"soci2":2000,"soci3":5000,"soci4":6000,"drinks_included":4,"alcohol_included":2}'),
  ('contact', '{"email":"","phone":"","address":"Lliçà de Vall","notes":""}')
on conflict (key) do nothing;

-- Calendario de fiestas editable (la web actual no publica fechas).
-- Bebidas/alcohol incluidos por fiesta según cuota del socio.
create table if not exists public.ct_parties (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  starts_at timestamptz not null,
  place text not null default '',
  extra_price_cents integer not null default 0 check (extra_price_cents >= 0),
  drinks_included integer not null default 4 check (drinks_included >= 0),
  alcohol_included integer not null default 2 check (alcohol_included >= 0),
  active boolean not null default true,
  created_by uuid references public.ct_profiles(id),
  created_at timestamptz not null default now()
);

-- Inscripción de un usuario a una fiesta con su cuota elegida.
create table if not exists public.ct_party_registrations (
  id uuid primary key default gen_random_uuid(),
  party_id uuid not null references public.ct_parties(id) on delete cascade,
  user_id uuid not null references public.ct_profiles(id) on delete cascade,
  tier text not null check (tier in ('soci1','soci2','soci3','soci4')),
  price_cents integer not null default 0 check (price_cents >= 0),
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','free')),
  created_at timestamptz not null default now(),
  unique (party_id, user_id)
);

-- Registro de escaneos en puerta (auditoría completa, también los rechazados).
create table if not exists public.ct_scans (
  id uuid primary key default gen_random_uuid(),
  party_id uuid not null references public.ct_parties(id) on delete cascade,
  user_id uuid references public.ct_profiles(id) on delete set null,
  scanned_by uuid references public.ct_profiles(id) on delete set null,
  kind text not null check (kind in ('entry','drink','alcohol','pack')),
  season integer not null default extract(year from now())::integer,
  result text not null check (result in ('ok','already_entered','not_registered','no_drinks_left','no_alcohol_left','not_entered_yet','invalid_qr','inactive_user','no_pack_in_tier','pack_already_delivered')),
  created_at timestamptz not null default now()
);
-- Anti-reutilización reforzada en base de datos: un solo acceso válido por
-- usuario y fiesta, aunque dos móviles escaneen a la vez.
create unique index if not exists ct_scans_one_entry_idx
  on public.ct_scans(party_id, user_id)
  where kind = 'entry' and result = 'ok';
-- Pack merch sin duplicados: una entrega válida por socio y temporada.
create unique index if not exists ct_scans_one_pack_idx
  on public.ct_scans(user_id, season)
  where kind = 'pack' and result = 'ok';
create index if not exists ct_scans_party_idx on public.ct_scans(party_id, created_at desc);

-- Tienda de merchandising (Merchan). is_example marca artículos de ejemplo.
create table if not exists public.ct_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  price_cents integer not null default 0 check (price_cents >= 0),
  sizes text[] not null default '{}',
  stock integer check (stock is null or stock >= 0), -- null = sin control de stock
  image_url text not null default '',
  active boolean not null default true,
  is_example boolean not null default false,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

-- Pedidos: nacen en pending_payment. Arquitectura preparada para Stripe/Bizum
-- (payment_provider/payment_ref) sin cobrar todavía.
create table if not exists public.ct_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.ct_profiles(id) on delete cascade,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','paid','preparing','delivered','cancelled')),
  total_cents integer not null check (total_cents >= 0),
  payment_provider text not null default 'manual' check (payment_provider in ('manual','stripe','bizum')),
  payment_ref text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.ct_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ct_orders(id) on delete cascade,
  product_id uuid references public.ct_products(id) on delete set null,
  name text not null,
  size text not null default '',
  qty integer not null check (qty between 1 and 20),
  unit_cents integer not null check (unit_cents >= 0)
);
create index if not exists ct_orders_user_idx on public.ct_orders(user_id, created_at desc);

-- Galería (fotos enlazadas; subida de archivos = fase posterior con Storage).
create table if not exists public.ct_gallery (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  image_url text not null,
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Auditoría de acciones de administración.
create table if not exists public.ct_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references public.ct_profiles(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- RLS: denegar todo a navegador; solo service_role (Edge Function).
alter table public.ct_profiles enable row level security;
alter table public.ct_settings enable row level security;
alter table public.ct_parties enable row level security;
alter table public.ct_party_registrations enable row level security;
alter table public.ct_scans enable row level security;
alter table public.ct_products enable row level security;
alter table public.ct_orders enable row level security;
alter table public.ct_order_items enable row level security;
alter table public.ct_gallery enable row level security;
alter table public.ct_audit enable row level security;

revoke all on public.ct_profiles, public.ct_settings, public.ct_parties,
  public.ct_party_registrations, public.ct_scans, public.ct_products,
  public.ct_orders, public.ct_order_items, public.ct_gallery, public.ct_audit
  from anon, authenticated;
grant all on public.ct_profiles, public.ct_settings, public.ct_parties,
  public.ct_party_registrations, public.ct_scans, public.ct_products,
  public.ct_orders, public.ct_order_items, public.ct_gallery, public.ct_audit
  to service_role;

-- Catálogo real de la tienda Merchan actual (precios verificados 2026-12-17).
-- Tallas/stock editables en administración; stock null = sin control.
insert into public.ct_products(name, description, price_cents, sizes, stock, is_example, sort)
select v.name, v.description, v.price_cents, v.sizes, v.stock, v.is_example, v.sort
from (values
  ('Camiseta 2026 tractopiedra', 'Camiseta técnica logo 2026 (la del pack Soci 2/4).', 1100, '{S,M,L,XL}'::text[], null::integer, false, 1),
  ('Camiseta algodón colla', '', 1100, '{S,M,L,XL}'::text[], null::integer, false, 2),
  ('Camiseta Junior old school', '', 800, '{S,M,L}'::text[], null::integer, false, 3),
  ('Camiseta old school técnica', '', 1000, '{S,M,L,XL}'::text[], null::integer, false, 4),
  ('Sudadera old school naranja', '', 2500, '{S,M,L,XL}'::text[], null::integer, false, 5),
  ('Pañuelo', '', 600, '{}'::text[], null::integer, false, 6),
  ('Cuelgavaso', 'Incluido en el pack Soci 2/4.', 150, '{}'::text[], null::integer, false, 7),
  ('Vaso', 'Incluido en el pack Soci 2/4.', 150, '{}'::text[], null::integer, false, 8)
) as v(name, description, price_cents, sizes, stock, is_example, sort)
where not exists (
  select 1 from public.ct_products existing where existing.name = v.name
);
-- Fiestas pueblo: programa, competiciones entre collas, porra, turnos,
-- fotos moderadas, avisos e historial. Idempotente.
alter table public.ct_parties add column if not exists map_url text not null default '';
alter table public.ct_parties add column if not exists zone text not null default '';
alter table public.ct_orders add column if not exists pickup text not null default 'fiesta';
create table if not exists public.ct_program_items(id uuid primary key default gen_random_uuid(),party_id uuid references public.ct_parties(id) on delete set null,title text not null,description text not null default '',starts_at timestamptz not null default now(),place text not null default '',map_url text not null default '',sort integer not null default 0,active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.ct_collas(id uuid primary key default gen_random_uuid(),name text not null unique,color text not null default '#ff6a00',sort integer not null default 0,active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.ct_events(id uuid primary key default gen_random_uuid(),party_id uuid references public.ct_parties(id) on delete set null,title text not null,description text not null default '',starts_at timestamptz not null default now(),place text not null default '',status text not null default 'pending' check(status in('pending','live','done')),sort integer not null default 0,active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.ct_results(id uuid primary key default gen_random_uuid(),event_id uuid not null references public.ct_events(id) on delete cascade,colla_id uuid not null references public.ct_collas(id) on delete cascade,points integer not null default 0,position integer,note text not null default '',created_at timestamptz not null default now(),unique(event_id,colla_id));
create table if not exists public.ct_bets(id uuid primary key default gen_random_uuid(),event_id uuid not null references public.ct_events(id) on delete cascade,colla_id uuid not null references public.ct_collas(id) on delete cascade,user_id uuid not null references public.ct_profiles(id) on delete cascade,created_at timestamptz not null default now(),unique(event_id,user_id));
create table if not exists public.ct_shifts(id uuid primary key default gen_random_uuid(),party_id uuid references public.ct_parties(id) on delete set null,title text not null,area text not null default 'barra' check(area in('barra','cocina','puerta','montaje','otro')),starts_at timestamptz not null default now(),ends_at timestamptz,slots integer not null default 4 check(slots between 1 and 100),active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.ct_shift_signups(id uuid primary key default gen_random_uuid(),shift_id uuid not null references public.ct_shifts(id) on delete cascade,user_id uuid not null references public.ct_profiles(id) on delete cascade,created_at timestamptz not null default now(),unique(shift_id,user_id));
create table if not exists public.ct_photos(id uuid primary key default gen_random_uuid(),user_id uuid references public.ct_profiles(id) on delete set null,title text not null default '',year integer not null default extract(year from now())::integer,image_url text not null,status text not null default 'pending' check(status in('pending','approved','rejected')),created_at timestamptz not null default now());
create table if not exists public.ct_announcements(id uuid primary key default gen_random_uuid(),title text not null,body text not null default '',active boolean not null default true,created_by uuid references public.ct_profiles(id),created_at timestamptz not null default now());
create table if not exists public.ct_trophies(id uuid primary key default gen_random_uuid(),year integer not null,title text not null,description text not null default '',position text not null default '',created_at timestamptz not null default now());
insert into public.ct_collas(name,color,sort) values('La Colla del Tractor','#ff6a00',0) on conflict(name) do nothing;
do $$ declare t text; begin foreach t in array array['ct_program_items','ct_collas','ct_events','ct_results','ct_bets','ct_shifts','ct_shift_signups','ct_photos','ct_announcements','ct_trophies'] loop execute format('alter table public.%I enable row level security',t); execute format('revoke all on public.%I from anon, authenticated',t); execute format('grant all on public.%I to service_role',t); end loop; end $$;
-- Stripe Checkout: cuotas y tienda. Idempotente.
-- ct_payments es el libro de pagos: una fila por intento Checkout.
-- Solo el webhook firmado de Stripe (o la verificación servidor contra la
-- API de Stripe al volver) pasa un pago a 'paid'; nunca el navegador.
create table if not exists public.ct_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.ct_profiles(id) on delete cascade,
  kind text not null check (kind in ('quota','order')),
  order_id uuid references public.ct_orders(id) on delete set null,
  tier text check (tier in ('soci1','soci2','soci3','soci4')),
  quota_year integer,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'eur',
  status text not null default 'pending'
    check (status in ('pending','paid','failed','expired','cancelled','refunded')),
  provider text not null default 'stripe' check (provider in ('stripe')),
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text,
  checkout_url text not null default '',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ct_payments_user_idx on public.ct_payments(user_id, created_at desc);
create index if not exists ct_payments_order_idx on public.ct_payments(order_id);
create index if not exists ct_payments_pi_idx on public.ct_payments(stripe_payment_intent_id);

-- Idempotencia del webhook: cada evento Stripe se procesa una sola vez.
create table if not exists public.ct_stripe_events (
  event_id text primary key,
  type text not null,
  payment_id uuid references public.ct_payments(id) on delete set null,
  processed_at timestamptz not null default now()
);

alter table public.ct_orders add column if not exists paid_at timestamptz;

do $$ declare t text; begin
  foreach t in array array['ct_payments','ct_stripe_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
