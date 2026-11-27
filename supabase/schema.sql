-- Momo OMS database schema.
-- Run this in the SQL Editor of the Supabase project used by the app.

create sequence if not exists public.orders_token_seq;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  token bigint not null default nextval('public.orders_token_seq'),
  chicken integer not null default 0 check (chicken between 0 and 50),
  paneer integer not null default 0 check (paneer between 0 and 50),
  total integer not null check (total >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('paid', 'unpaid')),
  created_at timestamptz not null default now(),
  constraint orders_has_item check (chicken + paneer >= 1)
);

create index if not exists orders_customer_token_idx
  on public.orders (customer_id, token desc);

create index if not exists orders_token_idx
  on public.orders (token desc);

alter table public.orders enable row level security;

-- The Express backend uses Supabase's server-only service_role/secret key.
-- Keep this key out of browser code and never commit it to Git.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.orders to service_role;
grant usage, select on sequence public.orders_token_seq to service_role;