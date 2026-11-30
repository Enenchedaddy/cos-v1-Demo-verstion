-- Additive social-integration metadata and origin-bound OAuth state.
-- This preserves the existing Instagram tables, RLS, roles and provider flow.

alter table public.cs_social_accounts
  add column display_name text,
  add column granted_scopes text[] not null default '{}',
  add column last_successful_sync_at timestamptz;

alter table private.cs_publisher_oauth
  add column return_origin text;

comment on column public.cs_social_accounts.display_name is 'Provider profile display name; never used for authorization.';
comment on column public.cs_social_accounts.granted_scopes is 'Scopes recorded after a successful provider authorization; never used as the sole authorization boundary.';
comment on column public.cs_social_accounts.last_successful_sync_at is 'Last successful provider profile or data synchronization.';
comment on column private.cs_publisher_oauth.return_origin is 'Exact allowlisted application origin bound to this single-use OAuth state.';

create or replace function private.cs_publisher_oauth_rate_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.actor_id::text, 0));
  if (select count(*) from private.cs_publisher_oauth
       where actor_id = new.actor_id and consumed_at is null and expires_at > now()) >= 5 then
    raise exception 'Too many active connection requests. Wait for an earlier request to expire.';
  end if;
  return new;
end;
$$;

revoke all on function private.cs_publisher_oauth_rate_limit() from public, anon, authenticated;
create trigger cs_publisher_oauth_rate_limit_before_insert
before insert on private.cs_publisher_oauth
for each row execute function private.cs_publisher_oauth_rate_limit();

create or replace function public.cs_publisher_begin_oauth(p_actor_id uuid, p_brand_id uuid, p_state_hash text, p_return_origin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare brand public.cs_brands%rowtype;
begin
  if coalesce(p_state_hash, '') !~ '^[a-f0-9]{64}$'
     or char_length(coalesce(p_return_origin, '')) > 2048
     or (coalesce(p_return_origin, '') !~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$'
         and coalesce(p_return_origin, '') !~ '^http://(localhost|127[.]0[.]0[.]1|\[::1\])(:[0-9]{1,5})?$') then
    raise exception 'Invalid OAuth origin';
  end if;

  if p_actor_id is null or not exists (
    select 1 from public.profiles where id = p_actor_id and status = 'active'
  ) then
    raise exception 'Active COS account required' using errcode = '42501';
  end if;

  select * into brand from public.cs_brands where id = p_brand_id;
  if brand.id is null or not private.cs_publisher_role(
    p_actor_id, brand.workspace_id, brand.client_id, brand.id, array['CS_MANAGER','MODULE_ADMIN']
  ) then
    raise exception 'Connection management is not authorized for this brand' using errcode = '42501';
  end if;

  insert into private.cs_publisher_oauth(state_hash, actor_id, brand_id, expires_at, return_origin)
  values (p_state_hash, p_actor_id, brand.id, now() + interval '10 minutes', p_return_origin);
end;
$$;

create or replace function public.cs_publisher_consume_oauth_state(p_state_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare destination text;
begin
  if coalesce(p_state_hash, '') !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid OAuth state';
  end if;

  update private.cs_publisher_oauth
     set consumed_at = now()
   where state_hash = p_state_hash
     and consumed_at is null
     and expires_at > now()
     and return_origin is not null
  returning return_origin into destination;
  if destination is null then raise exception 'Connection request expired or already used'; end if;
  return destination;
end;
$$;

revoke all on function public.cs_publisher_begin_oauth(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.cs_publisher_consume_oauth_state(text) from public, anon, authenticated;
grant execute on function public.cs_publisher_begin_oauth(uuid, uuid, text, text) to service_role;
grant execute on function public.cs_publisher_consume_oauth_state(text) to service_role;

comment on function public.cs_publisher_begin_oauth(uuid, uuid, text, text) is 'Service-only: authorizes and creates an OAuth state bound to an exact validated application origin.';
comment on function public.cs_publisher_consume_oauth_state(text) is 'Service-only: atomically consumes an origin-bound OAuth state and returns its allowlisted destination.';
