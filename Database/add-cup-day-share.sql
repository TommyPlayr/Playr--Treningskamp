begin;

alter table public.cup_events
  add column arrival_minutes integer not null default 30 check (arrival_minutes between 0 and 180),
  add column pitch_map_url text check (pitch_map_url is null or pitch_map_url ~ '^https://[^[:space:]]+$');

create table public.cup_day_links (
  cup_id uuid not null references public.cup_events on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  token uuid unique not null default gen_random_uuid(),
  primary key (cup_id, team_id)
);
alter table public.cup_day_links enable row level security;
revoke all on public.cup_day_links from public, anon, authenticated;

create function public.cup_my_day_link(target_cup uuid, target_team uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare result uuid;
begin
  if not exists (
    select 1 from public.cup_events c
    join public.cup_registrations r on r.cup_id=c.id and r.team_id=target_team
    join public.teams t on t.id=r.team_id and t.user_id=auth.uid()
    where c.id=target_cup and c.public_listing and c.published_revision is not null
      and c.draft_revision=c.published_revision
      and exists (select 1 from jsonb_array_elements(c.draft->'matches') m
        where m->'team_keys' ? target_team::text)
  ) then return null; end if;
  insert into public.cup_day_links (cup_id,team_id) values (target_cup,target_team) on conflict do nothing;
  select token into result from public.cup_day_links where cup_id=target_cup and team_id=target_team;
  return result;
end;
$$;
revoke all on function public.cup_my_day_link(uuid,uuid) from public, anon;
grant execute on function public.cup_my_day_link(uuid,uuid) to authenticated;

create function public.cup_shared_day(link_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('title',c.title,'address',c.venue_address,'map',c.pitch_map_url,
    'arrival', schedule.first_match - make_interval(mins => c.arrival_minutes),'team',schedule.name,'matches',schedule.matches)
  from public.cup_day_links l join public.cup_events c on c.id=l.cup_id
  join public.cup_registrations r on r.cup_id=c.id and r.team_id=l.team_id
  cross join lateral (
    select min((p->>'starts_at')::timestamptz) as first_match,
      min(case when d->'team_keys'->>0=l.team_id::text then p->>'home' else p->>'away' end) as name,
      jsonb_agg(jsonb_build_object('startsAt',p->>'starts_at','endsAt',p->>'ends_at',
        'pitch',p->>'pitch','sponsor',p->>'sponsor_name',
        'opponent',case when d->'team_keys'->>0=l.team_id::text then p->>'away' else p->>'home' end)
        order by (p->>'starts_at')::timestamptz) as matches
    from jsonb_array_elements(c.published->'matches') with ordinality pub(p,n)
    join jsonb_array_elements(c.draft->'matches') with ordinality draft(d,n) using(n)
    where d->'team_keys' ? l.team_id::text
  ) schedule
  where l.token=link_token and c.public_listing and c.published_revision is not null
    and c.draft_revision=c.published_revision and schedule.first_match is not null;
$$;
revoke all on function public.cup_shared_day(uuid) from public, anon, authenticated;
grant execute on function public.cup_shared_day(uuid) to service_role;

create function public.cup_day_info(target_cup uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('minutes',c.arrival_minutes,'map',c.pitch_map_url)
  from public.cup_events c join public.cup_organizers o on o.cup_id=c.id and o.user_id=auth.uid()
  where c.id=target_cup;
$$;
revoke all on function public.cup_day_info(uuid) from public, anon;
grant execute on function public.cup_day_info(uuid) to authenticated;

create function public.cup_set_day_info(target_cup uuid, minutes_before integer, map_url text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.cup_events c set arrival_minutes=minutes_before, pitch_map_url=nullif(btrim(map_url),'')
    where c.id=target_cup and exists (select 1 from public.cup_organizers o
      where o.cup_id=c.id and o.user_id=auth.uid());
  if not found then raise insufficient_privilege; end if;
end;
$$;
revoke all on function public.cup_set_day_info(uuid,integer,text) from public, anon;
grant execute on function public.cup_set_day_info(uuid,integer,text) to authenticated;

-- The TestFlight preview uses synthetic contacts and never claims or sends mail.
create function public.cup_preview_test_mail(target_cup uuid, target_group text, target_pool integer)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('enabled',false,'confirmation','','recipients',
    coalesce((select jsonb_agg(jsonb_build_object('team',t.name,'status','new',
      'email',case when t.n % 3 <> 0 then 'lag-' || t.n || '@example.invalid' end) order by t.n)
      from jsonb_array_elements_text(p->'teams') with ordinality t(name,n)), '[]'::jsonb))
  from public.cup_events c
  cross join lateral jsonb_array_elements(c.draft->'puljer') p
  where c.id=target_cup and c.id::text like '874188b6-190a-47e5-9000-%'
    and not c.public_listing and not c.registration_open and c.published_revision is null
    and c.draft_revision=c.revision
    and p->>'group'=target_group and p->>'number'=target_pool::text
    and exists (select 1 from public.cup_organizers o where o.cup_id=c.id and o.user_id=auth.uid())
    and not exists (select 1 from public.cup_registrations r where r.cup_id=c.id and r.team_id is not null);
$$;
revoke all on function public.cup_preview_test_mail(uuid,text,integer) from public, anon;
grant execute on function public.cup_preview_test_mail(uuid,text,integer) to authenticated;

commit;
