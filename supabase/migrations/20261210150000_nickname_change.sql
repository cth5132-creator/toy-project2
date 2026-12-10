-- 닉네임 변경과 금칙어.
-- 금칙어가 닉네임 어디에든 들어 있으면 가입과 변경이 모두 거절된다.
-- 비교할 때 대소문자, 공백, 특수문자를 무시한다.

create table public.banned_words (
  word text primary key,
  constraint banned_words_not_blank check (btrim(word) <> '')
);

-- 플레이어는 읽을 수 없다. 운영자가 SQL Editor에서 단어를 더하거나 뺀다.
alter table public.banned_words enable row level security;
revoke all on public.banned_words from anon, authenticated;

insert into public.banned_words (word) values
  ('씨발'), ('시발'), ('병신'), ('개새끼'), ('좆'), ('지랄'),
  ('섹스'), ('fuck'), ('shit'), ('bitch')
on conflict do nothing;

create function private.normalize_nickname(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(coalesce(value, ''), '[^[:alnum:]]', '', 'g'));
$$;

create function private.nickname_forbidden(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.banned_words w
    where private.normalize_nickname(w.word) <> ''
      and position(
        private.normalize_nickname(w.word) in private.normalize_nickname(candidate)
      ) > 0
  );
$$;

revoke all on function private.normalize_nickname(text) from public, anon, authenticated;
revoke all on function private.nickname_forbidden(text) from public, anon, authenticated;

-- 가입 트리거도 금칙어를 거절한다. 화면을 거치지 않는 직접 가입 요청도 막는다.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen text := btrim(coalesce(new.raw_user_meta_data ->> 'nickname', ''));
begin
  if private.nickname_forbidden(chosen) then
    raise exception 'nickname_forbidden';
  end if;
  insert into public.profiles (id, nickname) values (new.id, chosen);
  return new;
end;
$$;

-- 가입 화면이 제출 전에 닉네임을 쓸 수 있는지 묻는다: ok, taken, forbidden.
create function public.nickname_check(candidate text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.nickname_forbidden(btrim(candidate)) then 'forbidden'
    when exists (
      select 1 from public.profiles where lower(nickname) = lower(btrim(candidate))
    ) then 'taken'
    else 'ok'
  end;
$$;

revoke all on function public.nickname_check(text) from public;
grant execute on function public.nickname_check(text) to anon, authenticated;

-- 내 닉네임을 바꾼다: ok, invalid, same, forbidden, taken.
create function public.change_nickname(p_nickname text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  chosen text := btrim(coalesce(p_nickname, ''));
  current_nickname text;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select nickname into current_nickname from public.profiles where id = uid;
  if current_nickname is null then
    raise exception 'profile not found';
  end if;
  if char_length(chosen) not between 2 and 12 then
    return 'invalid';
  end if;
  if chosen = current_nickname then
    return 'same';
  end if;
  if private.nickname_forbidden(chosen) then
    return 'forbidden';
  end if;
  if exists (
    select 1 from public.profiles where lower(nickname) = lower(chosen) and id <> uid
  ) then
    return 'taken';
  end if;
  update public.profiles set nickname = chosen where id = uid;
  return 'ok';
exception
  -- 확인한 직후 같은 닉네임을 다른 사람이 먼저 가져간 경우.
  when unique_violation then
    return 'taken';
end;
$$;

revoke all on function public.change_nickname(text) from public, anon;
grant execute on function public.change_nickname(text) to authenticated;
