-- Migración web Aruba/Google Forms -> app. Los socios/pedidos importados
-- quedan en tablas de espera (sin cuenta Auth) hasta que la persona se
-- registra con el mismo email; entonces administración los vincula.
create table if not exists public.ct_import_batches (
  id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('members','orders')),
  source text not null default 'web', filename text not null default '', rows_count integer not null default 0,
  imported_by uuid references public.ct_profiles(id), created_at timestamptz not null default now());
create table if not exists public.ct_imported_members (
  id uuid primary key default gen_random_uuid(), batch_id uuid references public.ct_import_batches(id) on delete set null,
  email text not null default '', name text not null default '', phone text not null default '',
  dni text not null default '', birth_date date, shirt_size text not null default '',
  quota_tier text not null default 'soci1' check(quota_tier in ('soci1','soci2','soci3','soci4')),
  quota_paid boolean not null default false, matched_user_id uuid references public.ct_profiles(id) on delete set null,
  raw jsonb not null default '{}', created_at timestamptz not null default now());
create unique index if not exists ct_imported_members_email_idx on public.ct_imported_members(lower(email)) where email<>'';
create table if not exists public.ct_imported_orders (
  id uuid primary key default gen_random_uuid(), batch_id uuid references public.ct_import_batches(id) on delete set null,
  order_ref text not null default '', email text not null default '', name text not null default '', phone text not null default '',
  product text not null default '', qty integer not null default 1, amount_cents integer not null default 0,
  status text not null default 'pending', ordered_at date, note text not null default '',
  matched_user_id uuid references public.ct_profiles(id) on delete set null,
  raw jsonb not null default '{}', created_at timestamptz not null default now());
create unique index if not exists ct_imported_orders_ref_idx on public.ct_imported_orders(order_ref) where order_ref<>'';
alter table public.ct_import_batches enable row level security;
alter table public.ct_imported_members enable row level security;
alter table public.ct_imported_orders enable row level security;
revoke all on public.ct_import_batches, public.ct_imported_members, public.ct_imported_orders from anon, authenticated;
grant all on public.ct_import_batches, public.ct_imported_members, public.ct_imported_orders to service_role;
-- Textos/contacto públicos de lacolladeltractor.com (sin email real publicado:
-- la web solo muestra un marcador, no se inventa ninguno).
insert into public.ct_settings(key,value) values
 ('contact','{"email":"","phone":"","address":"Lliçà de Vall","notes":"La colla naranja · La millor colla de Lliçà de Vall des del 2009","website":"https://lacolladeltractor.com"}'),
 ('web_source','{"url":"https://lacolladeltractor.com","pages":["/","/galeria","/merchan","/contacte"],"gallery_photos":89,"products":8,"quotas":["soci1","soci2","soci3","soci4"],"migrated_at":"2026-12-17"}')
on conflict(key) do update set value=excluded.value;
