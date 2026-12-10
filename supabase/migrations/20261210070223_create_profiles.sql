-- 계정의 닉네임을 보관하는 profiles.
-- 닉네임은 앞뒤 공백을 없앤 2~12자이며, 대소문자를 구분하지 않고 유일하다.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  created_at timestamptz not null default now(),
  constraint profiles_nickname_trimmed check (nickname = btrim(nickname)),
  constraint profiles_nickname_length check (char_length(nickname) between 2 and 12)
);

create unique index profiles_nickname_lower_key on public.profiles (lower(nickname));

alter table public.profiles enable row level security;

-- 본인의 프로필만 읽을 수 있다. 쓰기는 가입 트리거만 한다.
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

-- 가입하면 같은 트랜잭션에서 프로필을 만든다. 닉네임이 겹치면 가입 전체가 취소된다.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, btrim(coalesce(new.raw_user_meta_data ->> 'nickname', '')));
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 가입 화면이 제출 전에 닉네임이 비었는지 묻는 용도. 닉네임 사용 여부만 알려 준다.
create function public.nickname_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles where lower(nickname) = lower(btrim(candidate))
  );
$$;

revoke all on function public.nickname_available(text) from public;
grant execute on function public.nickname_available(text) to anon, authenticated;
