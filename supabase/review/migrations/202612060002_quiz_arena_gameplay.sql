-- Review copy. Requires versioning and a completed ACL/RPC compatibility audit.
begin;

alter table public.game_sessions
  add column qa_version_id uuid,
  add column qa_rules jsonb,
  add column qa_closed_at timestamptz,
  add column qa_released_at timestamptz,
  add foreign key (quiz_id, qa_version_id) references qa_private.quiz_versions(quiz_id, id),
  add constraint qa_session_rules_present check (qa_version_id is null or qa_rules is not null);

create unique index qa_live_room_code on public.game_sessions (room_code)
  where qa_version_id is not null and qa_closed_at is null;

alter table public.participants add column qa_managed boolean not null default false;
create unique index qa_participant_session_user on public.participants (session_id, user_id) where qa_managed;
alter table public.participants add constraint qa_participant_identity
  check (not qa_managed or (session_id is not null and user_id is not null and quiz_id is not null));

create table qa_private.rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id),
  version_id uuid not null,
  question_id uuid not null,
  order_no integer not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  foreign key (version_id, question_id) references qa_private.version_questions(version_id, question_id),
  unique (session_id, order_no),
  unique (id, question_id)
);

alter table public.answers add column qa_round_id uuid, add column qa_received_at timestamptz,
  add column qa_response jsonb, add column qa_awarded_points numeric(12,2),
  add foreign key (qa_round_id, question_id) references qa_private.rounds(id, question_id),
  add constraint qa_answer_fields check (qa_round_id is null or (
    qa_received_at is not null and qa_response is not null and qa_awarded_points >= 0 and qa_awarded_points is not null));
create unique index qa_answer_once_per_round on public.answers (participant_id, qa_round_id)
  where qa_round_id is not null;

create table qa_private.session_reviewers (
  session_id uuid references public.game_sessions(id),
  reviewer_id uuid references public.profiles(id),
  granted_by uuid not null references public.profiles(id),
  granted_at timestamptz not null default clock_timestamp(),
  primary key (session_id, reviewer_id)
);

create table qa_private.grade_adjustments (
  id bigint generated always as identity primary key,
  participant_id uuid not null references public.participants(id),
  round_id uuid not null references qa_private.rounds(id),
  reviewer_id uuid not null references public.profiles(id),
  previous_points numeric(12,2) not null check (previous_points >= 0),
  points numeric(12,2) not null check (points >= 0),
  reason text not null check (btrim(reason) <> ''),
  changed_at timestamptz not null default clock_timestamp()
);
create index qa_grade_latest on qa_private.grade_adjustments (participant_id, round_id, id desc);

alter table public.saved_quizzes add column qa_practice_version_id uuid,
  add foreign key (quiz_id, qa_practice_version_id) references qa_private.quiz_versions(quiz_id, id);

-- Switch the affected API surfaces to the explicitly authorized RPCs below.
-- Old roles and policies remain recorded. Remove table AND column grants.
-- Review executable legacy functions/views separately using the catalog audit.
do $$
declare
  relation text;
  columns text;
begin
  foreach relation in array array['profiles','roles','quizzes','questions','quiz_questions',
    'choices','game_sessions','participants','answers','saved_quizzes'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all privileges on table public.%I from public, anon, authenticated', relation);
    select string_agg(quote_ident(column_name), ', ') into columns
    from information_schema.columns where table_schema = 'public' and table_name = relation;
    execute format('revoke all privileges (%s) on table public.%I from public, anon, authenticated', columns, relation);
  end loop;
end $$;

create function qa_private.hosts(p_session uuid) returns boolean
language sql stable set search_path = ''
as $$
  select qa_private.has_role(array['host','admin']) and exists (
    select from public.game_sessions s where s.id = p_session and s.qa_version_id is not null
      and s.host_id = auth.uid())
$$;

create function qa_private.reviews(p_session uuid) returns boolean
language sql stable set search_path = ''
as $$
  select qa_private.hosts(p_session) or (
    qa_private.has_role(array['moderator','host','admin']) and exists (
      select from qa_private.session_reviewers r where r.session_id = p_session and r.reviewer_id = auth.uid()))
$$;

create function public.qa_open_room(
  p_quiz_id uuid, p_version_id uuid, p_code text, p_mode text,
  p_leaderboard boolean default true, p_multiplier boolean default false,
  p_survival boolean default false, p_mystery boolean default false
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  session_id_saved uuid;
  stored_mode public.game_sessions.session_type%type;
begin
  if not qa_private.has_role(array['host','admin']) or not exists (
    select from public.quizzes q join qa_private.quiz_versions v on v.quiz_id = q.id
    where q.id = p_quiz_id and v.id = p_version_id and q.host_id = auth.uid()
      and not coalesce(q.qa_practice_only, false)
  ) then raise exception 'Published quiz ownership required' using errcode = '42501'; end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or coalesce(p_mode, '') not in ('casual','official') then
    raise exception 'Expected a six-digit room code and a valid mode' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(17835, p_code::integer);
  if exists (select from public.game_sessions s where s.room_code::text = p_code and
    ((s.qa_version_id is not null and s.qa_closed_at is null) or
     (s.qa_version_id is null and coalesce(lower(s.status::text), '') not in
      ('completed','finalized','cancelled','ended','interrupted','closed')))) then
    raise exception 'Room code is already in use' using errcode = '23505';
  end if;
  stored_mode := p_mode;
  insert into public.game_sessions (quiz_id, host_id, room_code, session_type, status, qa_version_id, qa_rules)
  values (p_quiz_id, auth.uid(), p_code, stored_mode, 'waiting', p_version_id, jsonb_build_object(
    'mode', p_mode,
    'leaderboard', p_mode = 'casual' and coalesce(p_leaderboard, true),
    'multiplier', p_mode = 'casual' and coalesce(p_multiplier, false),
    'survival', p_mode = 'casual' and coalesce(p_survival, false),
    'mystery', p_mode = 'casual' and coalesce(p_mystery, false),
    'scoring_version', case when p_mode = 'casual' then 'casual_70_30_v1' else 'official_fixed_v1' end))
  returning id into session_id_saved;
  return session_id_saved;
end $$;

create function public.qa_join_room(p_code text, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  s public.game_sessions%rowtype;
  player_id uuid;
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in or start a guest session' using errcode = '42501'; end if;
  select * into s from public.game_sessions g where g.room_code::text = p_code
    and g.qa_version_id is not null and g.qa_closed_at is null for share;
  if not found then raise exception 'Room unavailable' using errcode = '22023'; end if;
  select p.id into player_id from public.participants p
    where p.qa_managed and p.session_id = s.id and p.user_id = actor;
  if found then return player_id; end if;
  if s.status::text <> 'waiting' then raise exception 'Room is closed to new players' using errcode = '55000'; end if;

  if auth.jwt() ->> 'is_anonymous' = 'true' then
    perform public.qa_complete_profile(coalesce(nullif(btrim(p_display_name), ''), 'Guest'));
  elsif not exists (select from public.profiles where id = actor) then
    raise exception 'Complete your profile first' using errcode = '42501';
  end if;
  insert into public.participants (session_id, quiz_id, user_id, score, lives_left, current_streak, status, qa_managed)
    values (s.id, s.quiz_id, actor, 0, case when (s.qa_rules->>'survival')::boolean then 3 else 0 end, 0, 'active', true)
    on conflict (session_id, user_id) where qa_managed do nothing returning id into player_id;
  if player_id is null then
    select p.id into strict player_id from public.participants p
      where p.qa_managed and p.session_id = s.id and p.user_id = actor;
  end if;
  return player_id;
end $$;

create function public.qa_advance_room(p_session_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  s public.game_sessions%rowtype;
  previous qa_private.rounds%rowtype;
  upcoming qa_private.version_questions%rowtype;
  round_id_saved uuid;
  start_time timestamptz;
begin
  if not qa_private.hosts(p_session_id) then raise exception 'Host access required' using errcode = '42501'; end if;
  select * into strict s from public.game_sessions where id = p_session_id for update;
  if s.qa_closed_at is not null then return null; end if;
  select * into previous from qa_private.rounds r where r.session_id = s.id order by r.order_no desc limit 1;
  start_time := clock_timestamp();
  if previous.ends_at > start_time then raise exception 'Round is still open' using errcode = '55000'; end if;
  select * into upcoming from qa_private.version_questions v where v.version_id = s.qa_version_id
    and (previous.order_no is null or v.order_no > previous.order_no) order by v.order_no limit 1;
  if not found then
    update public.game_sessions set status = 'completed', qa_closed_at = start_time,
      current_question_id = null where id = s.id;
    return null;
  end if;
  insert into qa_private.rounds (session_id, version_id, question_id, order_no, starts_at, ends_at)
  values (s.id, upcoming.version_id, upcoming.question_id, upcoming.order_no, start_time,
    start_time + make_interval(secs => upcoming.seconds)) returning id into round_id_saved;
  update public.game_sessions set status = 'active', current_question_id = upcoming.question_id,
    started_at = coalesce(started_at, start_time) where id = s.id;
  return round_id_saved;
end $$;

create function public.qa_room_question(p_session_id uuid)
returns jsonb language sql security definer set search_path = ''
as $$
  select jsonb_build_object('round_id', r.id, 'kind', q.kind, 'prompt', q.prompt,
    'options', q.options, 'media', q.media, 'points', q.points, 'starts_at', r.starts_at, 'ends_at', r.ends_at)
  from public.game_sessions s join qa_private.rounds r on r.session_id = s.id
    join qa_private.version_questions q on q.version_id = r.version_id and q.question_id = r.question_id
  where s.id = p_session_id and s.qa_closed_at is null and statement_timestamp() >= r.starts_at
    and statement_timestamp() < r.ends_at and (qa_private.hosts(s.id) or exists (
      select from public.participants p where p.qa_managed and p.session_id = s.id and p.user_id = auth.uid()))
  order by r.order_no desc limit 1
$$;

create function qa_private.answer_matches(q qa_private.version_questions, response jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
begin
  if q.kind = 'id' then
    if jsonb_typeof(response) is distinct from 'string'
      or char_length(qa_private.normalized_answer(response #>> '{}')) not between 1 and 500 then
      raise exception 'Invalid text answer' using errcode = '22023';
    end if;
    return exists (select from jsonb_array_elements_text(q.answer_key) a(value)
      where qa_private.normalized_answer(a.value) = qa_private.normalized_answer(response #>> '{}'));
  end if;
  if q.kind in ('mc', 'tf') then
    if jsonb_typeof(response) is distinct from 'string' or not exists (
      select from jsonb_array_elements(q.options) o(value) where o.value->'id' = response
    ) then raise exception 'Choice does not belong to this question' using errcode = '22023'; end if;
    return q.answer_key->0 = response;
  end if;
  if jsonb_typeof(response) is distinct from 'array' or jsonb_array_length(response) = 0
    or jsonb_array_length(response) <> (select count(distinct value) from jsonb_array_elements(response))
    or exists (select from jsonb_array_elements(response) a(value) where not exists (
      select from jsonb_array_elements(q.options) o(value) where o.value->'id' = a.value))
    or (q.kind = 'seq' and jsonb_array_length(response) <> jsonb_array_length(q.options)) then
    raise exception 'Invalid choice list' using errcode = '22023';
  end if;
  return case when q.kind = 'seq' then response = q.answer_key
    else response @> q.answer_key and q.answer_key @> response end;
end $$;

create function public.qa_submit_answer(p_participant_id uuid, p_round_id uuid, p_response jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  received timestamptz := clock_timestamp();
  r qa_private.rounds%rowtype;
  s public.game_sessions%rowtype;
  q qa_private.version_questions%rowtype;
  p public.participants%rowtype;
  previous public.answers%rowtype;
  correct_answer boolean;
  awarded numeric(12,2);
  receipt uuid;
  official boolean;
begin
  select * into r from qa_private.rounds where id = p_round_id;
  select * into s from public.game_sessions where id = r.session_id for share;
  select * into p from public.participants a where a.id = p_participant_id and a.qa_managed
    and a.session_id = s.id and a.quiz_id = s.quiz_id and a.user_id = auth.uid() for update;
  if not found then raise exception 'Attempt access denied' using errcode = '42501'; end if;
  official := s.qa_rules->>'mode' = 'official';
  select * into previous from public.answers a where a.participant_id = p.id and a.qa_round_id = r.id;
  if found then
    return jsonb_build_object('id', previous.id, 'accepted', true, 'received_at', previous.qa_received_at) ||
      case when official then '{}'::jsonb else jsonb_build_object('points', previous.qa_awarded_points,
        'correct', previous.is_correct) end;
  end if;
  if s.qa_closed_at is not null or s.status::text <> 'active'
    or r.version_id is distinct from s.qa_version_id
    or s.current_question_id is distinct from r.question_id
    or received < r.starts_at or received >= r.ends_at then
    raise exception 'Round is closed' using errcode = '55000';
  end if;
  if (s.qa_rules->>'survival')::boolean and p.lives_left <= 0 then
    raise exception 'Survival run has ended' using errcode = '55000';
  end if;
  select * into strict q from qa_private.version_questions where version_id = r.version_id and question_id = r.question_id;
  correct_answer := qa_private.answer_matches(q, p_response);
  awarded := case when not correct_answer then 0 when official then q.points
    else round(q.points * (0.7 + 0.3 * extract(epoch from r.ends_at - received) / q.seconds), 2) end;
  if (s.qa_rules->>'multiplier')::boolean and p.current_streak >= 3 then awarded := awarded * 2; end if;

  insert into public.answers (participant_id, question_id, choice_id, text_answer, is_correct,
                              qa_round_id, qa_received_at, qa_response, qa_awarded_points)
    values (p.id, q.question_id, case when q.kind in ('mc','tf') then (p_response #>> '{}')::uuid end,
      case when q.kind = 'id' then p_response #>> '{}' end, correct_answer,
      r.id, received, p_response, awarded) returning id into receipt;
  if not official then
    update public.participants set score = score + awarded,
      current_streak = case when correct_answer then current_streak + 1 else 0 end,
      lives_left = case when (s.qa_rules->>'survival')::boolean and not correct_answer
        then greatest(lives_left - 1, 0) else lives_left end where id = p.id;
  end if;
  return jsonb_build_object('id', receipt, 'accepted', true, 'received_at', received) ||
    case when official then '{}'::jsonb else jsonb_build_object('points', awarded, 'correct', correct_answer) end;
end $$;

create function public.qa_set_reviewer(p_session_id uuid, p_reviewer_id uuid, p_add boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not qa_private.hosts(p_session_id) then raise exception 'Host access required' using errcode = '42501'; end if;
  if p_add then
    if not exists (select from public.profiles p join public.roles r on r.id = p.role_id
        where p.id = p_reviewer_id and lower(r.role_name::text) in ('moderator','host','admin')) then
      raise exception 'Reviewer role is required' using errcode = '42501';
    end if;
    insert into qa_private.session_reviewers (session_id, reviewer_id, granted_by)
      values (p_session_id, p_reviewer_id, auth.uid()) on conflict do nothing;
  else
    delete from qa_private.session_reviewers where session_id = p_session_id and reviewer_id = p_reviewer_id;
  end if;
end $$;

create function qa_private.official_lines(p_participant uuid, p_session uuid)
returns table(round_id uuid, question_id uuid, submitted jsonb, points numeric, maximum integer)
language sql stable set search_path = ''
as $$
  select r.id, r.question_id, a.qa_response, coalesce(g.points, a.qa_awarded_points, 0), q.points
  from qa_private.rounds r join qa_private.version_questions q on q.version_id = r.version_id and q.question_id = r.question_id
  left join public.answers a on a.qa_round_id = r.id and a.participant_id = p_participant
  left join lateral (select x.points from qa_private.grade_adjustments x
    where x.participant_id = p_participant and x.round_id = r.id order by x.id desc limit 1) g on true
  where r.session_id = p_session order by r.order_no
$$;

create function public.qa_grade_official(p_participant_id uuid, p_round_id uuid, p_points numeric, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  s public.game_sessions%rowtype;
  line record;
begin
  select g.* into s from public.participants p join public.game_sessions g on g.id = p.session_id
    where p.id = p_participant_id and p.qa_managed for update of g;
  if not found or not qa_private.reviews(s.id) then raise exception 'Reviewer access required' using errcode = '42501'; end if;
  if s.qa_rules->>'mode' <> 'official' or s.qa_closed_at is null or s.qa_released_at is not null then
    raise exception 'Review is available after completion and before release' using errcode = '55000';
  end if;
  select * into line from qa_private.official_lines(p_participant_id, s.id) where round_id = p_round_id;
  if not found or p_points is null or p_points < 0 or p_points > line.maximum
    or nullif(btrim(p_reason), '') is null then raise exception 'Invalid grade or reason' using errcode = '22023'; end if;
  insert into qa_private.grade_adjustments (participant_id, round_id, reviewer_id, previous_points, points, reason)
    values (p_participant_id, p_round_id, auth.uid(), line.points, round(p_points, 2), btrim(p_reason));
end $$;

create function public.qa_release_official(p_session_id uuid)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  released timestamptz;
begin
  if not qa_private.hosts(p_session_id) then raise exception 'Host access required' using errcode = '42501'; end if;
  update public.game_sessions s set qa_released_at = coalesce(s.qa_released_at, clock_timestamp())
    where s.id = p_session_id and s.qa_closed_at is not null and s.qa_rules->>'mode' = 'official'
    returning qa_released_at into released;
  if not found then raise exception 'Finish the Official Quiz first' using errcode = '55000'; end if;
  return released;
end $$;

create function public.qa_official_result(p_participant_id uuid)
returns jsonb language sql security definer set search_path = ''
as $$
  select jsonb_build_object('released_at', s.qa_released_at,
    'score', coalesce((select sum(x.points) from qa_private.official_lines(p.id,s.id) x), 0),
    'answers', coalesce((select jsonb_agg(to_jsonb(x)) from qa_private.official_lines(p.id,s.id) x), '[]'::jsonb))
  from public.participants p join public.game_sessions s on s.id = p.session_id
  where p.id = p_participant_id and p.qa_managed and s.qa_rules->>'mode' = 'official'
    and s.qa_closed_at is not null
    and (qa_private.reviews(s.id) or (p.user_id = auth.uid() and s.qa_released_at is not null))
$$;

create function public.qa_casual_leaderboard(p_session_id uuid)
returns table(participant_id uuid, player_name text, score numeric)
language sql security definer set search_path = ''
as $$
  select p.id, coalesce(pr.full_name, 'Player'), p.score::numeric
  from public.participants p join public.game_sessions s on s.id = p.session_id
  left join public.profiles pr on pr.id = p.user_id
  where p.qa_managed and s.id = p_session_id and s.qa_rules->>'mode' = 'casual'
    and (qa_private.hosts(s.id) or ((s.qa_rules->>'leaderboard')::boolean and exists (
      select from public.participants self where self.session_id = s.id and self.qa_managed and self.user_id = auth.uid())))
  order by p.score desc, p.id
$$;

-- An entitled player can save the exact played snapshot for personal practice.
create function public.qa_save_practice_copy(p_session_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  s public.game_sessions%rowtype;
begin
  select g.* into s from public.game_sessions g join qa_private.quiz_versions v on v.id = g.qa_version_id
    where g.id = p_session_id and g.qa_closed_at is not null and v.practice_allowed
      and (g.qa_rules->>'mode' = 'casual' or g.qa_released_at is not null)
      and exists (select from public.participants p where p.session_id = g.id and p.qa_managed and p.user_id = auth.uid());
  if not found then raise exception 'Practice copy is unavailable' using errcode = '42501'; end if;
  insert into public.saved_quizzes (user_id, quiz_id, qa_practice_version_id)
    values (auth.uid(), s.quiz_id, s.qa_version_id) on conflict (user_id, quiz_id)
    do update set qa_practice_version_id = excluded.qa_practice_version_id;
  return s.qa_version_id;
end $$;

create function public.qa_practice_copy(p_version_id uuid)
returns jsonb language sql security definer set search_path = ''
as $$
  select jsonb_build_object('title', v.title, 'practice_only', true,
      'questions', (select jsonb_agg(to_jsonb(q) - 'version_id' order by q.order_no)
        from qa_private.version_questions q where q.version_id = v.id))
  from qa_private.quiz_versions v
  where v.id = p_version_id and exists (select from public.saved_quizzes s
    where s.user_id = auth.uid() and s.qa_practice_version_id = v.id)
    and not exists (select from public.game_sessions s where s.qa_version_id = v.id
      and (s.qa_closed_at is null or (s.qa_rules->>'mode' = 'official' and s.qa_released_at is null)))
$$;

-- Enumerate functions by signature so only the new public RPCs are exposed.
do $$
declare
  rpc text;
begin
  foreach rpc in array array[
    'qa_open_room(uuid,uuid,text,text,boolean,boolean,boolean,boolean)', 'qa_join_room(text,text)',
    'qa_advance_room(uuid)', 'qa_room_question(uuid)', 'qa_submit_answer(uuid,uuid,jsonb)',
    'qa_set_reviewer(uuid,uuid,boolean)', 'qa_grade_official(uuid,uuid,numeric,text)',
    'qa_release_official(uuid)', 'qa_official_result(uuid)', 'qa_casual_leaderboard(uuid)',
    'qa_save_practice_copy(uuid)', 'qa_practice_copy(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', rpc);
    execute format('grant execute on function public.%s to authenticated', rpc);
  end loop;
end $$;

commit;
