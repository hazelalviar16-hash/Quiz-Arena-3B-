-- Run the complete selection in the existing project's SQL Editor. Export its
-- single JSON result after reviewing function definitions for embedded secrets.
-- The transaction can only read. No account, quiz, or answer records are exported.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '20s';

with app_tables as (
  select c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity, c.relacl
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
), checks as (
  select jsonb_build_object(
    'profiles_without_auth_user', (select count(*) from public.profiles p
      where not exists (select from auth.users u where u.id::text = p.id::text)),
    'profiles_with_unknown_role', (select count(*) from public.profiles p
      where p.role_id is not null and not exists (select from public.roles r where r.id = p.role_id)),
    'quizzes_without_host_profile', (select count(*) from public.quizzes q
      where q.host_id is null or not exists (select from public.profiles p where p.id = q.host_id)),
    'quiz_question_duplicate_pairs', (select count(*) from (
      select quiz_id, question_id from public.quiz_questions group by 1, 2 having count(*) > 1) d),
    'quiz_question_duplicate_positions', (select count(*) from (
      select quiz_id, order_no from public.quiz_questions group by 1, 2 having count(*) > 1) d),
    'quiz_question_orphans', (select count(*) from public.quiz_questions l
      where not exists (select from public.quizzes q where q.id = l.quiz_id)
        or not exists (select from public.questions q where q.id = l.question_id)),
    'quiz_question_missing_settings', (select count(*) from public.quiz_questions l
      where l.order_no is null or l.points is null or l.time_limit is null),
    'choices_without_question', (select count(*) from public.choices c
      where not exists (select from public.questions q where q.id = c.question_id)),
    'sessions_without_quiz', (select count(*) from public.game_sessions s
      where not exists (select from public.quizzes q where q.id = s.quiz_id)),
    'room_code_collision_groups_by_status', (select coalesce(jsonb_object_agg(status, collisions), '{}'::jsonb)
      from (select status, count(*) as collisions from (
        select coalesce(status::text, '<null>') as status, room_code from public.game_sessions
        where room_code is not null group by 1, 2 having count(*) > 1
      ) d group by status) groups),
    'participant_duplicate_session_users', (select count(*) from (
      select session_id, user_id from public.participants
      where session_id is not null and user_id is not null group by 1, 2 having count(*) > 1) d),
    'participants_without_user', (select count(*) from public.participants where user_id is null),
    'participant_quiz_session_mismatch', (select count(*) from public.participants p
      join public.game_sessions s on s.id = p.session_id where p.quiz_id is distinct from s.quiz_id),
    'participants_without_session', (select count(*) from public.participants p
      where p.session_id is not null and not exists (select from public.game_sessions s where s.id = p.session_id)),
    'answer_duplicate_participant_questions', (select count(*) from (
      select participant_id, question_id from public.answers group by 1, 2 having count(*) > 1) d),
    'answer_orphans', (select count(*) from public.answers a
      where not exists (select from public.participants p where p.id = a.participant_id)
         or not exists (select from public.questions q where q.id = a.question_id)),
    'answer_choice_question_mismatch', (select count(*) from public.answers a
      where a.choice_id is not null and not exists (
        select from public.choices c where c.id = a.choice_id and c.question_id = a.question_id)),
    'saved_quiz_duplicate_user_quizzes', (select count(*) from (
      select user_id, quiz_id from public.saved_quizzes group by 1, 2 having count(*) > 1) d)
  ) as value
)
select jsonb_build_object(
  'postgres_version', current_setting('server_version'),
  'relations', (select jsonb_agg(to_jsonb(t) - 'oid' order by relname) from app_tables t),
  'columns', (select jsonb_agg(to_jsonb(c) order by c.table_name, c.ordinal_position)
    from information_schema.columns c where c.table_schema = 'public'),
  'constraints', (select jsonb_agg(jsonb_build_object('relation', c.conrelid::regclass::text,
      'name', c.conname, 'validated', c.convalidated, 'definition', pg_get_constraintdef(c.oid, true))
      order by c.conrelid::regclass::text, c.conname)
    from pg_constraint c where c.conrelid in (select oid from app_tables)),
  'indexes', (select jsonb_agg(jsonb_build_object('relation', i.indrelid::regclass::text,
      'valid', i.indisvalid, 'definition', pg_get_indexdef(i.indexrelid)) order by i.indexrelid)
    from pg_index i where i.indrelid in (select oid from app_tables)),
  'triggers', (select jsonb_agg(jsonb_build_object('relation', t.tgrelid::regclass::text,
      'enabled', t.tgenabled, 'definition', pg_get_triggerdef(t.oid, true)) order by t.tgrelid, t.tgname)
    from pg_trigger t where not t.tgisinternal
      and (t.tgrelid in (select oid from app_tables) or t.tgrelid = 'auth.users'::regclass)),
  'functions', (select jsonb_agg(jsonb_build_object('schema', n.nspname, 'name', p.proname,
      'arguments', pg_get_function_identity_arguments(p.oid), 'acl', p.proacl,
      'definition', pg_get_functiondef(p.oid)) order by n.nspname, p.proname, p.oid)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prokind in ('f', 'p')
      and (n.nspname = 'public' or p.oid in (select t.tgfoid from pg_trigger t
        where not t.tgisinternal and (t.tgrelid in (select oid from app_tables)
          or t.tgrelid = 'auth.users'::regclass)))
      and not exists (select from pg_depend d where d.classid = 'pg_proc'::regclass
        and d.objid = p.oid and d.deptype = 'e')),
  'policies', (select jsonb_agg(to_jsonb(p) order by p.tablename, p.policyname)
    from pg_policies p where p.schemaname = 'public'),
  'table_grants', (select jsonb_agg(to_jsonb(g) order by g.table_name, g.grantee, g.privilege_type)
    from information_schema.table_privileges g where g.table_schema = 'public'),
  'explicit_column_grants', (select jsonb_agg(jsonb_build_object('table', t.relname,
      'column', a.attname, 'acl', a.attacl) order by t.relname, a.attnum)
    from app_tables t join pg_attribute a on a.attrelid = t.oid where a.attacl is not null),
  'roles', (select jsonb_agg(distinct role_name::text) from public.roles),
  'quiz_statuses', (select jsonb_agg(distinct status::text) from public.quizzes),
  'session_statuses', (select jsonb_agg(distinct status::text) from public.game_sessions),
  'session_types', (select jsonb_agg(distinct session_type::text) from public.game_sessions),
  'question_types', (select jsonb_agg(distinct question_type::text) from public.questions),
  'integrity_counts', (select value from checks)
) as quiz_arena_audit;

commit;
