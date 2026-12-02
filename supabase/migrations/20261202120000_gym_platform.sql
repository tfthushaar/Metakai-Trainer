-- Metakai Trainer: a platform for gyms. Each gym has its own staff, members, branding and feed.
-- Every row a person can read is decided here, by row level security, so data never crosses gyms.
--
--   gyms              one per registered gym: name, join code, branding, default features
--   profiles          one per account: which gym, and the role there (owner, trainer or member)
--   members           a member's link to their gym: their trainer, what they share, leaderboard opt-in
--   member_rows       the member's own app data, synced from their phone or browser (offline-first)
--   member_summaries  figures the app works out (targets, trend, adherence) for the coach dashboard
--   programs, coach_targets, messages, checkins, trainer_notes   coaching
--   posts, post_rsvps feed: news, events and competitions
--   consents          what each person agreed to and when (DPDP Act 2023 record of consent)

create extension if not exists pgcrypto;

-- ============================================================ tenancy

create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  -- The code in the gym's join link, e.g. /join/ironhouse. Lowercase letters, digits and dashes.
  join_code text not null unique check (join_code ~ '^[a-z0-9][a-z0-9-]{2,30}[a-z0-9]$'),
  city text check (char_length(city) <= 80),
  -- primary, secondary, background (hex or null), appearance ('dark' | 'light' | 'system'),
  -- logo_url, welcome (text shown on the join screen)
  branding jsonb not null default '{}'::jsonb,
  -- modules: app features members start with; members can still change their own.
  features jsonb not null default '{}'::jsonb,
  -- Trainers see every member, not only the ones assigned to them.
  trainers_see_all boolean not null default true,
  -- Where members send privacy questions and complaints (DPDP Act grievance redressal).
  privacy_contact text check (char_length(privacy_contact) <= 200),
  suspended boolean not null default false,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create type public.gym_role as enum ('owner', 'trainer', 'member');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  gym_id uuid references public.gyms on delete set null,
  role public.gym_role not null default 'member',
  display_name text not null default '' check (char_length(display_name) <= 60),
  -- Staff sign in with a username.
  username text unique check (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  -- A trainer's own join code: members who join with it are assigned to that trainer.
  invite_code text unique check (invite_code ~ '^[a-z0-9][a-z0-9-]{2,30}[a-z0-9]$'),
  platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_gym on public.profiles (gym_id, role);

create table public.members (
  member_id uuid primary key references public.profiles on delete cascade,
  trainer_id uuid references public.profiles on delete set null,
  -- Categories the member's coaches can see. 'profile' (name, age, height, goal) always is.
  shared text[] not null default '{nutrition,body,training,recovery,habits}',
  -- Cloud copy: everything (a backup that follows them to any device) or only what they share.
  backup_all boolean not null default true,
  leaderboard boolean not null default false,
  board_name text check (char_length(board_name) <= 30),
  feed_seen_at timestamptz,
  last_sync_at timestamptz,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index members_trainer on public.members (trainer_id);

-- ============================================================ helpers
-- security definer so policies can ask about the caller without recursing into their own policies.

create function public.my_gym() returns uuid
language sql stable security definer set search_path = public as $$
  select p.gym_id from profiles p join gyms g on g.id = p.gym_id
  where p.id = auth.uid() and not g.suspended
$$;

create function public.my_role() returns public.gym_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner', 'trainer') from profiles where id = auth.uid()), false)
     and public.my_gym() is not null
$$;

create function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'owner' from profiles where id = auth.uid()), false)
     and public.my_gym() is not null
$$;

create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select platform_admin from profiles where id = auth.uid()), false)
$$;

-- Does the caller coach this member? Owners coach every member of their gym; trainers coach the
-- members assigned to them, or every member when the gym lets trainers see all.
create function public.coaches(member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from profiles me
    join gyms g on g.id = me.gym_id and not g.suspended
    join profiles m on m.id = member and m.gym_id = me.gym_id and m.role = 'member'
    left join members mm on mm.member_id = m.id
    where me.id = auth.uid()
      and (me.role = 'owner' or (me.role = 'trainer' and (g.trainers_see_all or mm.trainer_id = me.id)))
  )
$$;

-- Which sharing category each synced table belongs to.
create function public.table_category(tbl text) returns text
language sql immutable as $$
  select case
    when tbl in ('profile', 'phases') then 'profile'
    when tbl in ('log_entries', 'water_entries', 'custom_foods', 'saved_meals') then 'nutrition'
    when tbl in ('weight_entries', 'measurements', 'body_comp_entries', 'progress_photos') then 'body'
    when tbl in ('workouts', 'workout_exercises', 'workout_sets', 'routines', 'routine_items', 'splits',
                 'custom_exercises', 'cardio_sessions', 'achievements') then 'training'
    when tbl in ('recovery_checkins', 'sleep_nights') then 'recovery'
    when tbl in ('health_markers', 'supplements', 'supplement_logs') then 'health'
    when tbl in ('habits', 'habit_logs') then 'habits'
    else 'other'
  end
$$;

create function public.can_view(member uuid, cat text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.coaches(member)
     and (cat = 'profile' or exists (select 1 from members where member_id = member and cat = any (shared)))
$$;

create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger gyms_touch before update on public.gyms for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger members_touch before update on public.members for each row execute function public.touch_updated_at();

-- ============================================================ member data

create table public.member_rows (
  member_id uuid not null default auth.uid() references auth.users on delete cascade,
  tbl text not null check (tbl ~ '^[a-z_]{1,40}$'),
  id text not null check (char_length(id) between 1 and 100),
  category text not null generated always as (public.table_category(tbl)) stored,
  data jsonb not null check (pg_column_size(data) < 600000),
  updated_at timestamptz not null,
  deleted boolean not null default false,
  -- When the server stored this version; devices pull everything newer than what they have.
  server_at timestamptz not null default clock_timestamp(),
  primary key (member_id, tbl, id)
);
create index member_rows_pull on public.member_rows (member_id, server_at);
create index member_rows_tbl on public.member_rows (tbl, member_id);

-- The newest edit wins, whichever device sends it last.
create function public.member_rows_newest() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.server_at := clock_timestamp();
  return new;
end $$;
create trigger member_rows_newest before insert or update on public.member_rows
  for each row execute function public.member_rows_newest();

create table public.member_summaries (
  member_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null check (pg_column_size(data) < 200000),
  updated_at timestamptz not null default now()
);

-- ============================================================ coaching

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  -- null: a template in the gym's library
  member_id uuid references public.profiles on delete cascade,
  author_id uuid references public.profiles on delete set null default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  notes text check (char_length(notes) <= 2000),
  weekdays int[] not null default '{}',
  -- [{ exerciseId, sets, repMin, repMax, restS, note }]
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 40),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index programs_member on public.programs (member_id);
create index programs_gym on public.programs (gym_id);
create trigger programs_touch before update on public.programs for each row execute function public.touch_updated_at();

create table public.coach_targets (
  member_id uuid primary key references public.profiles on delete cascade,
  set_by uuid references public.profiles on delete set null default auth.uid(),
  kcal int check (kcal between 800 and 8000),
  protein int check (protein between 0 and 500),
  carbs int check (carbs between 0 and 1000),
  fat int check (fat between 0 and 400),
  fiber int check (fiber between 0 and 150),
  water_ml int check (water_ml between 0 and 10000),
  steps int check (steps between 0 and 100000),
  sessions_per_week int check (sessions_per_week between 0 and 14),
  note text check (char_length(note) <= 1000),
  updated_at timestamptz not null default now()
);
create trigger coach_targets_touch before update on public.coach_targets for each row execute function public.touch_updated_at();

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  -- The conversation belongs to the member; their coaches all take part.
  member_id uuid not null references public.profiles on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index messages_thread on public.messages (member_id, created_at desc);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null default auth.uid() references public.profiles on delete cascade,
  week_start date not null,
  answers jsonb not null default '{}'::jsonb check (pg_column_size(answers) < 20000),
  stats jsonb not null default '{}'::jsonb check (pg_column_size(stats) < 20000),
  created_at timestamptz not null default now(),
  reply text check (char_length(reply) <= 4000),
  replied_by uuid references public.profiles on delete set null,
  replied_at timestamptz,
  seen_at timestamptz,
  unique (member_id, week_start)
);

create table public.trainer_notes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index trainer_notes_member on public.trainer_notes (member_id, created_at desc);

-- ============================================================ feed

create type public.post_kind as enum ('news', 'event', 'competition');

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  author_id uuid references public.profiles on delete set null default auth.uid(),
  kind public.post_kind not null default 'news',
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null default '' check (char_length(body) <= 4000),
  starts_at timestamptz,
  ends_at timestamptz,
  location text check (char_length(location) <= 120),
  -- Competitions are ranked on one of these, between starts_at and ends_at.
  metric text check (metric in ('sessions', 'volume', 'cardio_km', 'active_days', 'steps')),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'competition' or (metric is not null and starts_at is not null and ends_at is not null and ends_at > starts_at)),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index posts_gym on public.posts (gym_id, created_at desc);
create trigger posts_touch before update on public.posts for each row execute function public.touch_updated_at();

create table public.post_rsvps (
  post_id uuid not null references public.posts on delete cascade,
  member_id uuid not null default auth.uid() references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, member_id)
);

-- ============================================================ consent and limits

create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  -- terms, privacy, data_sharing, health_data, guardian, gym_terms
  kind text not null check (kind ~ '^[a-z_]{2,30}$'),
  version text not null check (char_length(version) <= 20),
  granted boolean not null default true,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index consents_user on public.consents (user_id, kind, created_at desc);

-- Requests to the AI features per person per day, kept by the edge function.
create table public.ai_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (user_id, day)
);

-- ============================================================ row level security

alter table public.gyms enable row level security;
alter table public.profiles enable row level security;
alter table public.members enable row level security;
alter table public.member_rows enable row level security;
alter table public.member_summaries enable row level security;
alter table public.programs enable row level security;
alter table public.coach_targets enable row level security;
alter table public.messages enable row level security;
alter table public.checkins enable row level security;
alter table public.trainer_notes enable row level security;
alter table public.posts enable row level security;
alter table public.post_rsvps enable row level security;
alter table public.consents enable row level security;
alter table public.ai_usage enable row level security;

-- Nothing is open by default; each grant below is the whole of what a signed-in person may do.
revoke all on all tables in schema public from anon, authenticated;

-- gyms: everyone in the gym can read it; the owner edits it (codes and suspension go through functions).
create policy gyms_read on public.gyms for select to authenticated
  using (id = public.my_gym() or public.is_platform_admin());
create policy gyms_owner_update on public.gyms for update to authenticated
  using (id = public.my_gym() and public.is_owner()) with check (id = public.my_gym());
grant select on public.gyms to authenticated;
grant update (name, city, branding, features, trainers_see_all, privacy_contact) on public.gyms to authenticated;

-- profiles: your own, and in your gym: staff see everyone, members see the staff.
create policy profiles_read on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or (gym_id = public.my_gym() and (public.is_staff() or role in ('owner', 'trainer')))
    or public.is_platform_admin()
  );
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- members: the member and their coaches read it; the member edits their own choices.
create policy members_read on public.members for select to authenticated
  using (member_id = auth.uid() or public.coaches(member_id));
create policy members_self_update on public.members for update to authenticated
  using (member_id = auth.uid()) with check (member_id = auth.uid());
grant select on public.members to authenticated;
grant update (shared, backup_all, leaderboard, board_name, feed_seen_at, last_sync_at) on public.members to authenticated;

-- member_rows: members own their rows; coaches read the categories shared with them.
create policy member_rows_own on public.member_rows for all to authenticated
  using (member_id = auth.uid()) with check (member_id = auth.uid());
create policy member_rows_coach_read on public.member_rows for select to authenticated
  using (public.can_view(member_id, category));
grant select, insert, update, delete on public.member_rows to authenticated;

create policy summaries_own on public.member_summaries for all to authenticated
  using (member_id = auth.uid()) with check (member_id = auth.uid());
create policy summaries_coach_read on public.member_summaries for select to authenticated
  using (public.coaches(member_id));
grant select, insert, update, delete on public.member_summaries to authenticated;

-- programs: members read their own; staff manage their gym's templates and their members' programs.
create policy programs_member_read on public.programs for select to authenticated
  using (member_id = auth.uid() and gym_id = public.my_gym());
create policy programs_staff on public.programs for all to authenticated
  using (gym_id = public.my_gym() and public.is_staff() and (member_id is null or public.coaches(member_id)))
  with check (gym_id = public.my_gym() and public.is_staff() and (member_id is null or public.coaches(member_id)));
grant select, insert, update, delete on public.programs to authenticated;

create policy targets_member_read on public.coach_targets for select to authenticated
  using (member_id = auth.uid());
create policy targets_coach on public.coach_targets for all to authenticated
  using (public.coaches(member_id)) with check (public.coaches(member_id));
grant select, insert, update, delete on public.coach_targets to authenticated;

-- messages: the member and their coaches; anyone can mark the other side's messages read.
create policy messages_read on public.messages for select to authenticated
  using (member_id = auth.uid() or public.coaches(member_id));
create policy messages_send on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and ((member_id = auth.uid() and public.my_gym() is not null) or public.coaches(member_id)));
create policy messages_mark_read on public.messages for update to authenticated
  using ((member_id = auth.uid() and sender_id <> auth.uid()) or (public.coaches(member_id) and sender_id = member_id))
  with check (true);
grant select, insert on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;

-- checkins: the member writes them; coaches read them and reply through reply_checkin().
create policy checkins_member on public.checkins for all to authenticated
  using (member_id = auth.uid()) with check (member_id = auth.uid() and public.my_gym() is not null);
create policy checkins_coach_read on public.checkins for select to authenticated
  using (public.coaches(member_id));
grant select, insert, delete on public.checkins to authenticated;
grant update (answers, stats, seen_at) on public.checkins to authenticated;

-- trainer_notes: private to the member's coaches.
create policy notes_coach on public.trainer_notes for all to authenticated
  using (public.coaches(member_id)) with check (public.coaches(member_id) and author_id = auth.uid());
grant select, insert, update, delete on public.trainer_notes to authenticated;

-- posts: the gym reads them; staff write them.
create policy posts_read on public.posts for select to authenticated
  using (gym_id = public.my_gym());
create policy posts_staff on public.posts for all to authenticated
  using (gym_id = public.my_gym() and public.is_staff())
  with check (gym_id = public.my_gym() and public.is_staff());
grant select, insert, update, delete on public.posts to authenticated;

create policy rsvps_own on public.post_rsvps for all to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid() and exists (select 1 from posts p where p.id = post_id and p.gym_id = public.my_gym()));
create policy rsvps_staff_read on public.post_rsvps for select to authenticated
  using (public.is_staff() and exists (select 1 from posts p where p.id = post_id and p.gym_id = public.my_gym()));
grant select, insert, delete on public.post_rsvps to authenticated;

create policy consents_own on public.consents for select to authenticated using (user_id = auth.uid());
create policy consents_add on public.consents for insert to authenticated with check (user_id = auth.uid());
grant select, insert on public.consents to authenticated;

-- ai_usage: only the edge function (service role) touches it.

-- ============================================================ functions the apps call

-- What a join code opens, for the join screen before anyone signs in: the gym's name and branding,
-- and the trainer's name when it is a trainer's code. Nothing else about the gym is exposed.
create function public.join_info(code text) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (select lower(btrim(code)) as v),
  g as (
    select gyms.*, null::text as trainer_name from gyms, c where gyms.join_code = c.v and not suspended
    union all
    select gyms.*, p.display_name from profiles p join gyms on gyms.id = p.gym_id, c
    where p.invite_code = c.v and p.role in ('owner', 'trainer') and not gyms.suspended
  )
  select jsonb_build_object(
    'gym_id', id, 'name', name, 'city', city, 'code', join_code, 'branding', branding,
    'features', features, 'trainer', trainer_name, 'privacy_contact', privacy_contact
  ) from g limit 1
$$;

-- Join (or switch to) a gym with a code, for someone already signed in.
create function public.join_gym(code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me profiles%rowtype;
  target_gym uuid;
  target_trainer uuid;
  c text := lower(btrim(code));
begin
  select * into me from profiles where id = auth.uid();
  if not found then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if me.role <> 'member' then raise exception 'Staff accounts can''t join a gym as a member.'; end if;

  select id into target_gym from gyms where join_code = c and not suspended;
  if target_gym is null then
    select p.gym_id, p.id into target_gym, target_trainer from profiles p join gyms g on g.id = p.gym_id
    where p.invite_code = c and p.role in ('owner', 'trainer') and not g.suspended;
  end if;
  if target_gym is null then raise exception 'That code doesn''t match a gym. Check it with your gym.'; end if;

  if me.gym_id is distinct from target_gym then
    perform public.forget_coaching(auth.uid());
  end if;
  update profiles set gym_id = target_gym where id = auth.uid();
  insert into members (member_id, trainer_id) values (auth.uid(), target_trainer)
  on conflict (member_id) do update set trainer_id = coalesce(excluded.trainer_id, members.trainer_id);
  return public.join_info(c);
end $$;

-- What a gym's coaches wrote to a member goes when the member leaves that gym.
create function public.forget_coaching(member uuid) returns void
language sql security definer set search_path = public as $$
  delete from messages where member_id = member;
  delete from checkins where member_id = member;
  delete from coach_targets where member_id = member;
  delete from trainer_notes where member_id = member;
  delete from programs where member_id = member;
  delete from post_rsvps where member_id = member;
$$;

create function public.leave_gym() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'member' then raise exception 'Staff can''t leave their own gym here.'; end if;
  perform public.forget_coaching(auth.uid());
  delete from members where member_id = auth.uid();
  update profiles set gym_id = null where id = auth.uid();
end $$;

-- Members who choose "only what I share" keep nothing else in the cloud.
create function public.purge_unshared() returns void
language sql security definer set search_path = public as $$
  delete from member_rows r using members m
  where r.member_id = auth.uid() and m.member_id = auth.uid() and not m.backup_all
    and r.category <> 'profile' and not (r.category = any (m.shared));
$$;

create function public.assign_trainer(member uuid, trainer uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'Only the gym owner can assign trainers.'; end if;
  if not exists (select 1 from profiles where id = member and gym_id = public.my_gym() and role = 'member') then
    raise exception 'That member isn''t in your gym.';
  end if;
  if trainer is not null and not exists (select 1 from profiles where id = trainer and gym_id = public.my_gym() and role in ('owner', 'trainer')) then
    raise exception 'That trainer isn''t in your gym.';
  end if;
  update members set trainer_id = trainer where member_id = member;
end $$;

create function public.reply_checkin(checkin uuid, reply text) returns void
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  select member_id into m from checkins where id = checkin;
  if m is null or not public.coaches(m) then raise exception 'You can''t reply to this check-in.'; end if;
  update checkins set reply = nullif(btrim(reply_checkin.reply), ''), replied_by = auth.uid(), replied_at = now(), seen_at = null
  where id = checkin;
end $$;

-- Owners pick their gym's join code; trainers their own. Lowercase letters, digits and dashes.
create function public.set_join_code(code text, for_trainer boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare c text := lower(btrim(code));
begin
  if c !~ '^[a-z0-9][a-z0-9-]{2,30}[a-z0-9]$' then
    raise exception 'Use 4 to 32 letters, numbers or dashes.';
  end if;
  if exists (select 1 from gyms where join_code = c and id is distinct from (case when for_trainer then null else public.my_gym() end))
     or exists (select 1 from profiles where invite_code = c and id <> auth.uid()) then
    raise exception 'That code is taken. Try another.';
  end if;
  if for_trainer then
    if not public.is_staff() then raise exception 'Only staff have a join code.'; end if;
    update profiles set invite_code = c where id = auth.uid();
  else
    if not public.is_owner() then raise exception 'Only the gym owner can change the gym''s code.'; end if;
    update gyms set join_code = c where id = public.my_gym();
  end if;
  return c;
end $$;

-- The gym feed with RSVP counts and whether the caller is going.
create function public.gym_feed(max_posts int default 50) returns table (
  id uuid, kind public.post_kind, title text, body text, starts_at timestamptz, ends_at timestamptz,
  location text, metric text, pinned boolean, created_at timestamptz, author text, going int, i_am_going boolean
)
language sql stable security definer set search_path = public as $$
  select p.id, p.kind, p.title, p.body, p.starts_at, p.ends_at, p.location, p.metric, p.pinned, p.created_at,
         a.display_name,
         (select count(*)::int from post_rsvps r where r.post_id = p.id),
         exists (select 1 from post_rsvps r where r.post_id = p.id and r.member_id = auth.uid())
  from posts p left join profiles a on a.id = p.author_id
  where p.gym_id = public.my_gym()
  order by p.pinned desc, p.created_at desc
  limit least(greatest(max_posts, 1), 200)
$$;

-- A gym leaderboard between two dates, from what opted-in members logged. Only members who chose
-- to appear are included, under the name they chose.
create function public.gym_leaderboard(metric text, from_date date, to_date date)
returns table (rank int, member_id uuid, name text, value numeric, is_me boolean)
language sql stable security definer set search_path = public as $$
  with people as (
    select m.member_id, coalesce(nullif(btrim(m.board_name), ''), nullif(split_part(p.display_name, ' ', 1), ''), 'Member') as name
    from members m join profiles p on p.id = m.member_id
    where p.gym_id = public.my_gym() and m.leaderboard
  ),
  workouts as (
    select r.member_id, r.id, r.data->>'date_key' as d
    from member_rows r join people using (member_id)
    where r.tbl = 'workouts' and not r.deleted and r.data->>'ended_at' is not null
      and r.data->>'date_key' between from_date::text and to_date::text
  ),
  cardio as (
    select r.member_id, r.data->>'date_key' as d, coalesce((r.data->>'distance_km')::numeric, 0) as km
    from member_rows r join people using (member_id)
    where r.tbl = 'cardio_sessions' and not r.deleted
      and r.data->>'date_key' between from_date::text and to_date::text
  ),
  scores as (
    select pe.member_id, pe.name,
      case metric
        when 'sessions' then (select count(*) from workouts w where w.member_id = pe.member_id)
                           + (select count(*) from cardio c where c.member_id = pe.member_id)
        when 'active_days' then (select count(distinct d) from (
                                   select d from workouts w where w.member_id = pe.member_id
                                   union select d from cardio c where c.member_id = pe.member_id) x)
        when 'cardio_km' then (select round(coalesce(sum(km), 0), 1) from cardio c where c.member_id = pe.member_id)
        when 'volume' then (
          select round(coalesce(sum((s.data->>'weight_kg')::numeric * (s.data->>'reps')::numeric), 0))
          from member_rows s join workouts w on w.member_id = s.member_id and w.id = s.data->>'workout_id'
          where s.member_id = pe.member_id and s.tbl = 'workout_sets' and not s.deleted
            and s.data->>'completed_at' is not null and coalesce(s.data->>'kind', 'working') <> 'warmup'
            and s.data->>'weight_kg' is not null and s.data->>'reps' is not null)
        when 'steps' then (
          select round(coalesce(sum((r.data->>'value')::numeric), 0))
          from member_rows r
          where r.member_id = pe.member_id and r.tbl = 'health_markers' and not r.deleted
            and r.data->>'kind' = 'steps' and r.data->>'date_key' between from_date::text and to_date::text)
        else 0
      end::numeric as value
    from people pe
  )
  select (rank() over (order by value desc))::int, member_id, name, value, member_id = auth.uid()
  from scores
  where value > 0 or member_id = auth.uid()
  order by value desc, name
  limit 100
$$;

-- Platform admins: every gym with its size. Empty for everyone else.
create function public.platform_gyms() returns table (
  id uuid, name text, city text, join_code text, suspended boolean, created_at timestamptz,
  owner text, trainers int, members int, active_members int
)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.city, g.join_code, g.suspended, g.created_at,
    (select o.display_name from profiles o where o.gym_id = g.id and o.role = 'owner' order by o.created_at limit 1),
    (select count(*)::int from profiles t where t.gym_id = g.id and t.role = 'trainer'),
    (select count(*)::int from profiles m where m.gym_id = g.id and m.role = 'member'),
    (select count(*)::int from profiles p join public.members mm on mm.member_id = p.id
      where p.gym_id = g.id and mm.last_sync_at > now() - interval '7 days')
  from gyms g
  where public.is_platform_admin()
  order by g.created_at desc
$$;

create function public.set_gym_suspended(gym uuid, value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not allowed.'; end if;
  update gyms set suspended = value where id = gym;
end $$;

-- ============================================================ storage: gym logos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gym-assets', 'gym-assets', true, 1048576, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

create policy gym_assets_owner_write on storage.objects for insert to authenticated
  with check (bucket_id = 'gym-assets' and public.is_owner() and (storage.foldername(name))[1] = public.my_gym()::text);
create policy gym_assets_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'gym-assets' and public.is_owner() and (storage.foldername(name))[1] = public.my_gym()::text);
create policy gym_assets_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gym-assets' and public.is_owner() and (storage.foldername(name))[1] = public.my_gym()::text);

-- ============================================================ who may call what
-- Supabase lets anon and authenticated run new functions by default. Take that back, then grant
-- exactly the ones the apps call. Internal helpers such as forget_coaching stay unreachable.
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Used inside policies and the generated category column, so the signed-in role must run them.
grant execute on function public.my_gym(), public.my_role(), public.is_staff(), public.is_owner(),
  public.is_platform_admin(), public.coaches(uuid), public.table_category(text), public.can_view(uuid, text)
  to authenticated;

grant execute on function public.join_info(text) to anon, authenticated;
grant execute on function public.join_gym(text), public.leave_gym(), public.purge_unshared(),
  public.assign_trainer(uuid, uuid), public.reply_checkin(uuid, text), public.set_join_code(text, boolean),
  public.gym_feed(int), public.gym_leaderboard(text, date, date), public.platform_gyms(),
  public.set_gym_suspended(uuid, boolean)
  to authenticated;
