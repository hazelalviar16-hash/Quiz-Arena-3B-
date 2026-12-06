-- Review copy. Reconcile with the catalog audit before promotion to supabase/migrations.
begin;

create schema qa_private;
revoke all on schema qa_private from public, anon, authenticated;
alter default privileges in schema qa_private revoke execute on functions from public;

-- Casts here would conceal schema drift. Confirm the identifiers and units first.
do $$
declare
  missing text;
begin
  select string_agg(requirement.rel || '.' || requirement.col, ', ' order by requirement.rel, requirement.col)
  into missing
  from (values
    ('profiles','id','uuid'), ('profiles','role_id','smallint'),
    ('roles','id','smallint'), ('quizzes','id','uuid'), ('quizzes','host_id','uuid'),
    ('questions','id','uuid'), ('questions','owner_id','uuid'),
    ('choices','id','uuid'), ('choices','question_id','uuid'),
    ('quiz_questions','quiz_id','uuid'), ('quiz_questions','question_id','uuid'),
    ('quiz_questions','order_no','integer'), ('quiz_questions','points','integer'),
    ('quiz_questions','time_limit','integer'),
    ('game_sessions','id','uuid'), ('game_sessions','quiz_id','uuid'), ('game_sessions','host_id','uuid'),
    ('participants','id','uuid'), ('participants','session_id','uuid'), ('participants','user_id','uuid'),
    ('participants','quiz_id','uuid'),
    ('answers','id','uuid'), ('answers','participant_id','uuid'), ('answers','question_id','uuid'),
    ('answers','choice_id','uuid'),
    ('saved_quizzes','quiz_id','uuid'), ('saved_quizzes','user_id','uuid')
  ) requirement(rel, col, typ)
  left join information_schema.columns actual on actual.table_schema = 'public'
    and actual.table_name = requirement.rel and actual.column_name = requirement.col
    and actual.data_type = requirement.typ
  where actual.column_name is null;
  if missing is not null then
    raise exception 'Schema differs from the review baseline: %', missing;
  end if;
end $$;

alter table public.questions
  add column qa_accepted_text jsonb,
  add column qa_media jsonb,
  add constraint qa_accepted_text_array check (qa_accepted_text is null or jsonb_typeof(qa_accepted_text) = 'array'),
  add constraint qa_media_object check (qa_media is null or jsonb_typeof(qa_media) = 'object');

alter table public.quizzes
  add column qa_allow_practice_copy boolean,
  add column qa_practice_only boolean;

create table qa_private.quiz_versions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id),
  title text not null,
  practice_allowed boolean not null,
  published_by uuid not null references public.profiles(id),
  published_at timestamptz not null default clock_timestamp(),
  unique (quiz_id, id)
);
create index qa_quiz_versions_latest on qa_private.quiz_versions (quiz_id, published_at desc);

create table qa_private.version_questions (
  version_id uuid not null references qa_private.quiz_versions(id),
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

create function qa_private.normalized_answer(p_value text) returns text
language sql immutable strict set search_path = ''
as $$ select btrim(regexp_replace(lower(p_value), '[[:space:]]+', ' ', 'g')) $$;

create function qa_private.question_kind(p_type text) returns text
language sql immutable strict set search_path = ''
as $$
  select case regexp_replace(lower(p_type), '[^a-z0-9]', '', 'g')
    when 'mc' then 'mc' when 'multiplechoice' then 'mc'
    when 'ms' then 'ms' when 'multipleselect' then 'ms'
    when 'tf' then 'tf' when 'trueorfalse' then 'tf' when 'truefalse' then 'tf'
    when 'id' then 'id' when 'identification' then 'id'
    when 'seq' then 'seq' when 'sequencing' then 'seq'
  end
$$;

create function qa_private.has_role(p_roles text[]) returns boolean
language sql stable set search_path = ''
as $$
  select auth.uid() is not null
    and (auth.jwt() ->> 'is_anonymous') is distinct from 'true'
    and exists (select from public.profiles p join public.roles r on r.id = p.role_id
      where p.id = auth.uid() and lower(r.role_name::text) = any(p_roles))
$$;

-- Existing profiles are retained. The caller supplies only a display name.
create function public.qa_complete_profile(p_full_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  default_role smallint;
  role_label text := case when auth.jwt() ->> 'is_anonymous' = 'true' then 'guest' else 'player' end;
begin
  if actor is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if exists (select from public.profiles where id = actor) then return actor; end if;
  if char_length(btrim(coalesce(p_full_name, ''))) not between 1 and 40 then
    raise exception 'Enter a display name of 1 to 40 characters' using errcode = '22023';
  end if;
  select r.id into strict default_role from public.roles r where lower(r.role_name::text) = role_label;
  insert into public.profiles (id, full_name, role_id) values (actor, btrim(p_full_name), default_role)
    on conflict (id) do nothing;
  return actor;
end $$;
revoke all on function public.qa_complete_profile(text) from public, anon, authenticated;
grant execute on function public.qa_complete_profile(text) to authenticated;

-- Authoring operates on the existing normalized relations. A new question is
-- added to the reusable bank. A question_id links an owned existing question.
-- Edits to inline question content are copy-on-edit for reused questions.
create function public.qa_save_draft(
  p_quiz_id uuid, p_title text, p_mode text, p_questions jsonb, p_allow_practice boolean default true
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  quiz_id_saved uuid := p_quiz_id;
  item jsonb;
  position_no integer;
  question_id_saved uuid;
  question_kind text;
  stored_kind public.questions.question_type%type;
  legacy_type public.quizzes.type%type;
  expected_options integer;
  correct_options integer;
begin
  if not qa_private.has_role(array['host','admin']) then
    raise exception 'Host access required' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 200
    or p_mode is null or p_mode not in ('casual', 'official')
    or jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) = 0 then
    raise exception 'A title, mode and questions are required' using errcode = '22023';
  end if;
  legacy_type := p_mode;
  if quiz_id_saved is null then
    insert into public.quizzes (host_id, title, type, status, qa_allow_practice_copy)
      values (auth.uid(), btrim(p_title), legacy_type, 'draft', coalesce(p_allow_practice, false))
      returning id into quiz_id_saved;
  else
    update public.quizzes q set title = btrim(p_title), type = legacy_type,
      qa_allow_practice_copy = coalesce(p_allow_practice, false)
      where q.id = quiz_id_saved and q.host_id = auth.uid()
        and q.status::text = 'draft' and not coalesce(q.qa_practice_only, false);
    if not found then raise exception 'Only your own draft can be edited' using errcode = '42501'; end if;
    delete from public.quiz_questions q where q.quiz_id = quiz_id_saved;
  end if;

  for item, position_no in select value, ordinality::integer from jsonb_array_elements(p_questions) with ordinality loop
    if coalesce(item->>'points', '') !~ '^[0-9]{1,5}$' or (item->>'points')::integer > 10000
      or coalesce(item->>'seconds', '') !~ '^[0-9]{1,5}$' or (item->>'seconds')::integer < 1 then
      raise exception 'Invalid points or duration for question %', position_no using errcode = '22023';
    end if;
    if item ? 'question_id' then
      select q.id into question_id_saved from public.questions q
      where q.id = (item->>'question_id')::uuid and q.owner_id = auth.uid();
      if not found then raise exception 'Question bank access denied' using errcode = '42501'; end if;
    else
      question_kind := qa_private.question_kind(item->>'kind');
      if question_kind is null or nullif(btrim(item->>'prompt'), '') is null then
        raise exception 'Invalid question at position %', position_no using errcode = '22023';
      end if;
      stored_kind := case question_kind when 'mc' then 'multiple_choice' when 'ms' then 'multiple_select'
        when 'tf' then 'true_false' when 'id' then 'identification' when 'seq' then 'sequencing' end;
      if question_kind = 'id' then
        if jsonb_typeof(item->'accepted_text') is distinct from 'array'
          or jsonb_array_length(item->'accepted_text') = 0
          or exists (select from jsonb_array_elements(item->'accepted_text') a(value)
            where jsonb_typeof(a.value) <> 'string' or qa_private.normalized_answer(a.value #>> '{}') = '') then
          raise exception 'Enter accepted text answers' using errcode = '22023';
        end if;
      else
        expected_options := case when question_kind = 'tf' then 2 else 4 end;
        if jsonb_typeof(item->'options') is distinct from 'array'
          or jsonb_array_length(item->'options') <> expected_options
          or exists (select from jsonb_array_elements(item->'options') o(value)
            where nullif(qa_private.normalized_answer(o.value->>'text'), '') is null)
          or (select count(distinct qa_private.normalized_answer(o.value->>'text'))
              from jsonb_array_elements(item->'options') o(value)) <> expected_options then
          raise exception 'Enter % distinct choices', expected_options using errcode = '22023';
        end if;
        select count(*) into correct_options from jsonb_array_elements(item->'options') o(value)
          where o.value->'correct' = 'true'::jsonb;
        if (question_kind in ('mc', 'tf') and correct_options <> 1)
          or (question_kind = 'ms' and correct_options not between 2 and 3) then
          raise exception 'Invalid number of correct choices' using errcode = '22023';
        end if;
      end if;

      insert into public.questions (owner_id, text, question_type, requires_manual_check, is_ai_generated,
                                     qa_accepted_text, qa_media)
        values (auth.uid(), btrim(item->>'prompt'), stored_kind, false,
          coalesce(item->'ai_generated' = 'true'::jsonb, false),
          case when question_kind = 'id' then item->'accepted_text' end, item->'media')
        returning id into question_id_saved;
      if question_kind <> 'id' then
        insert into public.choices (question_id, choice_text, position, is_correct)
        select question_id_saved, btrim(o.value->>'text'), o.ordinality::integer,
          coalesce(o.value->'correct' = 'true'::jsonb, false)
        from jsonb_array_elements(item->'options') with ordinality o(value, ordinality);
      end if;
    end if;
    insert into public.quiz_questions (quiz_id, question_id, order_no, points, time_limit)
      values (quiz_id_saved, question_id_saved, position_no, (item->>'points')::integer, (item->>'seconds')::integer);
  end loop;
  return quiz_id_saved;
end $$;
revoke all on function public.qa_save_draft(uuid, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.qa_save_draft(uuid, text, text, jsonb, boolean) to authenticated;

create function public.qa_publish_quiz(p_quiz_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  qz public.quizzes%rowtype;
  new_version uuid;
begin
  if not qa_private.has_role(array['host','admin']) then
    raise exception 'Host access required' using errcode = '42501';
  end if;
  select * into qz from public.quizzes q where q.id = p_quiz_id and q.host_id = auth.uid()
    and q.status::text in ('draft', 'published') and not coalesce(q.qa_practice_only, false) for update;
  if not found then raise exception 'Quiz cannot be published' using errcode = '42501'; end if;
  insert into qa_private.quiz_versions (quiz_id, title, practice_allowed, published_by)
    values (qz.id, qz.title, coalesce(qz.qa_allow_practice_copy, false), auth.uid()) returning id into new_version;

  -- One statement captures the complete ordered version. A failed validation
  -- rolls back publication and leaves draft and historical records as they were.
  insert into qa_private.version_questions
    (version_id, question_id, order_no, points, seconds, kind, prompt, media, options, answer_key)
  select new_version, q.id, l.order_no, l.points, l.time_limit, k.kind, q.text, q.qa_media,
    case when k.kind = 'id' then '[]'::jsonb else coalesce(c.options, '[]'::jsonb) end,
    case k.kind when 'id' then q.qa_accepted_text when 'seq' then c.sequence
      else coalesce(c.correct_choices, '[]'::jsonb) end
  from public.quiz_questions l join public.questions q on q.id = l.question_id
  cross join lateral (select qa_private.question_kind(q.question_type::text)) k(kind)
  cross join lateral (
    select jsonb_agg(jsonb_build_object('id', ch.id, 'text', ch.choice_text)
        order by case when k.kind = 'seq' then md5(new_version::text || ch.id::text) end, ch.position, ch.id) as options,
      jsonb_agg(ch.id order by ch.position, ch.id) as sequence,
      jsonb_agg(ch.id order by ch.id) filter (where ch.is_correct) as correct_choices
    from public.choices ch where ch.question_id = q.id
  ) c where l.quiz_id = p_quiz_id;
  if not found or exists (
    select from qa_private.version_questions v where v.version_id = new_version and (
      nullif(btrim(v.prompt), '') is null or jsonb_array_length(v.answer_key) = 0
      or (v.kind = 'mc' and (jsonb_array_length(v.options) <> 4 or jsonb_array_length(v.answer_key) <> 1))
      or (v.kind = 'tf' and (jsonb_array_length(v.options) <> 2 or jsonb_array_length(v.answer_key) <> 1))
      or (v.kind = 'ms' and (jsonb_array_length(v.options) <> 4 or jsonb_array_length(v.answer_key) not between 2 and 3))
      or (v.kind = 'seq' and jsonb_array_length(v.options) <> 4)
      or (v.kind = 'id' and exists (select from jsonb_array_elements(v.answer_key) a(value)
        where jsonb_typeof(a.value) <> 'string' or qa_private.normalized_answer(a.value #>> '{}') = ''))
    )
  ) then raise exception 'Quiz contains incomplete questions; review the draft first' using errcode = '22023'; end if;
  update public.quizzes q set status = 'published' where q.id = p_quiz_id;
  return new_version;
end $$;
revoke all on function public.qa_publish_quiz(uuid) from public, anon, authenticated;
grant execute on function public.qa_publish_quiz(uuid) to authenticated;

commit;
