create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- Begin generated access matrix
create table public.user_access (
  email text primary key check (email = lower(btrim(email)) and position('@' in email) > 1),
  user_id uuid unique references auth.users(id) on delete set null,
  display_name text not null check (btrim(display_name) <> ''),
  role text not null check (role in ('admin', 'kid')),
  is_active boolean not null default false,
  can_edit_drive_mode boolean not null default false,
  can_edit_av boolean not null default false,
  can_edit_que boolean not null default false,
  can_edit_smart_field boolean not null default false,
  can_edit_map_zones boolean not null default false,
  can_edit_schedule boolean not null default false,
  can_edit_inventory boolean not null default false,
  can_edit_stockroom boolean not null default false,
  can_edit_woodshop boolean not null default false,
  can_edit_labor boolean not null default false,
  can_edit_finance boolean not null default false,
  can_edit_storefront boolean not null default false,
  can_edit_agronomy boolean not null default false,
  can_edit_ops_equipment boolean not null default false,
  can_edit_materials_bom boolean not null default false,
  can_edit_holiday_decor boolean not null default false,
  can_edit_farm_photos boolean not null default false,
  can_edit_profit_mulch boolean not null default false,
  can_edit_farm_brain boolean not null default false,
  can_edit_comms boolean not null default false,
  can_edit_table_management boolean not null default false,
  can_edit_boston_tracker boolean not null default false,
  can_edit_personal_finance boolean not null default false,
  can_manage_user_access boolean not null default false,
  can_view_finance_vault boolean not null default false,
  can_approve_shopping boolean not null default false,
  updated_at timestamptz not null default now(),
  check (role = 'admin' or not (can_manage_user_access or can_approve_shopping or can_view_finance_vault)),
  check (not can_view_finance_vault or email in ('collygedylan@gmail.com', 'clarissacollyge96@gmail.com'))
);
insert into public.user_access as existing (
  email, display_name, role, is_active, can_edit_drive_mode, can_edit_av, can_edit_que,
  can_edit_smart_field, can_edit_map_zones, can_edit_schedule, can_edit_inventory,
  can_edit_stockroom, can_edit_woodshop, can_edit_labor, can_edit_finance, can_edit_storefront,
  can_edit_agronomy, can_edit_ops_equipment, can_edit_materials_bom, can_edit_holiday_decor,
  can_edit_farm_photos, can_edit_profit_mulch, can_edit_farm_brain, can_edit_comms,
  can_edit_table_management, can_edit_boston_tracker, can_edit_personal_finance,
  can_manage_user_access, can_view_finance_vault, can_approve_shopping, user_id
)
select seed.*, account.id from (values
    ('collygedylan@gmail.com', 'Dylan', 'admin', true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true),
    ('clarissacollyge96@gmail.com', 'Clarissa', 'admin', true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true),
    ('bostonfcollyge@gmail.com', 'Boston', 'kid', true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, false, false, false, false, false)
) as seed (
  email, display_name, role, is_active, can_edit_drive_mode, can_edit_av, can_edit_que,
  can_edit_smart_field, can_edit_map_zones, can_edit_schedule, can_edit_inventory,
  can_edit_stockroom, can_edit_woodshop, can_edit_labor, can_edit_finance, can_edit_storefront,
  can_edit_agronomy, can_edit_ops_equipment, can_edit_materials_bom, can_edit_holiday_decor,
  can_edit_farm_photos, can_edit_profit_mulch, can_edit_farm_brain, can_edit_comms,
  can_edit_table_management, can_edit_boston_tracker, can_edit_personal_finance,
  can_manage_user_access, can_view_finance_vault, can_approve_shopping
) left join auth.users account on lower(account.email) = seed.email
on conflict (email) do update set
  display_name = excluded.display_name,
  role = excluded.role,
  is_active = excluded.is_active,
  can_edit_drive_mode = excluded.can_edit_drive_mode,
  can_edit_av = excluded.can_edit_av,
  can_edit_que = excluded.can_edit_que,
  can_edit_smart_field = excluded.can_edit_smart_field,
  can_edit_map_zones = excluded.can_edit_map_zones,
  can_edit_schedule = excluded.can_edit_schedule,
  can_edit_inventory = excluded.can_edit_inventory,
  can_edit_stockroom = excluded.can_edit_stockroom,
  can_edit_woodshop = excluded.can_edit_woodshop,
  can_edit_labor = excluded.can_edit_labor,
  can_edit_finance = excluded.can_edit_finance,
  can_edit_storefront = excluded.can_edit_storefront,
  can_edit_agronomy = excluded.can_edit_agronomy,
  can_edit_ops_equipment = excluded.can_edit_ops_equipment,
  can_edit_materials_bom = excluded.can_edit_materials_bom,
  can_edit_holiday_decor = excluded.can_edit_holiday_decor,
  can_edit_farm_photos = excluded.can_edit_farm_photos,
  can_edit_profit_mulch = excluded.can_edit_profit_mulch,
  can_edit_farm_brain = excluded.can_edit_farm_brain,
  can_edit_comms = excluded.can_edit_comms,
  can_edit_table_management = excluded.can_edit_table_management,
  can_edit_boston_tracker = excluded.can_edit_boston_tracker,
  can_edit_personal_finance = excluded.can_edit_personal_finance,
  can_manage_user_access = excluded.can_manage_user_access,
  can_view_finance_vault = excluded.can_view_finance_vault,
  can_approve_shopping = excluded.can_approve_shopping,
  user_id = excluded.user_id,
  updated_at = now()
where to_jsonb(existing) - 'updated_at' is distinct from to_jsonb(excluded) - 'updated_at';
-- End generated access matrix

create function public.sync_auth_user_with_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and lower(old.email) is distinct from lower(new.email) then
    raise exception 'Access must be reassigned by an administrator' using errcode = '42501';
  end if;
  update public.user_access set user_id = new.id, updated_at = now()
    where email = lower(new.email) and is_active and (user_id is null or user_id = new.id);
  if not found then
    raise exception 'Unapproved account' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.sync_auth_user_with_access() from public, anon, authenticated;
create trigger link_family_access after insert or update of email on auth.users
for each row execute function public.sync_auth_user_with_access();

create function public.current_user_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.user_access where user_id = (select auth.uid()) and is_active;
$$;

create function public.user_can(perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_access u
    where u.user_id = (select auth.uid()) and u.is_active
      and left(perm, 4) = 'can_' and to_jsonb(u) -> perm = 'true'::jsonb
  );
$$;
revoke all on function public.current_user_role(), public.user_can(text) from public, anon;
grant execute on function public.current_user_role(), public.user_can(text) to authenticated;

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  item_name text not null check (btrim(item_name) <> ''), qty_notes text,
  category text not null default 'one_off' check (category in ('staple','one_off')),
  added_by uuid references auth.users on delete set null,
  status text not null default 'pending_approval'
    check (status in ('pending_approval','approved','denied','purchased')),
  approved_by uuid references auth.users on delete set null,
  last_purchased_at timestamptz, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.guard_shopping_item() returns trigger
language plpgsql set search_path = '' as $$
declare
  approver boolean := public.current_user_role() = 'admin' and public.user_can('can_approve_shopping');
begin
  if tg_op = 'INSERT' then
    new.added_by := auth.uid();
    new.last_purchased_at := null;
    new.created_at := now();
    if approver then
      new.status := 'approved';
    else
      new.status := 'pending_approval';
      new.category := 'one_off';
    end if;
  elsif not approver then
    raise exception 'Approval permission required' using errcode = '42501';
  else
    new.added_by := old.added_by;
    new.created_at := old.created_at;
    new.last_purchased_at := old.last_purchased_at;
    if new.status = 'purchased' and old.status <> 'purchased' then
      new.last_purchased_at := now();
    end if;
  end if;
  if new.status not in ('approved','purchased') then
    new.approved_by := null;
  elsif tg_op = 'UPDATE' and old.approved_by is not null then
    new.approved_by := old.approved_by;
  else
    new.approved_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.guard_shopping_item() from public, anon, authenticated;
create trigger enforce_shopping before insert or update on public.shopping_items
for each row when (auth.uid() is not null) execute function public.guard_shopping_item();

create table public.family_events (
  id uuid primary key default gen_random_uuid(), title text not null,
  starts_at timestamptz not null, ends_at timestamptz, notes text,
  check (ends_at >= starts_at)
);
create table public.daily_briefings (
  id uuid primary key default gen_random_uuid(), briefing_date date not null unique,
  body text not null, created_at timestamptz not null default now()
);
create table public.household_bills (
  id uuid primary key default gen_random_uuid(), payee text not null,
  amount numeric(14,2) not null, due_date date not null, paid_at timestamptz
);
create table public.bank_snapshots (
  id uuid primary key default gen_random_uuid(), account_name text not null,
  balance numeric(14,2) not null, captured_at timestamptz not null default now()
);
create table public.cfo_que_items (
  id uuid primary key default gen_random_uuid(), title text not null, status text not null default 'pending',
  details jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.cfo_stock_items (
  id uuid primary key default gen_random_uuid(), name text not null,
  brand text, item_number text, model text, category text not null, unit_label text not null,
  unit_price numeric(12,2) check (unit_price >= 0), specs jsonb not null default '{}',
  image_path text, store_search_query text not null,
  wood_shop numeric not null default 0 check (wood_shop >= 0),
  well_house numeric not null default 0 check (well_house >= 0),
  barn numeric not null default 0 check (barn >= 0),
  green_house numeric not null default 0 check (green_house >= 0),
  other_balances jsonb not null default '{}' check (jsonb_typeof(other_balances) = 'object')
);
create table public.cfo_stock_ledger (
  id uuid primary key default gen_random_uuid(),
  stock_item_id uuid not null references public.cfo_stock_items(id),
  location text not null, delta numeric not null check (delta <> 0),
  recorded_by uuid default auth.uid() references auth.users on delete set null,
  recorded_at timestamptz not null default now()
);
create table public.cfo_drive_varieties (
  id text primary key, name text not null, block_code text not null, zone_id text not null,
  plant_count integer not null check (plant_count >= 0), catalog jsonb not null,
  progress jsonb not null default '{}'
);
create table public.cfo_drive_rows (
  id text primary key, variety_id text not null references public.cfo_drive_varieties(id),
  zone text not null, plant_count integer not null check (plant_count >= 0),
  length_ft numeric not null check (length_ft > 0), spacing_ft numeric not null check (spacing_ft > 0)
);
create table public.cfo_irrigation_zones (
  id text primary key check (id ~ '^Z([1-9]|1[0-6])$'),
  zone_id text not null, name text not null, schedule text, notes text, photo_url text
);
create table public.cfo_household_vault (
  id text primary key, ciphertext_payload text not null check (length(ciphertext_payload) > 0),
  iv text not null, salt text not null, kdf_iterations integer check (kdf_iterations > 0),
  format_version integer not null, updated_by uuid default auth.uid() references auth.users on delete set null,
  updated_at timestamptz not null default now()
);

create function public.stamp_vault_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.stamp_vault_write() from public, anon, authenticated;
create trigger stamp_vault before insert or update on public.cfo_household_vault
for each row when (auth.uid() is not null) execute function public.stamp_vault_write();

create index shopping_by_status on public.shopping_items(status, created_at);
create index shopping_creator on public.shopping_items(added_by);
create index shopping_approver on public.shopping_items(approved_by);
create index event_start on public.family_events(starts_at);
create index bill_due on public.household_bills(due_date) where paid_at is null;
create index snapshot_account on public.bank_snapshots(account_name, captured_at desc);
create index que_by_status on public.cfo_que_items(status, created_at);
create index stock_number on public.cfo_stock_items(item_number);
create index stock_category on public.cfo_stock_items(category);
create index ledger_item on public.cfo_stock_ledger(stock_item_id, recorded_at desc);
create index ledger_actor on public.cfo_stock_ledger(recorded_by);
create index variety_block on public.cfo_drive_varieties(block_code);
create index field_variety on public.cfo_drive_rows(variety_id);
create index irrigation_zone on public.cfo_irrigation_zones(zone_id);
create index vault_actor on public.cfo_household_vault(updated_by);

do $$
declare
  relation text;
begin
  foreach relation in array array[
    'user_access','shopping_items','family_events','daily_briefings','household_bills','bank_snapshots',
    'cfo_que_items','cfo_stock_items','cfo_stock_ledger','cfo_drive_varieties','cfo_drive_rows',
    'cfo_irrigation_zones','cfo_household_vault'
  ] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
  end loop;
end;
$$;

grant select on public.user_access to authenticated;
grant select, insert on public.cfo_stock_ledger to authenticated;
grant select, insert, update on public.cfo_household_vault to authenticated;
grant select, insert, update, delete on public.shopping_items, public.family_events, public.daily_briefings,
  public.household_bills, public.bank_snapshots, public.cfo_que_items, public.cfo_stock_items,
  public.cfo_drive_varieties, public.cfo_drive_rows, public.cfo_irrigation_zones to authenticated;

create policy access_read on public.user_access for select to authenticated
  using ((user_id = (select auth.uid()) and is_active) or (select public.user_can('can_manage_user_access')));

create policy shopping_read on public.shopping_items for select to authenticated
  using ((select public.current_user_role()) is not null);
create policy shopping_add on public.shopping_items for insert to authenticated
  with check ((select public.current_user_role()) is not null and added_by = (select auth.uid()));
create policy shopping_change on public.shopping_items for update to authenticated
  using ((select public.user_can('can_approve_shopping')));
create policy shopping_remove on public.shopping_items for delete to authenticated
  using ((select public.user_can('can_approve_shopping')));

do $$
declare
  relation text;
begin
  foreach relation in array array['family_events','daily_briefings'] loop
    execute format('create policy member_read on public.%I for select to authenticated
      using ((select public.current_user_role()) is not null)', relation);
    execute format('create policy admin_create on public.%I for insert to authenticated
      with check ((select public.current_user_role()) = ''admin'')', relation);
    execute format('create policy admin_change on public.%I for update to authenticated
      using ((select public.current_user_role()) = ''admin'')', relation);
    execute format('create policy admin_remove on public.%I for delete to authenticated
      using ((select public.current_user_role()) = ''admin'')', relation);
  end loop;
end;
$$;

create policy bills_admin on public.household_bills for all to authenticated
  using ((select public.current_user_role()) = 'admin');
create policy bank_admin on public.bank_snapshots for all to authenticated
  using ((select public.current_user_role()) = 'admin');
create policy que_access on public.cfo_que_items for all to authenticated
  using ((select public.user_can('can_edit_que')));
create policy stock_access on public.cfo_stock_items for all to authenticated
  using ((select public.user_can('can_edit_stockroom')));
create policy ledger_read on public.cfo_stock_ledger for select to authenticated
  using ((select public.user_can('can_edit_stockroom')));
create policy ledger_add on public.cfo_stock_ledger for insert to authenticated
  with check ((select public.user_can('can_edit_stockroom')) and recorded_by = (select auth.uid()));
create policy varieties_access on public.cfo_drive_varieties for all to authenticated
  using ((select public.user_can('can_edit_drive_mode')));
create policy rows_access on public.cfo_drive_rows for all to authenticated
  using ((select public.user_can('can_edit_drive_mode')));
create policy irrigation_access on public.cfo_irrigation_zones for all to authenticated
  using ((select public.user_can('can_edit_map_zones')));

-- The named-email constraint and active permission must both hold.
create policy vault_read on public.cfo_household_vault for select to authenticated
  using ((select public.user_can('can_view_finance_vault')));
create policy vault_create on public.cfo_household_vault for insert to authenticated
  with check ((select public.user_can('can_view_finance_vault')) and updated_by = (select auth.uid()));
create policy vault_change on public.cfo_household_vault for update to authenticated
  using ((select public.user_can('can_view_finance_vault')))
  with check ((select public.user_can('can_view_finance_vault')) and updated_by = (select auth.uid()));

alter publication supabase_realtime add table public.shopping_items, public.daily_briefings,
  public.family_events, public.cfo_stock_items, public.cfo_drive_varieties, public.cfo_que_items;
