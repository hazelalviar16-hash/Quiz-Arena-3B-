import { supabase } from './supabase';

const quizFields = `
  id, title, creator_id, status,
  questions (
    id, question_text, question_type, position,
    answer_options (id, option_text, is_correct, position)
  )
`;
const roomFields = 'id, quiz_id, room_code, status, host_id, current_question_id, question_ends_at';

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

function toArcadeQuiz(row) {
  const questions = [...(row.questions ?? [])]
    .sort((a, b) => a.position - b.position)
    .map(question => {
      const options = [...(question.answer_options ?? [])].sort((a, b) => a.position - b.position);
      return {
        type: question.question_type,
        value: [question.question_text, options.map(option => option.option_text), options.findIndex(option => option.is_correct)],
      };
    });

  return {
    id: row.id,
    title: row.title,
    creatorId: row.creator_id,
    status: row.status,
    questions: questions.map(question => question.value),
    editable: questions.every(({ type, value }) => type === 'multiple_choice' && value[1].length === 4 && value[2] >= 0),
  };
}

export function canPractice(quiz) {
  return quiz.questions.length > 0 && quiz.questions.every(([, options, correct]) => options.length > 1 && correct >= 0);
}

export function canHost(quiz, userId) {
  return Boolean(userId && quiz.creatorId === userId && ['published', 'reviewed'].includes(quiz.status));
}

export async function listQuizzes() {
  const rows = unwrap(await supabase.from('quizzes').select(quizFields).order('created_at', { ascending: false }));
  return rows.map(toArcadeQuiz);
}

export async function readProfileName(userId) {
  const { data } = await supabase.from('profiles').select('full_name').eq('id', userId).maybeSingle();
  return data?.full_name;
}

export async function saveQuizToProject({ id, title, questions }, userId) {
  const payload = questions.map(([text, options, correct]) => ({ text, options, correct }));
  const result = await supabase.rpc('phase3_save_quiz', {
    p_quiz_id: id == null ? null : String(id),
    p_title: title,
    p_questions: payload,
  });

  if (!result.error) {
    return { ...result.data, title, creatorId: userId, editable: true, questions };
  }
  if (result.error.code !== 'PGRST202') throw result.error;
  if (id != null) throw new Error('Editing a shared quiz requires the Phase 3 save function in Supabase.');

  // Projects without the Phase 3 function can still create a draft through the Data API.
  const created = unwrap(await supabase.from('quizzes')
    .insert({ title, description: '', creator_id: userId, creation_method: 'manual' })
    .select('id, title, status, creator_id').single());

  try {
    const questionRows = unwrap(await supabase.from('questions').insert(payload.map((question, index) => ({
      quiz_id: created.id,
      question_text: question.text,
      question_type: 'multiple_choice',
      position: index + 1,
    }))).select('id, position'));

    unwrap(await supabase.from('answer_options').insert(questionRows.flatMap(question => {
      const { options, correct } = payload[question.position - 1];
      return options.map((option, index) => ({
        question_id: question.id,
        option_text: option,
        is_correct: index === correct,
        position: index + 1,
      }));
    })));
  } catch (error) {
    const cleanup = await supabase.from('quizzes').delete().eq('id', created.id).select('id').maybeSingle();
    if (cleanup.error || !cleanup.data) {
      throw new Error(`Quiz setup stopped partway. Check the draft "${title}" before retrying. ${error.message}`);
    }
    throw error;
  }

  return { ...created, creatorId: created.creator_id, editable: true, questions };
}

export async function deleteProjectQuiz(quiz, userId) {
  const row = unwrap(await supabase.from('quizzes').delete()
    .eq('id', quiz.id).eq('creator_id', userId).select('id').maybeSingle());
  if (!row) throw new Error('You do not have access to delete this quiz.');
}

export async function createRoom(quiz, userId) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = String(100000 + Math.floor(Math.random() * 900000));
    const result = await supabase.from('game_sessions').insert({
      quiz_id: quiz.id,
      host_id: userId,
      room_code: code,
      status: 'waiting',
    }).select(roomFields).single();
    if (result.error?.code !== '23505') return unwrap(result);
  }
  throw new Error('Could not reserve a room code. Try hosting again.');
}

export async function joinRoom(code) {
  unwrap(await supabase.rpc('join_game_room', { p_room_code: code }));
  const room = unwrap(await supabase.from('game_sessions').select(roomFields).eq('room_code', code).single());
  return room;
}

export async function readRoom(id) {
  const state = await supabase.rpc('phase3_room_state', { p_room_id: String(id) });
  if (!state.error) {
    const { room, ...play } = state.data;
    return { ...room, play };
  }
  if (state.error.code !== 'PGRST202') throw state.error;
  const [session, players] = await Promise.all([
    supabase.from('game_sessions').select(roomFields).eq('id', id).single(),
    supabase.from('session_players').select('id', { count: 'exact', head: true }).eq('session_id', id),
  ]);
  return { ...unwrap(session), playerCount: players.count };
}

export async function controlRoom(id, action) {
  unwrap(await supabase.rpc('control_game_session', { p_session_id: id, p_action: action }));
}

export async function submitRoomAnswer(roomId, questionId, optionId) {
  unwrap(await supabase.rpc('phase3_answer_room', {
    p_room_id: String(roomId),
    p_question_id: String(questionId),
    p_option_id: String(optionId),
  }));
}

export async function advanceRoom(roomId, questionId) {
  const complete = unwrap(await supabase.rpc('phase3_advance_room', {
    p_room_id: String(roomId),
    p_question_id: questionId == null ? null : String(questionId),
  }));
  if (complete) await controlRoom(roomId, 'finish');
}
