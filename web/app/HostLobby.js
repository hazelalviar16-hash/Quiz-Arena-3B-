'use client';

import {useEffect, useRef, useState} from 'react';
import NavIconButton, {ArrowIcon} from './NavIconButton';
import manifest from './manifest.json';
import './host-lobby.css';

export function HostLobbyHeader({title, dark, playerCount, nodeCount, sharing, onBack, hasRoom}) {
  return <header className="host-lobby-bar">
    <div className="host-lobby-brand">
      <NavIconButton label="Back to Host Game" exit={hasRoom} onClick={onBack}/>
      <img src={dark ? '/assets/brand/logo-dark.png' : '/assets/brand/logo.png'} alt="Quiz Arena"/>
    </div>
    <h1>{title}</h1>
    <div className="host-lobby-status">
      {playerCount !== null && <span>{playerCount} {playerCount === 1 ? 'player' : 'players'}</span>}
      {nodeCount > 0 && <span className="host-lobby-nodes">{nodeCount} {nodeCount === 1 ? 'node' : 'nodes'} ready</span>}
      {sharing && <details className="host-lobby-share-menu">
        <summary>Share room</summary>
        <RoomShare {...sharing}/>
      </details>}
    </div>
  </header>;
}

export function RoomShare({code, entryUrl, link, qr, localOnly}) {
  const [feedback, setFeedback] = useState('');
  const [manual, setManual] = useState(null);
  const copyField = useRef(null);

  useEffect(() => {
    if (!manual) return;
    copyField.current?.focus();
    copyField.current?.select();
  }, [manual]);

  async function copy(label, value) {
    try {
      await navigator.clipboard.writeText(value);
      setManual(null);
      setFeedback(label + ' copied.');
    } catch {
      setManual({label, value});
      setFeedback('Copy the selected ' + (label === 'Room code' ? 'code' : 'link') + '.');
    }
  }

  return <section className="host-lobby-share" aria-label="Joining details">
    <div className="host-lobby-join-guide">
      <p>{localOnly ? <>Open <strong>Quiz Arena</strong></> : <>Join at <strong>{entryUrl.replace(/^https?:\/\//i, '')}</strong></>}</p>
      <p>Choose <strong>Join</strong> and enter the code, or scan the QR.</p>
    </div>
    <div className="host-lobby-code">
      <h2>Room code</h2>
      <p className="host-lobby-pin" aria-label={'Room code ' + code}>
        <span>{code.slice(0, 3)}</span> <span>{code.slice(3)}</span>
      </p>
      <div className="host-lobby-copy">
        <button type="button" onClick={() => copy('Room code', code)}>Copy code</button>
        <button type="button" disabled={!link} onClick={() => copy('Join link', link)}>Copy link</button>
      </div>
    </div>
    <img className="host-lobby-qr" src={qr} alt="Scan QR to join this room"/>
    <div className="host-lobby-share-notes">
      {localOnly && <p>This join link works on this computer. Use a LAN address to share it with phones.</p>}
      <p role="status">{feedback}</p>
      {manual && <input ref={copyField} readOnly aria-label={manual.label} value={manual.value}/>}
    </div>
  </section>;
}

export function playerCharacter(id) {
  const safe = String(id || '00');
  return Object.fromEntries(manifest.layerOrder.map((layer, index) => {
    const choices = manifest.layers[layer];
    const seed = Number.parseInt(safe.slice(index * 2, index * 2 + 2), 16) || (safe.charCodeAt(index % safe.length) || 0);
    return [layer, choices[seed % choices.length].id];
  }));
}

export function PlayerRoster({players, Avatar}) {
  const known = useRef(new Set(players.map(player => player.player)));
  const [newest, setNewest] = useState(null);

  useEffect(() => {
    const joined = players.filter(player => !known.current.has(player.player));
    known.current = new Set(players.map(player => player.player));
    if (joined.length) setNewest(joined.at(-1).player);
  }, [players]);

  useEffect(() => {
    if (!newest) return;
    const timer = setTimeout(() => setNewest(null), 720);
    return () => clearTimeout(timer);
  }, [newest]);

  if (!players.length) return <div className="host-lobby-empty">
    <img src="/assets/illustrations/multiplayer.png" alt=""/>
    <h2>Waiting for players</h2>
    <p>Joined players will appear here.</p>
  </div>;

  const arrival = players.find(player => player.player === newest);
  const ordered = [...players];
  const useSpotlight = Boolean(arrival && players.length > 5);
  if (arrival && !useSpotlight) {
    ordered.splice(ordered.indexOf(arrival), 1);
    ordered.splice(Math.floor(ordered.length / 2), 0, arrival);
  }

  function playerContent(player) {
    return <>
      <span className="host-lobby-player-art" aria-hidden="true"><Avatar chosen={playerCharacter(player.player)} transparent/></span>
      <strong>{player.name}</strong>
    </>;
  }

  return <div className="host-lobby-roster">
    <ul aria-label="Joined players" className="host-lobby-players" tabIndex={players.length > 8 ? 0 : undefined}>
      {ordered.map(player => <li key={player.player} className="host-lobby-player"
        data-arrival={player.player === newest && !useSpotlight || undefined}
        data-spotlighted={player.player === newest && useSpotlight || undefined}>
        {playerContent(player)}
      </li>)}
    </ul>
    {useSpotlight && <div className="host-lobby-spotlight" aria-hidden="true">
      <div key={arrival.player} className="host-lobby-player" data-arrival>{playerContent(arrival)}</div>
    </div>}
    <p className="host-lobby-announcement" role="status">{arrival ? arrival.name + ' joined.' : ''}</p>
  </div>;
}

export function HostRound({view, now, busy, onAdvance, onPause}) {
  const {phase, stage, total, start, end, pauseAt} = view;
  const seconds = Math.max(0, Math.ceil(((phase === 'starting' ? start : end) - (pauseAt || now)) / 1000));
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  const question = view.questions?.[stage];
  const isLastQuestion = stage + 1 === total;
  const isQuestionOpen = phase === 'question' && seconds > 0;
  const displayPhase = phase === 'question' && !isQuestionOpen ? 'locked' : phase;
  const status = {starting:'Get ready', question:'In play', locked:isLastQuestion ? 'Time’s up' : 'Waiting for the next question…', paused:'Paused'}[displayPhase];

  return <section className="host-lobby-round" aria-label="Session control">
    <div className="host-lobby-question">
      <p>Question {stage + 1} of {total}</p>
      {phase !== 'starting' && question && <>
        <h2>{question.text}</h2>
        {question.type !== 'id' && <ol className="host-lobby-answers">
          {question.choices.map((choice, index) => <li key={index}>{choice}</li>)}
        </ol>}
      </>}
    </div>
    <div className="host-lobby-clock">
      <p className="host-lobby-time" aria-label={'Time remaining ' + time}>{time}</p>
      <p role="status">{status}</p>
      {(isQuestionOpen || phase === 'paused') && <button type="button" className="host-lobby-secondary"
        disabled={busy} onClick={onPause}>{phase === 'paused' ? 'Resume quiz' : 'Pause quiz'}</button>}
      {phase === 'locked' && isLastQuestion && <button type="button" className="host-lobby-primary" disabled={busy} onClick={onAdvance}>
        Finish game <ArrowIcon direction="right" size={20}/>
      </button>}
    </div>
  </section>;
}
