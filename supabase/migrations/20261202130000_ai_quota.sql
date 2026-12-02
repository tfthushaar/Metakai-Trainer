-- AI allowance: requests per person and per gym per day, so one busy gym can't use up the shared key.
drop table if exists public.ai_usage;

create table public.ai_quota (
  key text not null,          -- 'user:<id>', 'gym:<id>', 'photo:<id>'
  day date not null default current_date,
  n int not null default 0,
  primary key (key, day)
);
alter table public.ai_quota enable row level security;
revoke all on public.ai_quota from anon, authenticated;

-- Takes one request from every allowance at once, or none if any of them is used up.
create function public.ai_take(keys text[], limits int[]) returns boolean
language plpgsql security definer set search_path = public as $$
declare i int;
begin
  for i in 1 .. array_length(keys, 1) loop
    if coalesce((select q.n from ai_quota q where q.key = keys[i] and q.day = current_date), 0) >= limits[i] then
      return false;
    end if;
  end loop;
  for i in 1 .. array_length(keys, 1) loop
    insert into ai_quota (key, day, n) values (keys[i], current_date, 1)
    on conflict (key, day) do update set n = ai_quota.n + 1;
  end loop;
  delete from ai_quota where day < current_date - 7;
  return true;
end $$;
revoke execute on function public.ai_take(text[], int[]) from public, anon, authenticated;
