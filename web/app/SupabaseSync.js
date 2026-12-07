'use client';

import {supabase} from './SupabaseClient';
import {
  ASSIGNABLE_ROLES,
  appendAuditEntry,
  normalizePolicy,
  sessionUserFromAccount,
} from './AccessControl.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = value => typeof value === 'string' && UUID_RE.test(value);

const TO_DB_QTYPE = {
  mc: 'multiple_choice',
  ms: 'multiple_select',
  tf: 'true_false',
  id: 'identification',
  seq: 'sequencing',
};

const FROM_DB_QTYPE = {
  multiple_choice: 'mc',
  multiple_select: 'ms',
  true_false: 'tf',
  written: 'id',
  identification: 'id',
  sequencing: 'seq',
};

function mapProfileToUser(profile, email = null) {
  const roleName = String(profile?.roles?.role_name || 'player').toLowerCase();
  const role = ASSIGNABLE_ROLES.includes(roleName)
    ? roleName
    : roleName === 'teacher'
      ? 'host'
      : 'player';
  return {
    ...sessionUserFromAccount({
      id: profile.id,
      name: profile.full_name || email?.split('@')[0] || 'Player',
      email,
      role,
      status: profile.status || 'active',
      permissions: profile.permissions || {},
    }),
    cloud: true,
    rawRole: roleName,
  };
}

/**
 * Restore an active Supabase Auth session and its public.profiles row.
 */
export async function fetchCloudSessionUser() {
  if (!supabase) return null;
  const {data: authData, error: authErr} = await supabase.auth.getUser();
  if (authErr || !authData?.user) return null;

  const {data: profile, error: profErr} = await supabase
    .from('profiles')
    .select('id, full_name, role_id, status, permissions, created_at, roles(role_name)')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profErr || !profile) {
    return {
      id: authData.user.id,
      name: authData.user.user_metadata?.full_name || authData.user.email?.split('@')[0] || 'Player',
      email: authData.user.email || null,
      role: 'player',
      status: 'active',
      permissions: {},
      cloud: true,
    };
  }
  return mapProfileToUser(profile, authData.user.email || null);
}

/**
 * Sign in via Supabase Auth (email + password) and load role/status from public.profiles.
 */
export async function signInWithSupabase(email, password) {
  if (!supabase) throw Error('Supabase is not configured.');
  const {data, error} = await supabase.auth.signInWithPassword({email, password});
  if (error) throw error;
  const user = await fetchCloudSessionUser();
  if (!user) throw Error('Signed in, but profile could not be loaded.');
  if (user.status === 'suspended') {
    await supabase.auth.signOut();
    throw Error('This account has been suspended by an administrator.');
  }
  return user;
}

/**
 * Register a new Supabase Auth user. The DB trigger handle_new_user() creates their profile.
 */
export async function signUpWithSupabase(name, email, password) {
  if (!supabase) throw Error('Supabase is not configured.');
  const {data, error} = await supabase.auth.signUp({
    email,
    password,
    options: {data: {full_name: name}},
  });
  if (error) throw error;
  // When email confirmation is enabled on the Supabase project, session is null until confirmed.
  if (!data.session) {
    return {needsEmailConfirmation: true, user: null};
  }
  const user = await fetchCloudSessionUser();
  return {needsEmailConfirmation: false, user};
}

export async function signOutSupabase() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

/**
 * Load global access policy (public.access_policies id=1).
 */
export async function loadCloudAccessPolicy() {
  if (!supabase) return null;
  const {data, error} = await supabase
    .from('access_policies')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (error || !data) return null;
  return normalizePolicy({
    policyVersion: 2,
    allowSelfRegistration: data.allow_self_registration,
    allowGuestEntry: data.allow_guest_entry,
    defaultNewRole: data.default_new_role,
    enforceRolePermissions: data.enforce_role_permissions,
    rolePermissions: data.role_permissions,
  });
}

export async function saveCloudAccessPolicy(policy, actorId = null) {
  if (!supabase) return;
  await supabase
    .from('access_policies')
    .upsert({
      id: 1,
      allow_self_registration: policy.allowSelfRegistration,
      allow_guest_entry: policy.allowGuestEntry,
      default_new_role: policy.defaultNewRole,
      enforce_role_permissions: policy.enforceRolePermissions,
      role_permissions: policy.rolePermissions,
      updated_at: new Date().toISOString(),
      updated_by: isUuid(actorId) ? actorId : null,
    });
}

/**
 * Load all profiles for Admin & Access directory.
 */
export async function loadCloudProfiles() {
  if (!supabase) return null;
  const {data, error} = await supabase
    .from('profiles')
    .select('id, full_name, role_id, status, permissions, created_at, roles(role_name)')
    .order('created_at', {ascending: false});
  if (error || !Array.isArray(data)) return null;
  return data.map(p => ({
    id: p.id,
    name: p.full_name || 'Unnamed user',
    email: `uid:${p.id.slice(0, 8)}`,
    role: ASSIGNABLE_ROLES.includes(String(p.roles?.role_name || '').toLowerCase())
      ? String(p.roles.role_name).toLowerCase()
      : String(p.roles?.role_name || '').toLowerCase() === 'teacher'
        ? 'host'
        : 'player',
    status: p.status === 'suspended' ? 'suspended' : 'active',
    permissions: p.permissions || {},
    createdAt: p.created_at,
    lastLoginAt: null,
    cloud: true,
  }));
}

export async function updateCloudProfile(targetId, {role, status, permissions}) {
  if (!supabase || !isUuid(targetId)) return {ok: false, error: 'Invalid cloud profile ID.'};
  const patch = {};
  if (role) {
    const {data: roleRow, error: roleErr} = await supabase
      .from('roles')
      .select('id')
      .eq('role_name', role)
      .maybeSingle();
    if (roleErr || !roleRow) return {ok: false, error: `Role "${role}" not found in database.`};
    patch.role_id = roleRow.id;
  }
  if (status) patch.status = status;
  if (permissions !== undefined) patch.permissions = permissions;

  const {error} = await supabase.from('profiles').update(patch).eq('id', targetId);
  if (error) return {ok: false, error: error.message};
  return {ok: true};
}

export async function loadCloudAuditLogs() {
  if (!supabase) return null;
  const {data, error} = await supabase
    .from('audit_logs')
    .select('id, at, actor_label, action, target, detail')
    .order('at', {ascending: false})
    .limit(200);
  if (error || !Array.isArray(data)) return null;
  return data.map(row => ({
    id: row.id,
    at: row.at,
    actor: row.actor_label,
    action: row.action,
    target: row.target,
    detail: row.detail,
  }));
}

export async function recordCloudAuditLog({actorId, actorLabel, action, target = '', detail = ''}) {
  if (!supabase) return;
  await supabase.from('audit_logs').insert({
    actor_id: isUuid(actorId) ? actorId : null,
    actor_label: String(actorLabel || 'User').slice(0, 80),
    action: String(action || 'event').slice(0, 60),
    target: String(target || '').slice(0, 120),
    detail: String(detail || '').slice(0, 240),
  });
}

/**
 * Load visible quizzes (owned by user, published, or pending/reviewable by admin/moderator).
 */
export async function loadCloudQuizzes() {
  if (!supabase) return null;
  const {data: quizRows, error} = await supabase
    .from('quizzes')
    .select(`
      id, host_id, title, type, status, allow_copy, qa_allow_practice_copy,
      qa_practice_only, review_note, version, created_at,
      quiz_questions(
        order_no, points, time_limit,
        questions(
          id, text, question_type, difficulty, explanation,
          accepted_answers, qa_accepted_text, media_url, media_type, qa_media,
          choices(id, choice_text, is_correct, position)
        )
      )
    `)
    .order('created_at', {ascending: false});

  if (error || !Array.isArray(quizRows)) return null;

  return quizRows
    .map(row => {
      const links = [...(row.quiz_questions || [])].sort((a, b) => a.order_no - b.order_no);
      const questions = links
        .map(link => {
          const q = link.questions;
          if (!q) return null;
          const kind = FROM_DB_QTYPE[q.question_type] || 'mc';
          const meta = {
            type: kind,
            time: link.time_limit || 20,
            points: Number.isFinite(link.points) ? link.points : 1,
            difficulty: q.difficulty || 'medium',
            ...(q.explanation ? {explanation: q.explanation} : {}),
            ...(q.qa_media?.hint ? {hint: q.qa_media.hint} : {}),
          };
          if (kind === 'id') {
            const accepted = Array.isArray(q.qa_accepted_text) && q.qa_accepted_text.length
              ? q.qa_accepted_text
              : Array.isArray(q.accepted_answers) && q.accepted_answers.length
                ? q.accepted_answers
                : ['Answer'];
            return [q.text, accepted, 0, meta];
          }
          const sortedChoices = [...(q.choices || [])].sort(
            (a, b) => (a.position ?? 0) - (b.position ?? 0),
          );
          const choiceTexts = sortedChoices.map(c => c.choice_text);
          let correct = 0;
          if (kind === 'ms') {
            correct = sortedChoices
              .map((c, idx) => (c.is_correct ? idx : -1))
              .filter(idx => idx >= 0);
          } else if (kind === 'seq') {
            correct = 0;
          } else {
            const idx = sortedChoices.findIndex(c => c.is_correct);
            correct = idx >= 0 ? idx : 0;
          }
          return [q.text, choiceTexts, correct, meta];
        })
        .filter(Boolean);

      if (!questions.length) return null;
      return {
        id: row.id,
        title: row.title,
        quizType: row.type === 'official' ? 'official' : 'casual',
        status: row.status || 'draft',
        allowPracticeCopy: row.qa_allow_practice_copy ?? row.allow_copy ?? true,
        practiceOnly: Boolean(row.qa_practice_only),
        reviewNote: row.review_note || '',
        version: row.version || 1,
        hostId: row.host_id,
        cloud: true,
        questions,
      };
    })
    .filter(Boolean);
}

/**
 * Save a quiz (insert or update draft) into public.quizzes, questions, choices, and quiz_questions.
 */
export async function saveCloudQuiz(quiz, userId) {
  if (!supabase || !isUuid(userId)) return null;

  const isExisting = isUuid(quiz.id);
  const quizPayload = {
    host_id: userId,
    title: quiz.title.trim().slice(0, 200),
    type: quiz.quizType === 'official' ? 'official' : 'casual',
    status: ['draft', 'pending_approval'].includes(quiz.status) ? quiz.status : 'draft',
    allow_copy: quiz.allowPracticeCopy !== false,
    qa_allow_practice_copy: quiz.allowPracticeCopy !== false,
    qa_practice_only: Boolean(quiz.practiceOnly),
  };

  let quizId = quiz.id;
  if (isExisting) {
    let {error: updErr} = await supabase
      .from('quizzes')
      .update({...quizPayload, status: quiz.status === 'published' ? 'published' : quizPayload.status})
      .eq('id', quizId);
    if (updErr) {
      ({error: updErr} = await supabase.from('quizzes').update(quizPayload).eq('id', quizId));
    }
    if (updErr) throw updErr;
    await supabase.from('quiz_questions').delete().eq('quiz_id', quizId);
  } else {
    let {data: inserted, error: insErr} = await supabase
      .from('quizzes')
      .insert({...quizPayload, status: quiz.status === 'published' ? 'published' : quizPayload.status})
      .select('id')
      .single();
    if (insErr) {
      ({data: inserted, error: insErr} = await supabase
        .from('quizzes')
        .insert(quizPayload)
        .select('id')
        .single());
    }
    if (insErr) throw insErr;
    quizId = inserted.id;
  }

  for (let i = 0; i < quiz.questions.length; i++) {
    const item = quiz.questions[i];
    const meta = item[3] || {};
    const kind = meta.type || 'mc';
    const dbType = TO_DB_QTYPE[kind] || 'multiple_choice';
    const accepted = kind === 'id' ? item[1] : null;

    const {data: qRow, error: qErr} = await supabase
      .from('questions')
      .insert({
        owner_id: userId,
        text: String(item[0] || '').trim(),
        question_type: dbType,
        difficulty: ['easy', 'medium', 'hard'].includes(meta.difficulty) ? meta.difficulty : 'medium',
        explanation: meta.explanation || null,
        accepted_answers: accepted,
        qa_accepted_text: accepted,
        qa_media: meta.hint ? {hint: meta.hint} : null,
      })
      .select('id')
      .single();
    if (qErr) throw qErr;

    if (kind !== 'id') {
      const correctSet = new Set(Array.isArray(item[2]) ? item[2] : [item[2]]);
      const choiceRows = (item[1] || []).map((choiceText, idx) => ({
        question_id: qRow.id,
        choice_text: String(choiceText || '').trim(),
        position: idx + 1,
        is_correct: kind === 'seq' ? true : correctSet.has(idx),
      }));
      const {error: cErr} = await supabase.from('choices').insert(choiceRows);
      if (cErr) throw cErr;
    }

    const {error: linkErr} = await supabase.from('quiz_questions').insert({
      quiz_id: quizId,
      question_id: qRow.id,
      order_no: i,
      points: Number.isFinite(Number(meta.points)) ? Number(meta.points) : 1,
      time_limit: Number.isFinite(Number(meta.time)) && Number(meta.time) > 0 ? Number(meta.time) : 20,
    });
    if (linkErr) throw linkErr;
  }

  return quizId;
}

/**
 * Call the secure qa_review_quiz RPC for submitting, approving, rejecting, or publishing a quiz.
 */
export async function reviewCloudQuiz(quizId, nextStatus, note = null) {
  if (!supabase || !isUuid(quizId)) return {ok: false, error: 'Quiz is local-only.'};
  const {data, error} = await supabase.rpc('qa_review_quiz', {
    p_quiz_id: quizId,
    p_next_status: nextStatus,
    p_note: note || null,
  });
  if (error) return {ok: false, error: error.message};
  return {ok: true, versionId: data};
}

export async function deleteCloudQuiz(quizId) {
  if (!supabase || !isUuid(quizId)) return;
  await supabase.from('quizzes').delete().eq('id', quizId);
}

/**
 * Persist a completed session summary for a cloud quiz (Solo or Multiplayer).
 */
export async function syncCloudAttempt({quizId, userId, mode, score, streak = 0, lives = 3}) {
  if (!supabase || !isUuid(quizId) || !isUuid(userId)) return;
  const {data: session, error: sErr} = await supabase
    .from('game_sessions')
    .insert({
      quiz_id: quizId,
      host_id: userId,
      session_type: mode === 'multiplayer' ? 'multiplayer' : 'solo',
      status: 'finished',
      started_at: new Date().toISOString(),
      ended_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (sErr || !session) return;

  await supabase.from('participants').insert({
    session_id: session.id,
    quiz_id: quizId,
    user_id: userId,
    score: Number(score) || 0,
    lives_left: Number.isInteger(lives) ? lives : 3,
    current_streak: Number.isInteger(streak) ? streak : 0,
    status: 'finished',
  });
}

export function mergeAuditLogs(localLog, cloudLog) {
  if (!Array.isArray(cloudLog)) return localLog;
  const seen = new Set(cloudLog.map(e => `${e.at}:${e.action}:${e.target}`));
  const merged = [...cloudLog];
  for (const item of localLog || []) {
    const k = `${item.at}:${item.action}:${item.target}`;
    if (!seen.has(k)) {
      seen.add(k);
      merged.push(item);
    }
  }
  return merged.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0)).slice(0, 200);
}
