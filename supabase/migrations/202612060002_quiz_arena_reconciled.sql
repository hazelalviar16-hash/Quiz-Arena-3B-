-- Reconciled Quiz Arena migration based on the live Supabase schema audit.
-- Run this full script in Supabase Dashboard -> SQL Editor.
begin;

-- 1. Roles & Profiles (RBAC, Account Status, Per-User Overrides, Access Policies, Audit Log)
insert into public.roles (role_name)
values ('admin'), ('teacher'), ('host'), ('moderator'), ('player'), ('guest')
on conflict (role_name) do nothing;

alter table public.profiles
  add column if not exists status text not null default 'active',
  add column if not exists permissions jsonb not null default '{}'::jsonb;

alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles
  add constraint profiles_status_check check (status in ('active', 'suspended'));

create table if not exists public.access_policies (
  id integer primary key default 1 check (id = 1),
  allow_self_registration boolean not null default true,
  allow_guest_entry boolean not null default true,
  default_new_role text not null default 'player' check (default_new_role in ('player', 'host')),
  enforce_role_permissions boolean not null default true,
  role_permissions jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);

insert into public.access_policies (id, role_permissions)
values (
  1,
  '{
    "admin":     {"createQuizzes":false,"hostGames":false,"hostOfficial":false,"moderateSessions":true,"approveQuizzes":true,"publishQuizzes":true,"copyForPractice":false,"manageAccounts":true,"viewAuditLog":true},
    "teacher":   {"createQuizzes":true,"hostGames":true,"hostOfficial":true,"moderateSessions":true,"approveQuizzes":false,"publishQuizzes":true,"copyForPractice":true,"manageAccounts":false,"viewAuditLog":false},
    "host":      {"createQuizzes":true,"hostGames":true,"hostOfficial":true,"moderateSessions":true,"approveQuizzes":false,"publishQuizzes":true,"copyForPractice":true,"manageAccounts":false,"viewAuditLog":false},
    "moderator": {"createQuizzes":true,"hostGames":true,"hostOfficial":true,"moderateSessions":true,"approveQuizzes":true,"publishQuizzes":false,"copyForPractice":true,"manageAccounts":false,"viewAuditLog":false},
    "player":    {"createQuizzes":true,"hostGames":true,"hostOfficial":true,"moderateSessions":false,"approveQuizzes":false,"publishQuizzes":false,"copyForPractice":true,"manageAccounts":false,"viewAuditLog":false},
    "guest":     {"createQuizzes":true,"hostGames":true,"hostOfficial":true,"moderateSessions":false,"approveQuizzes":false,"publishQuizzes":false,"copyForPractice":true,"manageAccounts":false,"viewAuditLog":false}
  }'::jsonb
)
on conflict (id) do nothing;

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id uuid references public.profiles(id),
  actor_label text not null,
  action text not null,
  target text not null default '',
  detail text not null default ''
);
create index if not exists audit_logs_at_idx on public.audit_logs (at desc);

create schema if not exists qa_private;
revoke all on schema qa_private from public, anon, authenticated;
alter default privileges in schema qa_private revoke execute on functions from public;

create or replace function qa_private.current_role_name() returns text
language sql stable security definer set search_path = ''
as $$
  select lower(r.role_name)
  from public.profiles p
  join public.roles r on r.id = p.role_id
  where p.id = auth.uid()
$$;

create or replace function qa_private.is_active_user() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active'
  )
$$;

create or replace function qa_private.has_permission(p_perm text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  prof public.profiles%rowtype;
  r_name text;
  pol public.access_policies%rowtype;
  role_val boolean;
begin
  if auth.uid() is null then return false; end if;
  select * into prof from public.profiles where id = auth.uid();
  if not found or prof.status <> 'active' then return false; end if;
  select lower(role_name) into r_name from public.roles where id = prof.role_id;
  if r_name is null then return false; end if;

  if r_name = 'admin' then
    return p_perm in ('manageAccounts', 'viewAuditLog', 'approveQuizzes', 'publishQuizzes', 'moderateSessions');
  end if;
  if p_perm in ('manageAccounts', 'viewAuditLog') then
    return false;
  end if;

  if prof.permissions ? p_perm and jsonb_typeof(prof.permissions -> p_perm) = 'boolean' then
    return (prof.permissions ->> p_perm)::boolean;
  end if;

  select * into pol from public.access_policies where id = 1;
  if found and not pol.enforce_role_permissions and r_name <> 'guest' then
    return true;
  end if;

  role_val := (pol.role_permissions -> r_name ->> p_perm)::boolean;
  if role_val is not null then return role_val; end if;
  return p_perm in ('createQuizzes', 'hostGames', 'hostOfficial', 'copyForPractice');
end $$;

alter table public.access_policies enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "access policies readable" on public.access_policies;
create policy "access policies readable" on public.access_policies
  for select to authenticated using (true);

drop policy if exists "admin manages access policies" on public.access_policies;
create policy "admin manages access policies" on public.access_policies
  for all to authenticated
  using (qa_private.has_permission('manageAccounts'))
  with check (qa_private.has_permission('manageAccounts'));

drop policy if exists "admin reads audit logs" on public.audit_logs;
create policy "admin reads audit logs" on public.audit_logs
  for select to authenticated
  using (qa_private.has_permission('viewAuditLog'));

drop policy if exists "users append own audit logs" on public.audit_logs;
create policy "users append own audit logs" on public.audit_logs
  for insert to authenticated
  with check (actor_id = auth.uid() or qa_private.has_permission('manageAccounts'));

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated
  using (id = auth.uid() or qa_private.has_permission('manageAccounts'));

drop policy if exists "admin updates profiles" on public.profiles;
create policy "admin updates profiles" on public.profiles
  for update to authenticated
  using (qa_private.has_permission('manageAccounts'))
  with check (qa_private.has_permission('manageAccounts'));

-- 2. Quizzes, Questions (all 5 types), Quiz Approval & Publishing, Versioning, Practice Copy
alter table public.questions
  add column if not exists qa_accepted_text jsonb,
  add column if not exists qa_media jsonb;

alter table public.questions drop constraint if exists questions_accepted_text_array;
alter table public.questions
  add constraint questions_accepted_text_array
  check (qa_accepted_text is null or jsonb_typeof(qa_accepted_text) = 'array');

alter table public.questions drop constraint if exists questions_media_object;
alter table public.questions
  add constraint questions_media_object
  check (qa_media is null or jsonb_typeof(qa_media) = 'object');

alter table public.questions drop constraint if exists questions_question_type_check;
alter table public.questions
  add constraint questions_question_type_check
  check (question_type in ('multiple_choice', 'multiple_select', 'true_false', 'written', 'identification', 'sequencing'));

alter table public.quizzes
  add column if not exists qa_allow_practice_copy boolean,
  add column if not exists qa_practice_only boolean not null default false,
  add column if not exists review_note text,
  add column if not exists reviewed_by uuid references public.profiles(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists published_by uuid references public.profiles(id),
  add column if not exists published_at timestamptz,
  add column if not exists version integer not null default 1;

update public.quizzes
  set qa_allow_practice_copy = allow_copy
  where qa_allow_practice_copy is null;

alter table public.quizzes drop constraint if exists quizzes_status_check;
alter table public.quizzes
  add constraint quizzes_status_check
  check (status in ('draft', 'pending_approval', 'approved', 'published', 'rejected', 'archived'));

create table if not exists qa_private.quiz_versions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  title text not null,
  practice_allowed boolean not null,
  published_by uuid not null references public.profiles(id),
  published_at timestamptz not null default clock_timestamp(),
  unique (quiz_id, id)
);
create index if not exists qa_quiz_versions_latest on qa_private.quiz_versions (quiz_id, published_at desc);

create table if not exists qa_private.version_questions (
  version_id uuid not null references qa_private.quiz_versions(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  order_no integer not null check (order_no >= 0),
  points integer not null check (points between 0 and 10000),
  seconds integer not null check (seconds > 0),
  kind text not null check (kind in ('mc', 'ms', 'tf', 'id', 'seq')),
  prompt text not null,
  media jsonb,
  options jsonb not null,
  answer_key jsonb not null,
  primary key (version_id, order_no),
  unique (version_id, question_id)
);

-- Allow all active users with createQuizzes (non-admins) to manage their own quizzes/questions,
-- and allow admins/moderators with approveQuizzes/publishQuizzes to review & publish.
drop policy if exists "teacher own quizzes" on public.quizzes;
drop policy if exists "owners manage own quizzes" on public.quizzes;
drop policy if exists "read quizzes" on public.quizzes;
drop policy if exists "owners create draft quizzes" on public.quizzes;
drop policy if exists "owners or reviewers update quizzes" on public.quizzes;
drop policy if exists "owners delete draft quizzes" on public.quizzes;

create policy "read quizzes" on public.quizzes
  for select to authenticated
  using (
    host_id = auth.uid()
    or qa_private.has_permission('approveQuizzes')
    or qa_private.has_permission('publishQuizzes')
    or status = 'published'
  );

create policy "owners create draft quizzes" on public.quizzes
  for insert to authenticated
  with check (
    host_id = auth.uid()
    and qa_private.has_permission('createQuizzes')
    and (
      status in ('draft', 'pending_approval')
      or (qa_private.has_permission('approveQuizzes') and qa_private.has_permission('publishQuizzes'))
    )
  );

create policy "owners or reviewers update quizzes" on public.quizzes
  for update to authenticated
  using (
    (host_id = auth.uid() and qa_private.has_permission('createQuizzes') and status in ('draft', 'pending_approval', 'rejected'))
    or qa_private.has_permission('approveQuizzes')
    or qa_private.has_permission('publishQuizzes')
  )
  with check (
    (host_id = auth.uid() and qa_private.has_permission('createQuizzes') and status in ('draft', 'pending_approval', 'rejected'))
    or qa_private.has_permission('approveQuizzes')
    or qa_private.has_permission('publishQuizzes')
  );

create policy "owners delete draft quizzes" on public.quizzes
  for delete to authenticated
  using (
    host_id = auth.uid()
    and qa_private.has_permission('createQuizzes')
    and status in ('draft', 'rejected')
  );

drop policy if exists "teacher own questions" on public.questions;
create policy "owners manage own questions" on public.questions
  for all to authenticated
  using (owner_id = auth.uid() and qa_private.has_permission('createQuizzes'))
  with check (owner_id = auth.uid() and qa_private.has_permission('createQuizzes'));

drop policy if exists "teacher own choices" on public.choices;
create policy "owners manage own choices" on public.choices
  for all to authenticated
  using (
    qa_private.has_permission('createQuizzes')
    and exists (select 1 from public.questions q where q.id = choices.question_id and q.owner_id = auth.uid())
  )
  with check (
    qa_private.has_permission('createQuizzes')
    and exists (select 1 from public.questions q where q.id = choices.question_id and q.owner_id = auth.uid())
  );

drop policy if exists "teacher own quiz questions" on public.quiz_questions;
create policy "owners manage own quiz questions" on public.quiz_questions
  for all to authenticated
  using (
    qa_private.has_permission('createQuizzes')
    and exists (select 1 from public.quizzes z where z.id = quiz_questions.quiz_id and z.host_id = auth.uid())
  )
  with check (
    qa_private.has_permission('createQuizzes')
    and exists (select 1 from public.quizzes z where z.id = quiz_questions.quiz_id and z.host_id = auth.uid())
    and exists (select 1 from public.questions q where q.id = quiz_questions.question_id and q.owner_id = auth.uid())
  );

-- Enforce Separate Practice Copy Permission (both host allow_copy & user copyForPractice permission)
drop policy if exists "save a quiz only if host allows copies" on public.saved_quizzes;
create policy "save a quiz only if host allows copies" on public.saved_quizzes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and qa_private.has_permission('copyForPractice')
    and exists (
      select 1 from public.quizzes q
      where q.id = saved_quizzes.quiz_id
        and coalesce(q.qa_allow_practice_copy, q.allow_copy, false)
    )
  );

-- 3. Game Sessions, Pause, Casual Score Sharing, Mystery Cards, Challenges & Notifications
alter table public.game_sessions
  add column if not exists shared_results boolean not null default false,
  add column if not exists grades_released boolean not null default false,
  add column if not exists grades_released_at timestamptz,
  add column if not exists pause_revision integer not null default 0;

alter table public.game_sessions
  alter column rules set default '{"leaderboard": true, "multiplier": false, "survival": false, "mystery": false, "allowPracticeCopy": true}'::jsonb;

-- Block admins from hosting; allow all active non-admins with hostGames to host published non-practice quizzes
drop policy if exists "host creates own sessions" on public.game_sessions;
create policy "host creates own sessions" on public.game_sessions
  for insert to authenticated
  with check (
    host_id = auth.uid()
    and qa_private.has_permission('hostGames')
    and exists (
      select 1 from public.quizzes q
      where q.id = game_sessions.quiz_id
        and q.status = 'published'
        and not q.qa_practice_only
        and (q.type <> 'official' or qa_private.has_permission('hostOfficial'))
    )
  );

-- Fix participants uniqueness: allow replaying the same quiz across different sessions!
alter table public.participants drop constraint if exists participants_quiz_id_user_id_key;

alter table public.participants
  add column if not exists mystery_pending boolean not null default false,
  add column if not exists active_card text,
  add column if not exists freeze_until timestamptz,
  add column if not exists card_notice text;

alter table public.participants drop constraint if exists participants_active_card_check;
alter table public.participants
  add constraint participants_active_card_check
  check (active_card is null or active_card in ('double', 'shield'));

drop policy if exists "players join open sessions" on public.participants;
create policy "players join open sessions" on public.participants
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and qa_private.is_active_user()
    and exists (
      select 1 from public.game_sessions s
      where s.id = participants.session_id and s.status = 'lobby'
    )
  );

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  review_note text,
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (participant_id, question_id)
);

alter table public.challenges enable row level security;

drop policy if exists "read session challenges" on public.challenges;
create policy "read session challenges" on public.challenges
  for select to authenticated
  using (
    exists (
      select 1 from public.participants p
      join public.game_sessions s on s.id = challenges.session_id
      where p.id = challenges.participant_id
        and (p.user_id = auth.uid() or s.host_id = auth.uid())
    )
  );

drop policy if exists "participants submit challenges" on public.challenges;
create policy "participants submit challenges" on public.challenges
  for insert to authenticated
  with check (
    exists (
      select 1 from public.participants p
      join public.game_sessions s on s.id = challenges.session_id
      where p.id = challenges.participant_id
        and p.user_id = auth.uid()
        and not s.grades_released
        and not s.shared_results
    )
  );

drop policy if exists "host reviews challenges" on public.challenges;
create policy "host reviews challenges" on public.challenges
  for update to authenticated
  using (
    exists (
      select 1 from public.game_sessions s
      where s.id = challenges.session_id and s.host_id = auth.uid()
    )
  );

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid references public.game_sessions(id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "users read own notifications" on public.notifications;
create policy "users read own notifications" on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "users update own notifications" on public.notifications;
create policy "users update own notifications" on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 4. RPCs for Quiz Approval/Publishing & Profile Role/Status Administration
create or replace function public.qa_review_quiz(
  p_quiz_id uuid,
  p_next_status text,
  p_note text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  qz public.quizzes%rowtype;
  ver_id uuid;
begin
  select * into qz from public.quizzes where id = p_quiz_id for update;
  if not found then raise exception 'Quiz not found' using errcode = 'P0002'; end if;

  if p_next_status = 'pending_approval' then
    if qz.host_id <> auth.uid() or not qa_private.has_permission('createQuizzes') then
      raise exception 'Only the quiz owner can submit for approval' using errcode = '42501';
    end if;
    update public.quizzes set status = 'pending_approval' where id = p_quiz_id;
    return null;
  elsif p_next_status in ('approved', 'rejected') then
    if not qa_private.has_permission('approveQuizzes') then
      raise exception 'Approval permission required' using errcode = '42501';
    end if;
    if p_next_status = 'rejected' and nullif(btrim(coalesce(p_note, '')), '') is null then
      raise exception 'Enter a review note when rejecting a quiz' using errcode = '22023';
    end if;
    update public.quizzes
      set status = p_next_status, review_note = nullif(btrim(p_note), ''), reviewed_by = auth.uid(), reviewed_at = now()
      where id = p_quiz_id;
    return null;
  elsif p_next_status = 'published' then
    if not qa_private.has_permission('publishQuizzes') then
      raise exception 'Publishing permission required' using errcode = '42501';
    end if;
    if qz.status not in ('approved', 'published') and not qa_private.has_permission('approveQuizzes') then
      raise exception 'Quiz must be approved before publishing' using errcode = '42501';
    end if;
    insert into qa_private.quiz_versions (quiz_id, title, practice_allowed, published_by)
      values (qz.id, qz.title, coalesce(qz.qa_allow_practice_copy, qz.allow_copy, false), auth.uid())
      returning id into ver_id;
    update public.quizzes
      set status = 'published', published_by = auth.uid(), published_at = now(), version = version + 1
      where id = p_quiz_id;
    return ver_id;
  else
    raise exception 'Unsupported status transition: %', p_next_status using errcode = '22023';
  end if;
end $$;
revoke all on function public.qa_review_quiz(uuid, text, text) from public, anon, authenticated;
grant execute on function public.qa_review_quiz(uuid, text, text) to authenticated;

commit;
