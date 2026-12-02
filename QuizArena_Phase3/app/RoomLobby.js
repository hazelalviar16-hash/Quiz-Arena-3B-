'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { advanceRoom, controlRoom, readRoom, submitRoomAnswer } from '../lib/arena-data';

const statusLabels = {
  waiting: 'Waiting for players',
  active: 'Game in progress',
  completed: 'Game complete',
  cancelled: 'Room cancelled',
};

export default function RoomLobby({ session, userId, onLeave }) {
  const [room, setRoom] = useState(session);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [message, setMessage] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [submittedQuestion, setSubmittedQuestion] = useState(null);
  const mounted = useRef(false);
  const request = useRef(0);
  const host = room.host_id === userId;
  const play = room.play;
  const question = play?.question;

  const refresh = useCallback(async () => {
    const requestId = ++request.current;
    try {
      const latest = await readRoom(session.id);
      if (mounted.current && requestId === request.current) {
        setRoom({ ...latest, fetchedAt: performance.now() });
        setSeconds(latest.play?.remainingSeconds ?? 0);
        setRefreshError('');
      }
      return latest;
    } catch (error) {
      if (mounted.current && requestId === request.current) {
        setRefreshError(error.message || 'Could not refresh the room.');
      }
    }
  }, [session.id]);

  useEffect(() => {
    mounted.current = true;
    let stopped = false;
    let timer;
    async function poll() {
      const latest = await refresh();
      if (!stopped && (!latest || ['waiting', 'active'].includes(latest.status))) {
        timer = setTimeout(poll, 1500);
      }
    }
    void poll();
    return () => {
      stopped = true;
      mounted.current = false;
      request.current += 1;
      clearTimeout(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (room.status !== 'active' || !question || !room.question_ends_at) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil(play.remainingSeconds - (performance.now() - room.fetchedAt) / 1000)));
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [room, play, question]);

  async function act(operation) {
    setBusy(true);
    setError('');
    try {
      await operation();
      await refresh();
    } catch (error) {
      setError(error.message || 'Could not update the room.');
    } finally {
      setBusy(false);
    }
  }

  function answer(optionId) {
    return act(async () => {
      await submitRoomAnswer(room.id, question.id, optionId);
      setSubmittedQuestion(question.id);
    });
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.room_code);
      setMessage('Room code copied.');
    } catch {
      setMessage('Select and copy the room code above.');
    }
  }

  return (
    <article className="card stack narrow">
      <h2>{play?.title || session.title || 'Multiplayer room'}</h2>
      <div className="roomcode">{room.room_code}</div>
      <button onClick={copyCode}>Copy room code</button>
      <p role="status">{statusLabels[room.status] || room.status}</p>
      <p>{room.playerCount == null ? 'Loading players…' : `${room.playerCount} joined`}</p>
      {room.status === 'active' && play && question && (
        <section className="stack" aria-labelledby="room-question">
          <div className="controls">
            <span>Question {question.position} of {play.total}</span>
            <strong aria-label="Time remaining">{seconds} s</strong>
          </div>
          <h3 id="room-question">{question.text}</h3>
          {question.options.map(option => (
            <button key={option.id} disabled={busy || seconds === 0 || play.answerId != null || submittedQuestion === question.id}
              onClick={() => answer(option.id)}>
              {option.text}{play.answerId === String(option.id) && ' · Your answer'}{play.correctId === String(option.id) && ' · Correct'}
            </button>
          ))}
          {(play.answerId != null || submittedQuestion === question.id) && <p role="status">Answer submitted.</p>}
        </section>
      )}
      {room.status === 'active' && !play && <p>Live questions require the Phase 3 SQL functions in Supabase.</p>}
      {room.status === 'completed' && play && <p>Your score is <strong>{play.score} / {play.total}</strong>.</p>}
      {host && room.status === 'waiting' && <button className="green" disabled={busy} onClick={() => act(() => controlRoom(room.id, 'start'))}>Start game</button>}
      {host && room.status === 'active' && play && (!question || seconds === 0) && (
        <button className="green" disabled={busy} onClick={() => act(() => advanceRoom(room.id, room.current_question_id))}>
          {room.question_ends_at ? 'Next question or results' : 'Open question'}
        </button>
      )}
      {host && room.status === 'active' && <button disabled={busy} onClick={() => act(() => controlRoom(room.id, 'finish'))}>Finish game</button>}
      {host && ['waiting', 'active'].includes(room.status) && <button disabled={busy} onClick={() => act(() => controlRoom(room.id, 'cancel'))}>Cancel room</button>}
      {!host && room.status === 'waiting' && <p>Waiting for the host to start.</p>}
      {!host && room.status === 'active' && play && !question && <p>Waiting for the host to open the first question.</p>}
      <button onClick={onLeave}>Back to multiplayer</button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {refreshError && <p role="alert">{refreshError}</p>}
    </article>
  );
}
