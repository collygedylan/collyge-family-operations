create extension if not exists http with schema extensions;
create schema social_private;
revoke all on schema social_private from public, anon;
grant usage on schema social_private to authenticated;

create table public.cfo_wall_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users,
  body text not null default '' check (length(body) <= 4000),
  media_items jsonb not null default '[]' check (jsonb_array_length(media_items) <= 6),
  location_tag text not null default 'Family'
    check (location_tag in ('Block 1','Wood Shop','Green House','Well House','Family')),
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  check (trim(body) <> '' or jsonb_array_length(media_items) > 0)
);
create table public.cfo_wall_reactions (
  post_id uuid references public.cfo_wall_posts on delete cascade,
  user_id uuid default auth.uid() references auth.users,
  reaction text not null check (reaction in ('like','love','haha','wow','congrats','care')),
  primary key (post_id,user_id)
);
create table public.cfo_wall_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.cfo_wall_posts on delete cascade,
  author_id uuid not null default auth.uid() references auth.users,
  body text not null check (length(trim(body)) between 1 and 4000),
  parent_comment_id uuid,
  created_at timestamptz not null default now(),
  unique (post_id,id),
  foreign key (post_id,parent_comment_id) references public.cfo_wall_comments(post_id,id) on delete cascade,
  check (parent_comment_id is distinct from id)
);
create table public.cfo_stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users,
  media_path text unique not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '24 hours'
);
create table public.cfo_story_views (
  story_id uuid references public.cfo_stories on delete cascade,
  viewer_id uuid default auth.uid() references auth.users,
  primary key (story_id,viewer_id)
);
create table public.cfo_snaps (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references auth.users,
  media_path text unique not null,
  seconds smallint not null check (seconds in (3,5,10)),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '24 hours'
);
create table public.cfo_snap_recipients (
  snap_id uuid references public.cfo_snaps on delete cascade,
  recipient_id uuid references auth.users,
  sender_id uuid not null references auth.users,
  status text not null default 'delivered' check (status in ('delivered','opened','replayed')),
  opened_at timestamptz,
  expires_at timestamptz not null,
  primary key (snap_id,recipient_id)
);
create table public.cfo_snap_streaks (
  user_a uuid references auth.users, user_b uuid references auth.users,
  streak_count integer not null default 0, last_mutual_snap_date date,
  sent_a date, sent_b date,
  primary key (user_a,user_b), check (user_a < user_b)
);
create index wall_new on public.cfo_wall_posts(created_at desc,id desc);
create index wall_feed on public.cfo_wall_posts(is_pinned desc,created_at desc,id desc);
create index wall_media on public.cfo_wall_posts using gin(media_items);
create index wall_author on public.cfo_wall_posts(author_id);
create index reaction_owner on public.cfo_wall_reactions(user_id);
create index comment_parent on public.cfo_wall_comments(post_id,parent_comment_id);
create index comment_author on public.cfo_wall_comments(author_id);
create index comment_date on public.cfo_wall_comments(created_at desc);
create index story_date on public.cfo_stories(created_at desc);
create index story_owner on public.cfo_stories(author_id);
create index story_viewers on public.cfo_story_views(viewer_id);
create index snaps_date on public.cfo_snaps(created_at desc);
create index snaps_sender on public.cfo_snaps(sender_id);
create index snaps_inbox on public.cfo_snap_recipients(recipient_id,expires_at);
create index snaps_outbox on public.cfo_snap_recipients(sender_id);
create index streak_partner on public.cfo_snap_streaks(user_b);

do $$
declare t text;
begin
  foreach t in array array['cfo_wall_posts','cfo_wall_reactions','cfo_wall_comments','cfo_stories',
    'cfo_story_views','cfo_snaps','cfo_snap_recipients','cfo_snap_streaks'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('alter publication supabase_realtime add table public.%I',t);
    execute format('create policy family_gate on public.%I as restrictive for all to authenticated
      using ((select public.current_user_role()) is not null)',t);
  end loop;
end $$;
create policy feed on public.cfo_wall_posts for select to authenticated using (true);
create policy reactions on public.cfo_wall_reactions for select to authenticated using (true);
create policy comments on public.cfo_wall_comments for select to authenticated using (true);
create policy story on public.cfo_stories for select to authenticated using (expires_at > now());
create policy viewers on public.cfo_story_views for select to authenticated using (
  viewer_id = (select auth.uid()) or exists (select 1 from public.cfo_stories s
    where s.id = story_id and s.author_id = (select auth.uid())));
create policy direct on public.cfo_snap_recipients for select to authenticated
  using ((select auth.uid()) in (recipient_id,sender_id));
create policy sent on public.cfo_snaps for select to authenticated using (
  sender_id = (select auth.uid()) or exists (select 1 from public.cfo_snap_recipients r
    where r.snap_id = id and r.recipient_id = (select auth.uid())));
create policy pairs on public.cfo_snap_streaks for select to authenticated
  using ((select auth.uid()) in (user_a,user_b));

grant insert(body,media_items,location_tag,is_pinned) on public.cfo_wall_posts to authenticated;
grant insert(post_id,user_id,reaction),update(post_id,user_id,reaction),delete on public.cfo_wall_reactions to authenticated;
grant insert(post_id,parent_comment_id,body) on public.cfo_wall_comments to authenticated;
grant insert(media_path) on public.cfo_stories to authenticated;
grant insert(story_id,viewer_id) on public.cfo_story_views to authenticated;
create policy compose on public.cfo_wall_posts for insert to authenticated with check (
  author_id = (select auth.uid()) and (not is_pinned or (select public.current_user_role()) = 'admin'));
create policy react on public.cfo_wall_reactions for insert to authenticated with check (user_id = (select auth.uid()));
create policy change_reaction on public.cfo_wall_reactions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy unreact on public.cfo_wall_reactions for delete to authenticated using (user_id = (select auth.uid()));
create policy reply on public.cfo_wall_comments for insert to authenticated with check (author_id = (select auth.uid()));
create policy share_story on public.cfo_stories for insert to authenticated with check (author_id = (select auth.uid()));
create policy see_story on public.cfo_story_views for insert to authenticated with check (
  viewer_id = (select auth.uid()) and exists(select 1 from public.cfo_stories where id = story_id));

create function social_private.roster() returns table(id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select user_id,display_name from public.user_access
  where is_active and user_id is not null and (select public.current_user_role()) is not null
$$;
create view public.cfo_social_members with (security_invoker=true) as
  select id,name from social_private.roster();
grant select on public.cfo_social_members to authenticated;
create policy family_presence_read on realtime.messages for select to authenticated using (
  extension='presence' and (select realtime.topic())='cfo-social' and (select public.current_user_role()) is not null);
create policy family_presence_write on realtime.messages for insert to authenticated with check (
  extension='presence' and (select realtime.topic())='cfo-social' and (select public.current_user_role()) is not null);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
select b,b,false,2500000,array['image/webp','video/webm','video/mp4']
from unnest(array['cfo-wall-media','cfo-snaps']) b;
create function social_private.space_available() returns boolean
language sql stable security definer set search_path='' as $$
  select public.current_user_role() is not null and coalesce(sum((metadata->>'size')::bigint),0)<950000000
  from storage.objects
$$;
create policy social_upload on storage.objects for insert to authenticated with check (
  (select social_private.space_available()) and split_part(name,'/',1)=(select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/(wall|story|snap)/[0-9a-f-]{36}[.](webp|webm|mp4)$'
  and ((bucket_id='cfo-snaps' and split_part(name,'/',2)='snap')
    or (bucket_id='cfo-wall-media' and split_part(name,'/',2) in ('wall','story'))));
create policy shared_media on storage.objects for select to authenticated using (
  bucket_id='cfo-wall-media' and (select public.current_user_role()) is not null and (
    exists(select 1 from public.cfo_wall_posts p where p.media_items ? objects.name)
    or exists(select 1 from public.cfo_stories s where s.media_path=objects.name and s.expires_at>now())));

create function social_private.validate_media() returns trigger language plpgsql security definer set search_path='' as $$
declare paths jsonb; object_name text; folder text := tg_argv[0];
begin
  if auth.uid() is null or public.current_user_role() is null then raise exception 'Not a member'; end if;
  if folder='wall' then paths := new.media_items;
  else paths := jsonb_build_array(new.media_path); end if;
  for object_name in select jsonb_array_elements_text(paths) loop
    if not exists(select 1 from storage.objects o where o.name=object_name and o.owner_id=auth.uid()::text
      and split_part(o.name,'/',2)=folder
      and o.bucket_id=case when folder='snap' then 'cfo-snaps' else 'cfo-wall-media' end
      and (o.metadata->>'size')::int <= case when o.name like '%.webp' then 180000 else 2500000 end)
    then raise exception 'Invalid media'; end if;
  end loop;
  return new;
end $$;
create trigger check_post before insert on public.cfo_wall_posts for each row execute function social_private.validate_media('wall');
create trigger check_story before insert on public.cfo_stories for each row execute function social_private.validate_media('story');
create trigger check_snap before insert on public.cfo_snaps for each row execute function social_private.validate_media('snap');

create function social_private.send_snap(path text,timer integer,recipients uuid[]) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); sent uuid; expiry timestamptz; peer uuid;
  today date := (now() at time zone 'America/Chicago')::date;
begin
  if public.current_user_role() is null or coalesce(cardinality(recipients),0) not between 1 and 50
    then raise exception 'Invalid audience'; end if;
  insert into public.cfo_snaps(media_path,seconds) values(path,timer) returning id,expires_at into sent,expiry;
  for peer in select distinct unnest(recipients) order by 1 loop
    if peer=actor or not exists(select 1 from social_private.roster() where id=peer)
      then raise exception 'Invalid recipient'; end if;
    insert into public.cfo_snap_recipients(snap_id,sender_id,recipient_id,expires_at) values(sent,actor,peer,expiry);
    insert into public.cfo_snap_streaks as s(user_a,user_b,sent_a,sent_b)
      values(least(actor,peer),greatest(actor,peer),case when actor<peer then today end,case when actor>peer then today end)
      on conflict(user_a,user_b) do update set sent_a=coalesce(excluded.sent_a,s.sent_a),sent_b=coalesce(excluded.sent_b,s.sent_b);
    update public.cfo_snap_streaks set last_mutual_snap_date=today,
      streak_count=case when last_mutual_snap_date=today-1 then streak_count+1 else 1 end
      where user_a=least(actor,peer) and user_b=greatest(actor,peer) and sent_a=today and sent_b=today
        and last_mutual_snap_date is distinct from today;
  end loop;
  return sent;
end $$;
create function public.send_snap(path text,timer integer,recipients uuid[]) returns uuid
language sql security invoker set search_path='' as $$select social_private.send_snap(path,timer,recipients)$$;

-- Storage must delete the underlying bytes. Never delete Storage metadata directly.
create function social_private.storage_request(verb text,endpoint text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare origin text; token text; response extensions.http_response;
begin
  select decrypted_secret into strict origin from vault.decrypted_secrets where name='cfo_social_origin';
  select decrypted_secret into strict token from vault.decrypted_secrets where name='cfo_social_storage_service';
  response := extensions.http((verb::extensions.http_method, origin||'/storage/v1/object/'||endpoint,
    array[extensions.http_header('Authorization','Bearer '||token),extensions.http_header('apikey',token)],
    'application/json',payload::text)::extensions.http_request);
  if response.status not between 200 and 299 then raise exception 'Storage unavailable (%)',response.status; end if;
  return response.content::jsonb;
end $$;

create function social_private.open_snap(target uuid,replay boolean) returns text
language plpgsql security definer set search_path='' as $$
declare receipt public.cfo_snap_recipients%rowtype; path text; ticket text;
begin
  if public.current_user_role() is null then raise exception 'Not a member'; end if;
  select snap_id,recipient_id,sender_id,status,opened_at,expires_at into strict receipt
    from public.cfo_snap_recipients where snap_id=target and recipient_id=auth.uid() and expires_at>now() for update;
  if replay and receipt.status='opened' and receipt.opened_at>now()-interval '60 seconds' then
    update public.cfo_snap_recipients set status='replayed' where snap_id=target and recipient_id=auth.uid();
    return 'replayed';
  end if;
  if replay or receipt.status<>'delivered' then raise exception 'Already opened'; end if;
  select media_path into strict path from public.cfo_snaps where id=target;
  ticket := social_private.storage_request('POST','sign/cfo-snaps/'||path,'{"expiresIn":60}') ->> 'signedURL';
  if ticket is null then raise exception 'Missing ticket'; end if;
  update public.cfo_snap_recipients set status='opened',opened_at=clock_timestamp()
    where snap_id=target and recipient_id=auth.uid();
  return ticket;
end $$;
create function public.open_snap(target uuid,replay boolean default false) returns text
language sql security invoker set search_path='' as $$select social_private.open_snap(target,replay)$$;

create function social_private.sweep() returns integer language plpgsql security definer set search_path='' as $$
declare batch record; removed integer := 0;
begin
  if session_user <> 'postgres' and public.current_user_role() is null then raise exception 'Not a member'; end if;
  if not pg_try_advisory_xact_lock(7281192) then return 0; end if;
  for batch in
    with candidates as (
      select o.bucket_id,o.name from storage.objects o
      left join public.cfo_snaps n on o.bucket_id='cfo-snaps' and n.media_path=o.name
      left join public.cfo_stories s on o.bucket_id='cfo-wall-media' and s.media_path=o.name
      where (n.id is not null and (n.expires_at<=now() or not exists(
        select 1 from public.cfo_snap_recipients r where r.snap_id=n.id and r.status='delivered')))
      or s.expires_at<=now()
      or (o.bucket_id in ('cfo-wall-media','cfo-snaps') and n.id is null and s.id is null
        and o.created_at < now()-interval '24 hours'
        and not exists(select 1 from public.cfo_wall_posts p where p.media_items ? o.name))
      order by o.created_at limit 500
    ) select bucket_id,array_agg(name) paths from candidates group by bucket_id
  loop
    perform social_private.storage_request('DELETE',batch.bucket_id,jsonb_build_object('prefixes',batch.paths));
    removed := removed + cardinality(batch.paths);
  end loop;
  delete from public.cfo_stories where expires_at<=now();
  delete from public.cfo_snaps where expires_at<=now();
  return removed;
end $$;
create function public.purge_viewed_and_expired_snaps() returns integer
language sql security invoker set search_path='' as $$select social_private.sweep()$$;
revoke execute on all functions in schema social_private from public,anon,authenticated;
grant execute on function social_private.space_available(),social_private.roster(), social_private.sweep(), social_private.send_snap(text,integer,uuid[]),
  social_private.open_snap(uuid,boolean) to authenticated;
revoke execute on function public.purge_viewed_and_expired_snaps(),public.send_snap(text,integer,uuid[]),
  public.open_snap(uuid,boolean) from public,anon;
grant execute on function public.purge_viewed_and_expired_snaps(),public.send_snap(text,integer,uuid[]),
  public.open_snap(uuid,boolean) to authenticated;
select cron.schedule('cfo-social-sweep','17 9 * * *','select public.purge_viewed_and_expired_snaps()');
