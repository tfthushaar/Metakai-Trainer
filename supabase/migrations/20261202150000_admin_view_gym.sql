-- Platform admins can open any gym and act as its owner, to support gyms and test the platform.
-- Their own gym stays theirs (gym_id); viewing_gym is the one they have open. Every gym-scoped rule
-- asks my_gym(), so it is the one place that needs to know.

alter table public.profiles add column viewing_gym uuid references public.gyms on delete set null;

create or replace function public.my_gym() returns uuid
language sql stable security definer set search_path = public as $$
  select g.id
  from profiles p
  join gyms g on g.id = case when p.platform_admin and p.viewing_gym is not null then p.viewing_gym else p.gym_id end
  where p.id = auth.uid() and not g.suspended
$$;

-- Coaches: compared against the gym the caller has open, not only their own.
create or replace function public.coaches(member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from profiles me
    join gyms g on g.id = public.my_gym()
    join profiles m on m.id = member and m.gym_id = g.id and m.role = 'member'
    left join members mm on mm.member_id = m.id
    where me.id = auth.uid()
      and (me.role = 'owner' or (me.role = 'trainer' and (g.trainers_see_all or mm.trainer_id = me.id)))
  )
$$;

-- Opens a gym (or, with null or their own gym, goes back to it).
create function public.view_gym(gym uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can open other gyms.'; end if;
  if gym is not null and not exists (select 1 from gyms where id = gym) then raise exception 'That gym no longer exists.'; end if;
  update profiles set viewing_gym = nullif(gym, gym_id) where id = auth.uid();
end $$;

revoke execute on function public.view_gym(uuid) from public, anon, authenticated;
grant execute on function public.view_gym(uuid) to authenticated;
-- Replacing these keeps their grants, but say so plainly.
grant execute on function public.my_gym(), public.coaches(uuid) to authenticated;
