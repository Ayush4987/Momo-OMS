-- Momo OMS database schema.
-- Run this in the SQL Editor of the Supabase project used by the app.

create sequence if not exists public.orders_token_seq;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  token bigint not null default 0,
  chicken integer not null default 0 check (chicken between 0 and 50),
  paneer integer not null default 0 check (paneer between 0 and 50),
  veg_momo_steam integer not null default 0 check (veg_momo_steam between 0 and 50),
  non_veg_momo_steam integer not null default 0 check (non_veg_momo_steam between 0 and 50),
  kothey_veg_momo integer not null default 0 check (kothey_veg_momo between 0 and 50),
  kothey_non_veg_momo integer not null default 0 check (kothey_non_veg_momo between 0 and 50),
  soup_veg integer not null default 0 check (soup_veg between 0 and 50),
  soup_non_veg integer not null default 0 check (soup_non_veg between 0 and 50),
  total integer not null check (total >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('paid', 'unpaid')),
  created_at timestamptz not null default now(),
  constraint orders_has_item check (chicken + paneer + veg_momo_steam + non_veg_momo_steam + kothey_veg_momo + kothey_non_veg_momo + soup_veg + soup_non_veg >= 1)
);

create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  plates_remaining integer not null default 0 check (plates_remaining >= 0),
  chicken_plates_remaining integer not null default 120 check (chicken_plates_remaining >= 0),
  paneer_plates_remaining integer not null default 60 check (paneer_plates_remaining >= 0),
  veg_momo_plates_remaining integer not null default 60 check (veg_momo_plates_remaining >= 0),
  non_veg_momo_plates_remaining integer not null default 120 check (non_veg_momo_plates_remaining >= 0),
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
alter table public.app_settings alter column veg_momo_plates_remaining set default 60;
alter table public.app_settings alter column non_veg_momo_plates_remaining set default 120;

alter table public.orders add column if not exists veg_momo_steam integer not null default 0 check (veg_momo_steam between 0 and 50);
alter table public.orders add column if not exists non_veg_momo_steam integer not null default 0 check (non_veg_momo_steam between 0 and 50);
alter table public.orders add column if not exists kothey_veg_momo integer not null default 0 check (kothey_veg_momo between 0 and 50);
alter table public.orders add column if not exists kothey_non_veg_momo integer not null default 0 check (kothey_non_veg_momo between 0 and 50);
alter table public.orders add column if not exists soup_veg integer not null default 0 check (soup_veg between 0 and 50);
alter table public.orders add column if not exists soup_non_veg integer not null default 0 check (soup_non_veg between 0 and 50);
alter table public.app_settings add column if not exists veg_momo_plates_remaining integer not null default 60 check (veg_momo_plates_remaining >= 0);
alter table public.app_settings add column if not exists non_veg_momo_plates_remaining integer not null default 120 check (non_veg_momo_plates_remaining >= 0);
alter table public.app_settings add column if not exists menu_veg_momo_steam_enabled boolean not null default true;
alter table public.app_settings add column if not exists menu_non_veg_momo_steam_enabled boolean not null default true;
alter table public.app_settings add column if not exists menu_kothey_veg_momo_enabled boolean not null default true;
alter table public.app_settings add column if not exists menu_kothey_non_veg_momo_enabled boolean not null default true;
alter table public.app_settings add column if not exists menu_soup_veg_enabled boolean not null default true;
alter table public.app_settings add column if not exists menu_soup_non_veg_enabled boolean not null default true;
alter table public.orders drop constraint if exists orders_has_item;
alter table public.orders add constraint orders_has_item check (chicken + paneer + veg_momo_steam + non_veg_momo_steam + kothey_veg_momo + kothey_non_veg_momo + soup_veg + soup_non_veg >= 1);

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
           veg_momo_plates_remaining = 60,
           non_veg_momo_plates_remaining = 120,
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
           veg_momo_plates_remaining = 60,
           non_veg_momo_plates_remaining = 120,
           updated_at = now()
     where id = true;
  end if;
end;
$$;

-- Create an order and consume its plates atomically. The settings row lock
-- prevents concurrent customers from overselling the remaining inventory.
drop function if exists public.create_order(uuid, integer, integer);
create or replace function public.create_order(
  p_customer_id uuid,
  p_veg_momo_steam integer,
  p_non_veg_momo_steam integer,
  p_kothey_veg_momo integer,
  p_kothey_non_veg_momo integer,
  p_soup_veg integer,
  p_soup_non_veg integer
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_order public.orders;
  v_veg_remaining integer;
  v_non_veg_remaining integer;
  v_veg_requested integer;
  v_non_veg_requested integer;
  v_menu_veg_momo_steam_enabled boolean;
  v_menu_non_veg_momo_steam_enabled boolean;
  v_menu_kothey_veg_momo_enabled boolean;
  v_menu_kothey_non_veg_momo_enabled boolean;
  v_menu_soup_veg_enabled boolean;
  v_menu_soup_non_veg_enabled boolean;
begin
  if p_veg_momo_steam is null or p_non_veg_momo_steam is null or p_kothey_veg_momo is null or p_kothey_non_veg_momo is null or p_soup_veg is null or p_soup_non_veg is null
    or least(p_veg_momo_steam, p_non_veg_momo_steam, p_kothey_veg_momo, p_kothey_non_veg_momo, p_soup_veg, p_soup_non_veg) < 0
    or greatest(p_veg_momo_steam, p_non_veg_momo_steam, p_kothey_veg_momo, p_kothey_non_veg_momo, p_soup_veg, p_soup_non_veg) > 50
    or p_veg_momo_steam + p_non_veg_momo_steam + p_kothey_veg_momo + p_kothey_non_veg_momo + p_soup_veg + p_soup_non_veg < 1 then
    raise exception using
      errcode = '22023',
      message = 'Please select at least one item (up to 50 of each type).';
  end if;

  v_veg_requested := p_veg_momo_steam + p_kothey_veg_momo;
  v_non_veg_requested := p_non_veg_momo_steam + p_kothey_non_veg_momo;

  select veg_momo_plates_remaining, non_veg_momo_plates_remaining,
         menu_veg_momo_steam_enabled, menu_non_veg_momo_steam_enabled,
         menu_kothey_veg_momo_enabled, menu_kothey_non_veg_momo_enabled,
         menu_soup_veg_enabled, menu_soup_non_veg_enabled
    into v_veg_remaining, v_non_veg_remaining,
         v_menu_veg_momo_steam_enabled, v_menu_non_veg_momo_steam_enabled,
         v_menu_kothey_veg_momo_enabled, v_menu_kothey_non_veg_momo_enabled,
         v_menu_soup_veg_enabled, v_menu_soup_non_veg_enabled
    from public.app_settings
   where id = true
   for update;

  if v_veg_remaining is null or v_non_veg_remaining is null then
    raise exception using
      errcode = 'P0001',
      message = 'Plate inventory has not been configured.';
  end if;

  if p_veg_momo_steam > 0 and not v_menu_veg_momo_steam_enabled then
    raise exception using errcode = 'P0001', message = 'Veg momo steam is currently unavailable.';
  end if;
  if p_non_veg_momo_steam > 0 and not v_menu_non_veg_momo_steam_enabled then
    raise exception using errcode = 'P0001', message = 'Non veg momo steam is currently unavailable.';
  end if;
  if p_kothey_veg_momo > 0 and not v_menu_kothey_veg_momo_enabled then
    raise exception using errcode = 'P0001', message = 'Kothey veg momo is currently unavailable.';
  end if;
  if p_kothey_non_veg_momo > 0 and not v_menu_kothey_non_veg_momo_enabled then
    raise exception using errcode = 'P0001', message = 'Kothey non veg momo is currently unavailable.';
  end if;
  if p_soup_veg > 0 and not v_menu_soup_veg_enabled then
    raise exception using errcode = 'P0001', message = 'Soup veg is currently unavailable.';
  end if;
  if p_soup_non_veg > 0 and not v_menu_soup_non_veg_enabled then
    raise exception using errcode = 'P0001', message = 'Soup non veg is currently unavailable.';
  end if;

  if v_veg_remaining < v_veg_requested then
    raise exception using
      errcode = 'P0001',
      message = 'Not enough veg momo plates remaining.';
  end if;

  if v_non_veg_remaining < v_non_veg_requested then
    raise exception using
      errcode = 'P0001',
      message = 'Not enough non-veg momo plates remaining.';
  end if;

  insert into public.orders (customer_id, veg_momo_steam, non_veg_momo_steam, kothey_veg_momo, kothey_non_veg_momo, soup_veg, soup_non_veg, total)
  values (p_customer_id, p_veg_momo_steam, p_non_veg_momo_steam, p_kothey_veg_momo, p_kothey_non_veg_momo, p_soup_veg, p_soup_non_veg,
    p_veg_momo_steam * 69 + p_non_veg_momo_steam * 79 + p_kothey_veg_momo * 99 + p_kothey_non_veg_momo * 119 + p_soup_veg * 45 + p_soup_non_veg * 49)
  returning * into v_order;

  update public.app_settings
     set veg_momo_plates_remaining = veg_momo_plates_remaining - v_veg_requested,
         non_veg_momo_plates_remaining = non_veg_momo_plates_remaining - v_non_veg_requested,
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
grant select, update on table public.app_settings to service_role;
grant execute on function public.create_order(uuid, integer, integer, integer, integer, integer, integer) to service_role;
