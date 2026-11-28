-- Momo OMS database schema.
-- Run this in the SQL Editor of the Supabase project used by the app.

create sequence if not exists public.orders_token_seq;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  token bigint not null default 0,
  chicken integer not null default 0 check (chicken between 0 and 50),
  paneer integer not null default 0 check (paneer between 0 and 50),
  total integer not null check (total >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('paid', 'unpaid')),
  created_at timestamptz not null default now(),
  constraint orders_has_item check (chicken + paneer >= 1)
);

create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  plates_remaining integer not null default 0 check (plates_remaining >= 0),
  chicken_plates_remaining integer not null default 120 check (chicken_plates_remaining >= 0),
  paneer_plates_remaining integer not null default 60 check (paneer_plates_remaining >= 0),
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, plates_remaining)
values (true, 0)
on conflict (id) do nothing;

alter table public.app_settings enable row level security;

alter table public.app_settings
  add column if not exists chicken_plates_remaining integer not null default 120 check (chicken_plates_remaining >= 0),
  add column if not exists paneer_plates_remaining integer not null default 60 check (paneer_plates_remaining >= 0);

alter table public.app_settings alter column chicken_plates_remaining set default 120;
alter table public.app_settings alter column paneer_plates_remaining set default 60;

create index if not exists orders_customer_token_idx
  on public.orders (customer_id, token desc);

create index if not exists orders_token_idx
  on public.orders (token desc);

alter table public.orders enable row level security;

-- Reset token numbering after the table becomes empty. The advisory lock keeps
-- concurrent order inserts from receiving duplicate tokens.
create or replace function public.assign_order_token()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('momo-oms-order-token', 0));

  if not exists (select 1 from public.orders) then
    perform setval('public.orders_token_seq', 1, false);
  end if;

  new.token := nextval('public.orders_token_seq');
  return new;
end;
$$;

create or replace function public.reset_order_token_when_empty()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('momo-oms-order-token', 0));

  if not exists (select 1 from public.orders) then
    perform setval('public.orders_token_seq', 1, false);
    update public.app_settings
       set chicken_plates_remaining = 120,
           paneer_plates_remaining = 60,
           updated_at = now()
     where id = true;
  end if;

  return null;
end;
$$;

alter table public.orders alter column token set default 0;

drop trigger if exists orders_assign_token on public.orders;
create trigger orders_assign_token
before insert on public.orders
for each row execute function public.assign_order_token();

drop trigger if exists orders_reset_token_when_empty on public.orders;
create trigger orders_reset_token_when_empty
after delete on public.orders
for each row execute function public.reset_order_token_when_empty();

drop trigger if exists orders_reset_token_when_truncated on public.orders;
create trigger orders_reset_token_when_truncated
after truncate on public.orders
for each statement execute function public.reset_order_token_when_empty();

do $$
begin
  if not exists (select 1 from public.orders) then
    perform setval('public.orders_token_seq', 1, false);
    update public.app_settings
       set chicken_plates_remaining = 120,
           paneer_plates_remaining = 60,
           updated_at = now()
     where id = true;
  end if;
end;
$$;

-- Create an order and consume its plates atomically. The settings row lock
-- prevents concurrent customers from overselling the remaining inventory.
create or replace function public.create_order(
  p_customer_id uuid,
  p_chicken integer,
  p_paneer integer
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_order public.orders;
  v_chicken_remaining integer;
  v_paneer_remaining integer;
begin
  if p_chicken is null or p_paneer is null
    or p_chicken < 0 or p_paneer < 0
    or p_chicken > 50 or p_paneer > 50
    or p_chicken + p_paneer < 1 then
    raise exception using
      errcode = '22023',
      message = 'Please select at least one plate (up to 50 of each type).';
  end if;

  select chicken_plates_remaining, paneer_plates_remaining
    into v_chicken_remaining, v_paneer_remaining
    from public.app_settings
   where id = true
   for update;

  if v_chicken_remaining is null or v_paneer_remaining is null then
    raise exception using
      errcode = 'P0001',
      message = 'Plate inventory has not been configured.';
  end if;

  if v_chicken_remaining < p_chicken then
    raise exception using
      errcode = 'P0001',
      message = 'Not enough chicken momo plates remaining.';
  end if;

  if v_paneer_remaining < p_paneer then
    raise exception using
      errcode = 'P0001',
      message = 'Not enough paneer momo plates remaining.';
  end if;

  insert into public.orders (customer_id, chicken, paneer, total)
  values (p_customer_id, p_chicken, p_paneer, p_chicken * 79 + p_paneer * 69)
  returning * into v_order;

  update public.app_settings
     set chicken_plates_remaining = chicken_plates_remaining - p_chicken,
         paneer_plates_remaining = paneer_plates_remaining - p_paneer,
         updated_at = now()
   where id = true;

  return v_order;
end;
$$;

-- The Express backend uses Supabase's server-only service_role/secret key.
-- Keep this key out of browser code and never commit it to Git.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.orders to service_role;
grant usage, select on sequence public.orders_token_seq to service_role;
grant select on table public.app_settings to service_role;
grant execute on function public.create_order(uuid, integer, integer) to service_role;
