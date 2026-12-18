-- Knowable — expiring QR connect codes. Run after 0001–0006.
--
-- QR bump (app/qr.tsx) used to show `knowable:<profile id>`. A profile id
-- never changes, so a screenshot of someone's code let anyone connect with
-- them later. Worse, `confirm_connection` could be called straight from the
-- client with any profile id (search_profiles hands those out), so a stranger
-- didn't even need a screenshot.
--
-- 1. `connect_codes`: random codes that expire after 5 minutes. Showing your
--    code again replaces the old one, so an old screenshot stops working
--    straight away. No RLS policies on purpose: only the functions below touch
--    the table.
-- 2. `issue_connect_code` / `preview_connect_code` / `redeem_connect_code`:
--    show yours, look up who a scanned code belongs to, connect.
-- 3. Clients can no longer call `confirm_connection` directly. Every way to
--    connect now goes through something the other person did: accepting a
--    request (`accept_request`), an SMS invite they sent
--    (`claim_pending_connection`), or a code they showed in the last 5
--    minutes (`redeem_connect_code`). Those are security definer, so they can
--    still call it. NFC bump in a live build sends a connect request instead
--    (src/store/useStore.ts).
--
-- Not destructive: it adds a table and functions and narrows a permission.
-- Idempotent like the earlier migrations.

-- 1. Codes ------------------------------------------------------------------

create table if not exists public.connect_codes (
  code text primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists connect_codes_owner_idx on public.connect_codes (owner_id);
create index if not exists connect_codes_expires_idx on public.connect_codes (expires_at);

alter table public.connect_codes enable row level security;
-- Deliberately no policies: clients reach codes only through the RPCs below.

-- 2. RPCs -------------------------------------------------------------------

-- Gives the caller a fresh code, valid for 5 minutes, and retires any code
-- they showed before (and expired codes generally, to keep the table small).
create or replace function public.issue_connect_code()
returns table(connect_code text, valid_until timestamptz)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  me   uuid := auth.uid();
  c    text := replace(gen_random_uuid()::text, '-', '');
  till timestamptz := now() + interval '5 minutes';
begin
  if me is null then raise exception 'not authenticated'; end if;

  delete from public.connect_codes cc
   where cc.owner_id = me or cc.expires_at < now();

  insert into public.connect_codes (code, owner_id, expires_at)
  values (c, me, till);

  return query select c, till;
end;
$function$;

-- Who a scanned code belongs to, for the "Connect with <name>?" step. Same
-- shape as get_profile_preview. Empty when the code is unknown, expired, or
-- the caller's own.
create or replace function public.preview_connect_code(p_code text)
returns table(id uuid, name text, avatar_bg text, photo_url text, top_hobbies text[], hobbies text[])
language sql
security definer
set search_path to 'public'
as $function$
  select p.id, p.name, p.avatar_bg, p.photo_url, p.top_hobbies, p.hobbies
  from public.connect_codes cc
  join public.profiles p on p.id = cc.owner_id
  where auth.uid() is not null
    and cc.code = p_code
    and cc.expires_at > now()
    and cc.owner_id <> auth.uid();
$function$;

-- Connects the caller with the code's owner. A code works for anyone who
-- scans it while it's valid (so you can show it to three people at a table),
-- then stops.
create or replace function public.redeem_connect_code(p_code text, my_shares text[] default '{}'::text[])
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  me    uuid := auth.uid();
  code_owner uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;

  select cc.owner_id into code_owner
    from public.connect_codes cc
   where cc.code = p_code and cc.expires_at > now();

  if code_owner is null then raise exception 'code expired or not found'; end if;
  if code_owner = me then raise exception 'cannot redeem your own code'; end if;

  return public.confirm_connection(code_owner, my_shares, 'qr');
end;
$function$;

revoke all on function public.issue_connect_code() from public, anon;
revoke all on function public.preview_connect_code(text) from public, anon;
revoke all on function public.redeem_connect_code(text, text[]) from public, anon;
grant execute on function public.issue_connect_code() to authenticated;
grant execute on function public.preview_connect_code(text) to authenticated;
grant execute on function public.redeem_connect_code(text, text[]) to authenticated;

-- 3. No more direct confirm_connection ---------------------------------------

-- The functions that call it (accept_request, claim_pending_connection,
-- redeem_connect_code) are security definer, so they run as the function
-- owner and keep working.
revoke all on function public.confirm_connection(uuid, text[], text) from public, anon, authenticated;
