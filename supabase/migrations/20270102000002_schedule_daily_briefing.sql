-- One active request per name, even if two agents submit concurrently.
create unique index shopping_active_name on public.shopping_items (lower(btrim(item_name)))
where status in ('approved', 'pending_approval');

-- Runs after enforce_shopping. Record both purchases in the same atomic UPDATE.
create function public.finish_shopping_purchase() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.last_purchased_at := now();
  if old.category = 'staple' then
    new.status := 'approved';
  end if;
  return new;
end;
$$;
revoke all on function public.finish_shopping_purchase() from public, anon, authenticated;
create trigger finish_shopping_purchase before update of status on public.shopping_items
for each row when (old.status = 'approved' and new.status = 'purchased')
execute function public.finish_shopping_purchase();

-- pg_net queues HTTP headers. Send only a one-minute, briefing-scoped JWT.
-- The signing secret and the function URL stay in Vault.
select cron.schedule(
  'cfo-daily-briefing',
  '30 11,12 * * *',
  $job$
    with scheduled as (
      select floor(extract(epoch from now()))::bigint as issued
      where to_char(now() at time zone 'America/Chicago', 'HH24:MI') = '06:30'
    ), claims as (
      select json_build_object(
        'iss', 'cfo-cron', 'aud', 'daily-briefing', 'iat', issued, 'exp', issued + 60
      )::text as payload from scheduled
    ), tokens as (
      select 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' ||
        translate(encode(convert_to(payload, 'UTF8'), 'base64'), E'+/=\n', '-_') as signing_input
      from claims
    )
    select net.http_post(
      url := endpoint.decrypted_secret,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || signing_input || '.' ||
          translate(encode(extensions.hmac(signing_input, signing.decrypted_secret, 'sha256'),
                           'base64'), E'+/=\n', '-_')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 45000
    )
    from tokens
    join vault.decrypted_secrets endpoint on endpoint.name = 'cfo_daily_briefing_url'
    join vault.decrypted_secrets signing on signing.name = 'cfo_briefing_signing_key';
  $job$
);
