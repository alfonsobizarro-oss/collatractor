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
