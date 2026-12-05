begin;

create or replace function public.phase3_save_quiz(
  p_quiz_id text,
  p_title text,
  p_questions jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_quiz_id public.quizzes.id%type;
  v_status public.quizzes.status%type;
  v_question_id public.questions.id%type;
  v_question jsonb;
  v_position integer;
  v_correct integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to save a quiz.';
  end if;
  if nullif(btrim(p_title), '') is null or jsonb_typeof(p_questions) is distinct from 'array' then
    raise exception 'Enter a quiz title and at least one question.';
  end if;
  if jsonb_array_length(p_questions) = 0 then
    raise exception 'Enter at least one question.';
  end if;

  if p_quiz_id is null then
    insert into public.quizzes (title, description, creator_id, creation_method)
    values (btrim(p_title), '', auth.uid(), 'manual')
    returning id, status into v_quiz_id, v_status;
  else
    update public.quizzes
    set title = btrim(p_title)
    where id::text = p_quiz_id and creator_id = auth.uid() and status = 'draft'
    returning id, status into v_quiz_id, v_status;
    if not found then
      raise exception 'Only your own draft quizzes can be edited.';
    end if;
    delete from public.answer_options
    where question_id in (select id from public.questions where quiz_id = v_quiz_id);
    delete from public.questions where quiz_id = v_quiz_id;
  end if;

  for v_question, v_position in
    select value, ordinality from jsonb_array_elements(p_questions) with ordinality
  loop
    if nullif(btrim(v_question->>'text'), '') is null
       or jsonb_typeof(v_question->'options') is distinct from 'array'
       or coalesce(v_question->>'correct', '') !~ '^[0-3]$' then
      raise exception 'Enter a question, four distinct options, and one correct answer.';
    end if;
    if jsonb_array_length(v_question->'options') <> 4 or
       (select count(distinct lower(nullif(btrim(option), '')))
        from jsonb_array_elements_text(v_question->'options') options(option)) <> 4 then
      raise exception 'Enter four distinct answers for each question.';
    end if;
    v_correct := (v_question->>'correct')::integer;

    insert into public.questions (quiz_id, question_text, question_type, position)
    values (v_quiz_id, btrim(v_question->>'text'), 'multiple_choice', v_position)
    returning id into v_question_id;

    insert into public.answer_options (question_id, option_text, is_correct, position)
    select v_question_id, btrim(option), ordinality = v_correct + 1, ordinality
    from jsonb_array_elements_text(v_question->'options') with ordinality as options(option, ordinality);
  end loop;

  return jsonb_build_object('id', v_quiz_id, 'status', v_status);
end;
$$;

-- Score submissions stay behind the room functions. Use the existing room and question ID types
-- so the receipts follow the same lifecycle as the existing data.
do $$
declare
  room_id_type text;
  question_id_type text;
  option_id_type text;
begin
  select format_type(atttypid, atttypmod) into strict room_id_type
  from pg_catalog.pg_attribute
  where attrelid = 'public.game_sessions'::regclass and attname = 'id';
  select format_type(atttypid, atttypmod) into strict question_id_type
  from pg_catalog.pg_attribute
  where attrelid = 'public.questions'::regclass and attname = 'id';
  select format_type(atttypid, atttypmod) into strict option_id_type
  from pg_catalog.pg_attribute
  where attrelid = 'public.answer_options'::regclass and attname = 'id';

  execute format(
    'create table if not exists public.phase3_room_answers (
       room_id %s not null references public.game_sessions(id) on delete cascade,
       question_id %s not null references public.questions(id) on delete cascade,
       player_id uuid not null references auth.users(id) on delete cascade,
       option_id %s references public.answer_options(id) on delete set null,
       correct boolean not null,
       primary key (room_id, question_id, player_id)
     )', room_id_type, question_id_type, option_id_type
  );
end;
$$;

alter table public.phase3_room_answers enable row level security;
revoke all on public.phase3_room_answers from public, anon, authenticated;

create or replace function public.phase3_room_member(p_room_id text, p_user_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1
    from public.game_sessions room
    where room.id::text = p_room_id
      and (
        room.host_id = p_user_id
        or exists (
          select 1
          from public.session_players player
          where player.session_id = room.id
            and coalesce(to_jsonb(player)->>'user_id', to_jsonb(player)->>'player_id', to_jsonb(player)->>'profile_id') = p_user_id::text
        )
      )
  );
$$;

create or replace function public.phase3_room_state(p_room_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.game_sessions%rowtype;
  v_question jsonb;
  v_answer text;
  v_correct text;
  v_now timestamptz;
begin
  if not public.phase3_room_member(p_room_id, auth.uid()) then
    raise exception 'Join this room before viewing the game.';
  end if;
  select * into strict v_room from public.game_sessions where id::text = p_room_id;
  v_now := clock_timestamp();

  if v_room.status in ('active', 'completed') and v_room.current_question_id is not null then
    select jsonb_build_object('id', question.id, 'text', question.question_text, 'position', question.position,
      'options', coalesce((
        select jsonb_agg(jsonb_build_object('id', option.id, 'text', option.option_text) order by option.position, option.id)
        from public.answer_options option
        where option.question_id = question.id
      ), '[]'::jsonb))
    into v_question
    from public.questions question
    where question.id = v_room.current_question_id and question.quiz_id = v_room.quiz_id;

    select option_id::text into v_answer from public.phase3_room_answers
    where room_id = v_room.id and question_id = v_room.current_question_id and player_id = auth.uid();

    if v_room.status = 'completed' or v_room.question_ends_at <= v_now then
      select id::text into v_correct from public.answer_options
      where question_id = v_room.current_question_id and is_correct order by position, id limit 1;
    end if;
  end if;

  return jsonb_build_object(
    'room', jsonb_build_object(
      'id', v_room.id, 'quiz_id', v_room.quiz_id, 'room_code', v_room.room_code,
      'status', v_room.status, 'host_id', v_room.host_id,
      'current_question_id', v_room.current_question_id, 'question_ends_at', v_room.question_ends_at,
      'playerCount', (select count(*) from public.session_players where session_id = v_room.id)
    ),
    'title', (select title from public.quizzes where id = v_room.quiz_id),
    'question', v_question,
    'answerId', v_answer,
    'correctId', v_correct,
    'remainingSeconds', greatest(0, ceil(extract(epoch from v_room.question_ends_at - v_now))),
    'score', (select count(*) from public.phase3_room_answers
              where room_id = v_room.id and player_id = auth.uid() and correct
                and (question_id is distinct from v_room.current_question_id
                  or v_room.status = 'completed' or v_room.question_ends_at <= v_now)),
    'total', (select count(*) from public.questions where quiz_id = v_room.quiz_id)
  );
end;
$$;

create or replace function public.phase3_answer_room(p_room_id text, p_question_id text, p_option_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.game_sessions%rowtype;
  v_option public.answer_options%rowtype;
begin
  if not public.phase3_room_member(p_room_id, auth.uid()) then
    raise exception 'Join this room before submitting an answer.';
  end if;
  select * into strict v_room from public.game_sessions where id::text = p_room_id for update;
  if v_room.status <> 'active' or v_room.current_question_id::text is distinct from p_question_id
     or v_room.question_ends_at is null or v_room.question_ends_at <= clock_timestamp() then
    raise exception 'This question is closed.';
  end if;

  select option.* into v_option
  from public.answer_options option
  join public.questions question on question.id = option.question_id
  where question.quiz_id = v_room.quiz_id and option.question_id = v_room.current_question_id
    and option.id::text = p_option_id;
  if not found then
    raise exception 'Select an option for this question.';
  end if;

  insert into public.phase3_room_answers (room_id, question_id, player_id, option_id, correct)
  values (v_room.id, v_room.current_question_id, auth.uid(), v_option.id, v_option.is_correct is true)
  on conflict (room_id, question_id, player_id) do nothing;
end;
$$;

create or replace function public.phase3_advance_room(p_room_id text, p_question_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.game_sessions%rowtype;
  v_next_question public.questions.id%type;
begin
  select * into strict v_room from public.game_sessions where id::text = p_room_id for update;
  if auth.uid() is null or v_room.host_id is distinct from auth.uid() then
    raise exception 'Only the host can advance the game.';
  end if;
  if v_room.status <> 'active' or v_room.current_question_id::text is distinct from p_question_id
     or v_room.question_ends_at > clock_timestamp() then
    raise exception 'Wait for the current question to end.';
  end if;

  if v_room.current_question_id is not null and v_room.question_ends_at is null then
    update public.game_sessions
    set question_ends_at = clock_timestamp() + interval '20 seconds'
    where id = v_room.id;
    return false;
  end if;

  select question.id into v_next_question
  from public.questions question
  where question.quiz_id = v_room.quiz_id
    and (v_room.current_question_id is null or (question.position, question.id) > (
      select previous.position, previous.id from public.questions previous
      where previous.id = v_room.current_question_id
    ))
  order by question.position, question.id
  limit 1;

  if v_next_question is null then
    return true;
  end if;

  update public.game_sessions
  set current_question_id = v_next_question, question_ends_at = clock_timestamp() + interval '20 seconds'
  where id = v_room.id;
  return false;
end;
$$;

revoke execute on function public.phase3_save_quiz(text, text, jsonb) from public, anon;
revoke execute on function public.phase3_room_member(text, uuid) from public, anon, authenticated;
revoke execute on function public.phase3_room_state(text) from public, anon;
revoke execute on function public.phase3_answer_room(text, text, text) from public, anon;
revoke execute on function public.phase3_advance_room(text, text) from public, anon;
grant execute on function public.phase3_save_quiz(text, text, jsonb) to authenticated;
grant execute on function public.phase3_room_state(text) to authenticated;
grant execute on function public.phase3_answer_room(text, text, text) to authenticated;
grant execute on function public.phase3_advance_room(text, text) to authenticated;

commit;
