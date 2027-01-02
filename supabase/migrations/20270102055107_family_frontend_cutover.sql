-- Only non-exposed implementations may cross RLS to inspect the caller's own grants.
create schema ops_private;
revoke all on schema ops_private from public, anon;
grant usage on schema ops_private to authenticated, service_role;
revoke create on schema public from public, anon, authenticated;
alter function public.current_user_role() set schema ops_private;
alter function public.user_can(text) set schema ops_private;
alter function ops_private.current_user_role() set search_path = public;
alter function ops_private.user_can(text) set search_path = public;
revoke all on function ops_private.current_user_role(), ops_private.user_can(text) from public, anon;
grant execute on function ops_private.current_user_role(), ops_private.user_can(text) to authenticated, service_role;
create function public.current_user_role() returns text language sql stable security invoker set search_path = public
  as $$select ops_private.current_user_role()$$;
create function public.user_can(perm text) returns boolean language sql stable security invoker set search_path = public
  as $$select ops_private.user_can(perm)$$;
revoke all on function public.current_user_role(), public.user_can(text) from public, anon;
grant execute on function public.current_user_role(), public.user_can(text) to authenticated, service_role;

grant insert(email,display_name,role,is_active) on public.user_access to authenticated;
grant update(is_active,can_edit_drive_mode,can_edit_av,can_edit_que,can_edit_smart_field,can_edit_map_zones,
  can_edit_schedule,can_edit_inventory,can_edit_stockroom,can_edit_woodshop,can_edit_labor,can_edit_finance,
  can_edit_storefront,can_edit_agronomy,can_edit_ops_equipment,can_edit_materials_bom,can_edit_holiday_decor,
  can_edit_farm_photos,can_edit_profit_mulch,can_edit_farm_brain,can_edit_comms,can_edit_table_management,
  can_edit_boston_tracker,can_edit_personal_finance,can_manage_user_access,can_view_finance_vault,can_approve_shopping)
  on public.user_access to authenticated;
create policy access_add on public.user_access for insert to authenticated with check (
  (select public.current_user_role()) = 'admin' and (select public.user_can('can_manage_user_access'))
  and user_id is null);
create policy access_edit on public.user_access for update to authenticated using (
  (select public.current_user_role()) = 'admin' and (select public.user_can('can_manage_user_access')))
  with check ((select public.current_user_role()) = 'admin' and (select public.user_can('can_manage_user_access'))
    and (user_id is distinct from (select auth.uid()) or (is_active and can_manage_user_access)));
create function ops_private.stamp_access() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function ops_private.stamp_access() from public,anon,authenticated;
create trigger stamp_access before update on public.user_access for each row execute function ops_private.stamp_access();

-- Even direct, authorized count edits must produce a matching ledger in the same transaction.
update public.cfo_stock_items set model='56586',store_search_query='Kobalt 1-in Poly Cutter 56586 9023832'
  where item_number='9023832' and model='9023832';
revoke insert,update,delete on public.cfo_stock_items from authenticated;
revoke insert on public.cfo_stock_ledger from authenticated;
grant select on public.cfo_stock_items,public.cfo_stock_ledger to authenticated;
grant update(wood_shop,well_house,barn,green_house,other_balances) on public.cfo_stock_items to authenticated;
create function ops_private.balances(item public.cfo_stock_items) returns jsonb
language sql immutable security invoker set search_path='' as $$
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb)
  from jsonb_each(item.other_balances || jsonb_build_object('Wood Shop',item.wood_shop,'Well House',item.well_house,
    'Barn',item.barn,'Green House',item.green_house)) where value <> '0'::jsonb
$$;
revoke all on function ops_private.balances(public.cfo_stock_items) from public,anon;
grant execute on function ops_private.balances(public.cfo_stock_items) to authenticated;

create function ops_private.stock_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
declare before_counts jsonb := ops_private.balances(old); next_counts jsonb := ops_private.balances(new);
begin
  if auth.uid() is null or not public.user_can('can_edit_stockroom') then raise exception 'Stock access denied'; end if;
  if new.other_balances ?| array['Wood Shop','Well House','Barn','Green House']
    or (select count(*) from jsonb_object_keys(next_counts))>64
    or exists(select 1 from jsonb_each(next_counts)
      where jsonb_typeof(value)<>'number' or (value::text)::numeric<0 or length(trim(key)) not between 1 and 96)
  then raise exception 'Invalid stock balances'; end if;
  insert into public.cfo_stock_ledger(stock_item_id,location,delta,recorded_by)
    select new.id, key, coalesce((next_counts->>key)::numeric,0) - coalesce((before_counts->>key)::numeric,0),auth.uid()
    from jsonb_object_keys(before_counts || next_counts) key
    where before_counts->key is distinct from next_counts->key;
  return new;
end $$;
revoke all on function ops_private.stock_receipt() from public,anon,authenticated;
create trigger stock_receipt after update of wood_shop,well_house,barn,green_house,other_balances
  on public.cfo_stock_items for each row execute function ops_private.stock_receipt();

create function public.change_stock_counts(stock_id uuid,expected jsonb,replacement jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare previous jsonb;
begin
  if jsonb_typeof(replacement) is distinct from 'object'
    or exists(select 1 from jsonb_each(replacement) where jsonb_typeof(value)<>'number')
  then raise exception 'Invalid counts'; end if;
  select ops_private.balances(i) into strict previous from public.cfo_stock_items i where i.id=stock_id for update;
  if previous is distinct from expected then raise exception 'Stock changed' using errcode='40001'; end if;
  if previous = replacement then return stock_id; end if;
  update public.cfo_stock_items set
    wood_shop=coalesce((replacement->>'Wood Shop')::numeric,0),
    well_house=coalesce((replacement->>'Well House')::numeric,0),
    barn=coalesce((replacement->>'Barn')::numeric,0),
    green_house=coalesce((replacement->>'Green House')::numeric,0),
    other_balances=replacement - array['Wood Shop','Well House','Barn','Green House'] where id=stock_id;
  if not found then raise exception 'Stock access denied'; end if;
  return stock_id;
end $$;
revoke all on function public.change_stock_counts(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.change_stock_counts(uuid,jsonb,jsonb) to authenticated;

-- The catalog and field geometry are fixed. Family edits change progress only.
revoke insert,update,delete on public.cfo_drive_varieties,public.cfo_drive_rows from authenticated;
grant select on public.cfo_drive_varieties,public.cfo_drive_rows to authenticated;
grant update(progress) on public.cfo_drive_varieties to authenticated;
alter table public.cfo_drive_varieties add constraint progress_object check(jsonb_typeof(progress)='object');
drop policy varieties_access on public.cfo_drive_varieties;
drop policy rows_access on public.cfo_drive_rows;
drop policy stock_access on public.cfo_stock_items;
drop policy que_access on public.cfo_que_items;
create policy write_varieties on public.cfo_drive_varieties for update to authenticated
  using ((select public.user_can('can_edit_drive_mode'))) with check ((select public.user_can('can_edit_drive_mode')));
create policy write_stock on public.cfo_stock_items for update to authenticated
  using ((select public.user_can('can_edit_stockroom'))) with check ((select public.user_can('can_edit_stockroom')));
create policy create_que on public.cfo_que_items for insert to authenticated
  with check ((select public.user_can('can_edit_que')));
create policy write_que on public.cfo_que_items for update to authenticated
  using ((select public.user_can('can_edit_que'))) with check ((select public.user_can('can_edit_que')));
create policy delete_que on public.cfo_que_items for delete to authenticated
  using ((select public.user_can('can_edit_que')));
create policy read_varieties on public.cfo_drive_varieties for select to authenticated
  using ((select public.current_user_role()) is not null);
create policy read_rows on public.cfo_drive_rows for select to authenticated
  using ((select public.current_user_role()) is not null);
create policy read_stock on public.cfo_stock_items for select to authenticated
  using ((select public.current_user_role()) is not null);
create policy read_que on public.cfo_que_items for select to authenticated
  using ((select public.current_user_role()) is not null);

-- Keep supplementary row evaluations and crop statuses under their canonical owners.
create table public.cfo_workspace_rows (
  id text primary key, tab text not null, payload jsonb not null,
  check (tab in ('Crop_Blocks','App_Settings','Zones','Irrigation_Zones','Schedule_Tasks',
    'Containers_Supplies','Woodshop_SKUs','Labor_Logs','Store_Orders')),
  check (jsonb_typeof(payload)='object' and (payload ? (case when tab='App_Settings' then 'key' else 'id' end))),
  check (id=tab||':'||(case when tab='App_Settings' then payload->>'key' else payload->>'id' end)),
  check (tab<>'App_Settings' or (payload->>'key' <> 'cfo_que_items_json'
    and payload->>'key' not like 'cfo_pickup_plant_progress_json%'))
);
alter table public.cfo_workspace_rows enable row level security;
revoke all on public.cfo_workspace_rows from public,anon,authenticated;
grant select,insert,update on public.cfo_workspace_rows to authenticated;
create function ops_private.workspace_allowed(section text,record_key text) returns boolean
language sql stable security invoker set search_path='' as $$
  select public.user_can(case section
    when 'Crop_Blocks' then 'can_edit_drive_mode'
    when 'Schedule_Tasks' then 'can_edit_schedule'
    when 'Containers_Supplies' then 'can_edit_inventory'
    when 'Labor_Logs' then 'can_edit_labor'
    when 'Woodshop_SKUs' then 'can_edit_woodshop'
    when 'Store_Orders' then 'can_edit_storefront'
    when 'App_Settings' then case
      when record_key='canonical_evals_json' or record_key like 'farm_evidence_%' then 'can_edit_drive_mode'
      else 'can_edit_table_management' end
    else 'can_edit_map_zones' end)
$$;
revoke all on function ops_private.workspace_allowed(text,text) from public,anon;
grant execute on function ops_private.workspace_allowed(text,text) to authenticated;
create policy workspace_read on public.cfo_workspace_rows for select to authenticated
  using ((select public.current_user_role()) is not null);
create policy workspace_write on public.cfo_workspace_rows for insert to authenticated
  with check (ops_private.workspace_allowed(tab,payload->>'key'));
create policy workspace_change on public.cfo_workspace_rows for update to authenticated
  using (ops_private.workspace_allowed(tab,payload->>'key')) with check (ops_private.workspace_allowed(tab,payload->>'key'));
alter publication supabase_realtime add table public.cfo_drive_rows, public.cfo_workspace_rows, public.user_access;
