'use client';

import {useEffect, useRef, useState} from 'react';
import NavIconButton, {ArrowIcon} from './NavIconButton';
import {Photo} from './QuizMedia';
import {points, totalPoints, parseQuestionTime, sharedQuestionTime, MIN_QUESTION_TIME, MAX_QUESTION_TIME} from './QuestionTypes';
import './game-setup.css';

const casualOptions = [
  ['leaderboard', 'Leaderboard', 'Show player rankings.'],
  ['multiplier', 'Streak multiplier', '2× after three correct answers.'],
  ['survival', 'Survival', 'Give each player three lives.'],
  ['mystery', 'Mystery Cards', 'Assign card effects during play.'],
];

export function GameSetup({quiz, quizType, onQuizTypeChange, moderators, setModerators, onBack, onCreate, backLabel, canOfficial = true}) {
  const [casualRules, setCasualRules] = useState({leaderboard: true, multiplier: false, survival: false, mystery: false});
  const [allowPracticeCopy, setAllowPracticeCopy] = useState(quiz?.allowPracticeCopy !== false);
  const [timeInput, setTimeInput] = useState(() => sharedQuestionTime(quiz.questions));
  const moderatorDialog = useRef(null);
  const official = quizType === 'official' && canOfficial;
  const effectiveMode = official ? 'official' : 'casual';
  const questionTime = parseQuestionTime(timeInput);
  const validTime = questionTime !== null;
  const duration = (questionTime ?? 0) * quiz.questions.length;
  const minutes = Math.floor(duration / 60);
  const seconds = String(duration % 60).padStart(2, '0');

  return <section className="gs-setup" aria-label="Review quiz and game rules">
    <NavIconButton inHeader label={'Back to ' + backLabel} onClick={onBack}/>

    <div className="gs-overview">
      <div className="gs-summary">
        <img className="gs-summary-art" src="/assets/illustrations/host-game-setup.webp"
          width={1644} height={957} alt=""/>
        <div className="gs-summary-title">
          <span className="gs-mode">{official ? 'Official Quiz' : 'Casual Quiz'}</span>
          <h2 title={quiz.title}>{quiz.title}</h2>
        </div>
        <dl className="gs-metrics">
          <div><dt>Questions</dt><dd>{quiz.questions.length}</dd></div>
          <div><dt>Total time</dt><dd>{validTime ? `${minutes}:${seconds}` : '—'}</dd></div>
          <div><dt>Points</dt><dd>{totalPoints(quiz)}</dd></div>
        </dl>
      </div>
      <div className="gs-rules">
        <div className="gs-rules-heading">
          <div>
            <h3>Quiz rules</h3>
            <p>{official ? 'Fixed points. The host releases scores privately.' : '70% correctness · 30% speed'}</p>
          </div>
          {(official || canOfficial) && <button type="button" className="gs-secondary"
            onClick={() => onQuizTypeChange(official ? 'casual' : 'official')}>
            Switch to {official ? 'Casual' : 'Official'}
          </button>}
        </div>
        <label className="gs-option gs-timer">
          <span className="gs-option-copy">
            <strong>Seconds per question</strong>
            <small id="gs-timer-help">Use a whole number from {MIN_QUESTION_TIME} to {MAX_QUESTION_TIME} for every question.</small>
          </span>
          <input type="number" aria-label="Seconds per question" aria-describedby="gs-timer-help"
            aria-invalid={!validTime || undefined} min={MIN_QUESTION_TIME} max={MAX_QUESTION_TIME} step={1}
            value={timeInput} onChange={event => setTimeInput(event.target.value)}/>
        </label>
        {!official && <div role="group" aria-label="Casual features" className="gs-options">
          {casualOptions.map(([key, label, hint]) => (
            <label className="gs-option" key={key}>
              <span className="gs-option-copy"><strong>{label}</strong><small id={'gs-rule-' + key}>{hint}</small></span>
              <input type="checkbox" role="switch" aria-label={label} aria-describedby={'gs-rule-' + key}
                checked={casualRules[key]} onChange={event => {
                  const checked = event.target.checked;
                  setCasualRules(current => ({...current, [key]: checked}));
                }}/>
              <span className="gs-switch" aria-hidden="true"/>
            </label>
          ))}
        </div>}
        <label className="gs-option" style={{marginTop: '10px'}}>
          <span className="gs-option-copy"><strong>Allow separate practice copy</strong><small id="gs-rule-practice">Let players save a practice-only copy after the quiz.</small></span>
          <input type="checkbox" role="switch" aria-label="Allow separate practice copy" aria-describedby="gs-rule-practice"
            checked={allowPracticeCopy} onChange={event => setAllowPracticeCopy(event.target.checked)}/>
          <span className="gs-switch" aria-hidden="true"/>
        </label>
      </div>
    </div>

    <div className="gs-footer">
      <button type="button" className="gs-secondary" aria-haspopup="dialog"
        onClick={() => moderatorDialog.current.showModal()}>
        Moderator preview{moderators.length > 0 && ' (' + moderators.length + ')'}
      </button>
      <button type="button" className="green gs-create" disabled={!validTime}
        onClick={() => onCreate({...(!official && casualRules), mode: effectiveMode, allowPracticeCopy, questionTime})}>
        Create game lobby <ArrowIcon direction="right" size={19}/>
      </button>
    </div>

    <ModeratorDialog dialog={moderatorDialog} moderators={moderators} setModerators={setModerators}/>
  </section>;
}

function ModeratorDialog({dialog, moderators, setModerators}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  function addModerator(event) {
    event.preventDefault();
    const displayName = name.trim();
    if (!displayName || moderators.some(moderator => moderator.name.toLowerCase() === displayName.toLowerCase())) {
      setError('Enter a unique moderator name.');
      return;
    }
    setModerators(current => [...current, {id: crypto.randomUUID(), name: displayName, pause: false, advance: false}]);
    setName('');
    setError('');
  }

  return <dialog ref={dialog} className="gs-dialog" aria-labelledby="gs-moderators-title">
    <div className="gs-dialog-heading">
      <h3 id="gs-moderators-title">Moderator preview</h3>
      <button type="button" className="gs-secondary" onClick={() => dialog.current.close()}>Close</button>
    </div>
    <p>Preview who could monitor a session. Live moderator access is currently unavailable.</p>
    <form onSubmit={addModerator} className="gs-moderator-form">
      <label htmlFor="gs-moderator-name">Moderator name</label>
      <div>
        <input id="gs-moderator-name" value={name} maxLength={40}
          onChange={event => {setName(event.target.value); setError('');}}/>
        <button type="submit" className="yellow">Add</button>
      </div>
      {error && <p className="gs-error" role="alert">{error}</p>}
    </form>
    {moderators.length === 0 ? <p>No moderators added.</p> :
      <ul className="gs-roster">
        {moderators.map(moderator => (
          <li key={moderator.id}>
            <div>
              <strong>{moderator.name}</strong>
              <button type="button" className="gs-secondary" aria-label={'Remove ' + moderator.name}
                onClick={() => setModerators(current => current.filter(entry => entry.id !== moderator.id))}>Remove</button>
            </div>
            <div className="gs-permissions" role="group" aria-label={'Permissions for ' + moderator.name}>
              {[['pause', 'Pause / resume'], ['advance', 'Advance questions']].map(([key, label]) => (
                <label key={key}>
                  <input type="checkbox" checked={moderator[key]} onChange={event => {
                    const checked = event.target.checked;
                    setModerators(current => current.map(entry => entry.id === moderator.id ? {...entry, [key]: checked} : entry));
                  }}/>
                  {label}
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>}
  </dialog>;
}
export function ModeratorPreview({room,onBack}){const [role,setRole]=useState(''),[index,setIndex]=useState(0),[paused,setPaused]=useState(false),[seconds,setSeconds]=useState(room.quiz.questions[0][3]?.time||20);const q=room.quiz.questions[index],moderator=room.moderators?.find(m=>m.id===role);useEffect(()=>{if(paused||seconds===0)return;const t=setTimeout(()=>setSeconds(s=>Math.max(0,s-1)),1000);return()=>clearTimeout(t)},[paused,seconds]);return <section className="qe-editor qe-control-screen"><div className="qe-toolbar"><NavIconButton inHeader label="Back to lobby" onClick={onBack}/></div><div className="qe-banner"><h2>SESSION CONTROL PREVIEW</h2><p>Local simulation · No connected remote players</p></div><div className="qe-setup"><article className="qe-panel"><h3>SESSION ROLES</h3><p>Room code: {room.code}</p><label>Preview as<select value={role} onChange={e=>setRole(e.target.value)}><option value="">Host</option>{room.moderators?.map(m=><option key={m.id} value={m.id}>{m.name} (Moderator)</option>)}</select></label><p>Connected devices: 1</p><p>Assigned moderators: {room.moderators?.length||0}</p><p>Remote progress unavailable in local mode.</p></article><article className="qe-panel"><h3>QUESTION {index+1} OF {room.quiz.questions.length} · {seconds}s · {points(q)} pts</h3><h2>{q[0]}</h2><Photo id={q[3]?.image}/><div className="qe-options">{q[1].map((a,j)=><div className="qe-option" key={j}>{a}<Photo id={q[3]?.options?.[j]}/></div>)}</div><div className="qe-toolbar"><button disabled={!!moderator&&!moderator.pause} onClick={()=>setPaused(v=>!v)}>{paused?'Resume':'Pause'}</button><button disabled={index+1===room.quiz.questions.length||!!moderator&&!moderator.advance} onClick={()=>{setIndex(i=>i+1);setSeconds(room.quiz.questions[index+1][3]?.time||20)}}>Next question</button></div></article></div></section>}
