create table if not exists public.corta_ai_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('transcription', 'clip_selection', 'youtube_analysis')),
  usage_date date not null default (now() at time zone 'utc')::date,
  units_used integer not null default 0 check (units_used >= 0),
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, action, usage_date)
);

alter table public.corta_ai_daily_usage enable row level security;
revoke all on table public.corta_ai_daily_usage from public, anon, authenticated, service_role;

create or replace function public.consume_corta_ai_quota(
  p_user_id uuid,
  p_action text,
  p_units integer,
  p_daily_limit integer,
  p_daily_request_limit integer
)
returns table (
  allowed boolean,
  remaining_units integer,
  remaining_requests integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usage public.corta_ai_daily_usage%rowtype;
  v_date date := (now() at time zone 'utc')::date;
begin
  if p_user_id is null
    or p_action is null or p_action not in ('transcription', 'clip_selection', 'youtube_analysis')
    or p_units is null or p_units < 1
    or p_daily_limit is null or p_daily_limit < 1
    or p_daily_request_limit is null or p_daily_request_limit < 1
    or p_units > p_daily_limit then
    raise exception 'invalid quota request';
  end if;

  insert into public.corta_ai_daily_usage as usage (
    user_id, action, usage_date, units_used, request_count, updated_at
  )
  values (p_user_id, p_action, v_date, p_units, 1, now())
  on conflict (user_id, action, usage_date)
  do update set
    units_used = usage.units_used + excluded.units_used,
    request_count = usage.request_count + 1,
    updated_at = now()
  where usage.units_used + excluded.units_used <= p_daily_limit
    and usage.request_count + 1 <= p_daily_request_limit
  returning * into v_usage;

  if found then
    return query select
      true,
      greatest(0, p_daily_limit - v_usage.units_used),
      greatest(0, p_daily_request_limit - v_usage.request_count);
    return;
  end if;

  select * into v_usage
  from public.corta_ai_daily_usage
  where user_id = p_user_id
    and action = p_action
    and usage_date = v_date;

  return query select
    false,
    greatest(0, p_daily_limit - coalesce(v_usage.units_used, 0)),
    greatest(0, p_daily_request_limit - coalesce(v_usage.request_count, 0));
end;
$$;

revoke all on function public.consume_corta_ai_quota(uuid, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_corta_ai_quota(uuid, text, integer, integer, integer) to service_role;
