create table public.cfo_plaid_items (
  id uuid primary key default gen_random_uuid(),
  institution_id text,
  institution_name text not null default 'Arvest Bank',
  item_id text unique not null,
  encrypted_access_token text not null,
  token_iv text not null,
  cursor text,
  status text not null default 'active' check (status in ('active','login_required','error')),
  error_code text,
  linked_by uuid references auth.users(id) on delete set null,
  last_synced_at timestamptz,
  last_ping_at timestamptz,
  sync_lease uuid,
  sync_started_at timestamptz,
  created_at timestamptz not null default now()
);
create index cfo_plaid_linked_by on public.cfo_plaid_items(linked_by);
alter table public.cfo_plaid_items enable row level security;
revoke all on public.cfo_plaid_items from public, anon, authenticated;
grant select, insert, update on public.cfo_plaid_items to service_role;

-- Preserve the original account_name, balance and captured_at columns and history.
alter table public.bank_snapshots
  add column plaid_account_id text unique,
  add column plaid_item_id uuid references public.cfo_plaid_items(id),
  add column mask text check (mask is null or mask ~ '^[0-9]{4}$'),
  add column official_name text,
  add column subtype text,
  add column available_cents bigint,
  add column current_cents bigint,
  add column iso_currency_code text default 'USD',
  add column synced_at timestamptz default now();
create index cfo_snapshot_item on public.bank_snapshots(plaid_item_id);
alter table public.bank_snapshots enable row level security;
drop policy if exists bank_admin on public.bank_snapshots;
revoke all on public.bank_snapshots from public, anon, authenticated;
grant select on public.bank_snapshots to authenticated;
grant select, insert, update on public.bank_snapshots to service_role;
create policy bank_vault_read on public.bank_snapshots for select to authenticated
  using ((select exists (
    select 1 from public.user_access u
    where u.user_id = (select auth.uid()) and u.role = 'admin' and u.is_active
      and u.can_view_finance_vault and u.email in ('collygedylan@gmail.com','clarissacollyge96@gmail.com')
  )));

-- Serialize the short reservation only. A failed paid call still consumes its slot.
create function public.cfo_begin_plaid_sync(target uuid, lease uuid, force_refresh boolean, live_ping boolean)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  item public.cfo_plaid_items;
begin
  perform pg_advisory_xact_lock(hashtext('cfo_plaid_ping'));
  select * into strict item from public.cfo_plaid_items where id = target for update;
  if item.sync_started_at > now() - interval '90 seconds' then return 'busy'; end if;
  if live_ping and exists (
    select 1 from public.cfo_plaid_items where last_ping_at > now() - interval '15 minutes'
  ) then return 'rate_limited'; end if;
  if not (live_ping or force_refresh) and item.last_synced_at > now() - interval '30 minutes'
    then return 'cached'; end if;
  update public.cfo_plaid_items set sync_lease = lease, sync_started_at = now(),
    last_ping_at = case when live_ping then now() else last_ping_at end
    where id = target;
  return 'reserved';
end;
$$;

-- Publish all accounts and their receipt atomically. An expired worker cannot overwrite a newer batch.
create function public.cfo_finish_plaid_sync(target uuid, lease uuid, institution text, accounts jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.cfo_plaid_items set last_synced_at = now(), institution_id = institution,
    status = 'active', error_code = null, sync_lease = null, sync_started_at = null
    where id = target and sync_lease = lease;
  if not found then raise exception 'Expired sync'; end if;
  insert into public.bank_snapshots (
    plaid_item_id, plaid_account_id, mask, account_name, official_name, subtype, available_cents,
    current_cents, iso_currency_code, balance, synced_at, captured_at
  )
  select target, a.plaid_account_id, a.mask, a.account_name, a.official_name, a.subtype,
    a.available_cents, a.current_cents, a.iso_currency_code,
    coalesce(a.current_cents, a.available_cents)::numeric / 100, now(), now()
  from jsonb_to_recordset(accounts) as a(plaid_account_id text, mask text, account_name text,
    official_name text, subtype text, available_cents bigint, current_cents bigint, iso_currency_code text)
  on conflict (plaid_account_id) do update set
    plaid_item_id = excluded.plaid_item_id, mask = excluded.mask, account_name = excluded.account_name,
    official_name = excluded.official_name, subtype = excluded.subtype, available_cents = excluded.available_cents,
    current_cents = excluded.current_cents, iso_currency_code = excluded.iso_currency_code,
    balance = excluded.balance, synced_at = excluded.synced_at, captured_at = excluded.captured_at;
end;
$$;
revoke all on function public.cfo_begin_plaid_sync(uuid,uuid,boolean,boolean),
  public.cfo_finish_plaid_sync(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.cfo_begin_plaid_sync(uuid,uuid,boolean,boolean),
  public.cfo_finish_plaid_sync(uuid,uuid,text,jsonb) to service_role;

-- Keep credentials out of pg_net. Reuse the existing internal signer with a dedicated
-- audience, one-minute lifetime and a fixed endpoint derived from the briefing URL.
select cron.schedule('cfo-plaid-arvest-sync', '15 12 * * *', $job$
  with scheduled as (
    select floor(extract(epoch from now()))::bigint as issued
    where exists (select 1 from public.cfo_plaid_items where status = 'active')
  ), claims as (
    select json_build_object('iss','cfo-cron','aud','plaid-arvest-sync',
      'iat',issued,'exp',issued + 60)::text as payload from scheduled
  ), tokens as (
    select 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' ||
      translate(encode(convert_to(payload, 'UTF8'),'base64'), E'+/=\n','-_') as signing_input
    from claims
  )
  select net.http_post(
    url := regexp_replace(endpoint.decrypted_secret, '/daily-briefing/?$', '/plaid-arvest-sync'),
    headers := jsonb_build_object('Content-Type','application/json',
      'Authorization','Bearer ' || signing_input || '.' ||
        translate(encode(extensions.hmac(signing_input, signing.decrypted_secret,'sha256'),
                         'base64'), E'+/=\n','-_')),
    body := '{"action":"cron_sync"}'::jsonb,
    timeout_milliseconds := 60000
  )
  from tokens
  join vault.decrypted_secrets endpoint on endpoint.name = 'cfo_daily_briefing_url'
  join vault.decrypted_secrets signing on signing.name = 'cfo_briefing_signing_key'
  where endpoint.decrypted_secret ~ '^https://[^/]+/functions/v1/daily-briefing/?$';
$job$);
