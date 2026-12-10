-- 로그인한 플레이어의 끝난 한 판(기록)과 순위표.
-- 기록은 save_record로만 만들 수 있고, 만든 뒤에는 고치거나 지울 수 없다.

create table public.records (
  -- 클라이언트가 한 판마다 만든 값. 같은 판을 다시 저장해도 한 줄만 남는다.
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null,
  correct integer not null,
  handled integer not null,
  strikes integer not null,
  missed integer not null,
  reason text not null,
  -- 처리한 서류가 없으면 null.
  accuracy smallint generated always as (
    case when handled = 0 then null else round(correct * 100.0 / handled)::smallint end
  ) stored,
  created_at timestamptz not null default now(),
  constraint records_score_range check (score >= 0),
  constraint records_handled_range check (handled >= 0 and correct between 0 and handled),
  constraint records_strikes_range check (strikes between 0 and 3),
  constraint records_missed_range check (missed >= 0),
  constraint records_reason_valid check (
    reason in ('time', 'strikes') and (reason <> 'strikes' or strikes = 3)
  )
);

create index records_user_created_idx on public.records (user_id, created_at desc);
create index records_user_best_idx on public.records (user_id, score desc);

alter table public.records enable row level security;

-- 본인의 기록만 읽을 수 있다. 쓰기는 save_record만 한다.
create policy "records_select_own" on public.records
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.records from anon, authenticated;
grant select on public.records to authenticated;

-- 한 판을 본인 계정으로 저장하고, 저장 전의 이전 최고 점수(없으면 null)를 돌려준다.
create function public.save_record(
  p_id uuid,
  p_score integer,
  p_correct integer,
  p_handled integer,
  p_strikes integer,
  p_missed integer,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  insert into public.records (id, user_id, score, correct, handled, strikes, missed, reason)
  values (p_id, uid, p_score, p_correct, p_handled, p_strikes, p_missed, p_reason)
  on conflict (id) do nothing;

  -- 같은 판을 다시 저장해도 같은 값이 나오도록 이 판은 빼고 센다.
  return (
    select max(r.score) from public.records r
    where r.user_id = uid and r.id <> p_id
  );
end;
$$;

revoke all on function public.save_record(uuid, integer, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.save_record(uuid, integer, integer, integer, integer, integer, text) to authenticated;

-- 플레이어별 최고 기록 1건. 점수, 정확도, 먼저 달성한 순으로 가른다.
create function private.ranked_bests()
returns table (
  rank bigint,
  record_id uuid,
  user_id uuid,
  nickname text,
  accuracy smallint,
  score integer,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    row_number() over (
      order by b.score desc, b.accuracy desc nulls last, b.created_at asc, b.user_id
    ),
    b.id, b.user_id, p.nickname, b.accuracy, b.score, b.created_at
  from (
    select distinct on (r.user_id) r.*
    from public.records r
    order by r.user_id, r.score desc, r.accuracy desc nulls last, r.created_at asc
  ) b
  join public.profiles p on p.id = b.user_id;
$$;

revoke all on function private.ranked_bests() from public, anon, authenticated;

-- 순위표 상위 20명. 로그인하지 않은 사람도 부를 수 있다.
create function public.leaderboard_top()
returns table (
  rank bigint,
  nickname text,
  accuracy smallint,
  score integer,
  is_me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.rank, t.nickname, t.accuracy, t.score, t.user_id = (select auth.uid())
  from private.ranked_bests() t
  where t.rank <= 20
  order by t.rank;
$$;

revoke all on function public.leaderboard_top() from public;
grant execute on function public.leaderboard_top() to anon, authenticated;

-- 내 최고 기록과 전체 순위. 저장된 판이 없으면 한 줄도 없다.
create function public.my_standing()
returns table (
  rank bigint,
  record_id uuid,
  nickname text,
  accuracy smallint,
  score integer,
  achieved_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.rank, t.record_id, t.nickname, t.accuracy, t.score, t.created_at
  from private.ranked_bests() t
  where t.user_id = (select auth.uid());
$$;

revoke all on function public.my_standing() from public, anon;
grant execute on function public.my_standing() to authenticated;
