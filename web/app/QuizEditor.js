'use client';

import {useEffect, useRef, useState} from 'react';
import NavIconButton, {ArrowIcon} from './NavIconButton';
import {Photo, Upload} from './QuizMedia';
import {QuizAudio, AudioUpload} from './QuizAudio';
import {types, kind, keys, valid, changeType, points, sharedQuestionTime, withSharedQuestionTime,
  DEFAULT_QUESTION_TIME, MIN_QUESTION_TIME, MAX_QUESTION_TIME} from './QuestionTypes';
import {QUIZ_STATUS_LABELS, quizStatus} from './AccessControl.mjs';

const multiplayerTimePresets = [10, 20, 30];
const soloTimePresets = [...multiplayerTimePresets, 60, 90, 120];
const pointPresets = [0, 1, 2, 5, 10, 20];
const instructions = {
  mc: 'Select one correct answer.',
  ms: 'Select two or more correct answers.',
  tf: 'Select the correct answer.',
  id: 'Players can enter any of these answers. Capitalization is ignored.',
  seq: 'Enter items in the correct order.',
};

function EditorIcon({name}) {
  const paths = {
    check: 'M4 8l3 3 5-6',
    chevron: 'm4 6 4 4 4-4',
    pencil: 'm10 3 3 3M3 10l7-7a2.1 2.1 0 0 1 3 3l-7 7-4 1z',
    arrow: 'M3 8h10M9 4l4 4-4 4',
    image: 'M2 3h12v10H2zM2 11l4-4 3 3 2-2 3 3M10.5 5.5h.01',
    audio: 'M2 6h3l4-3v10l-4-3H2zM11 5a4 4 0 0 1 0 6m1.5-7.5a6 6 0 0 1 0 9',
    duplicate: 'M5 2h9v9H5zM2 5v9h9',
    remove: 'M2 4h12M6 4V2h4v2M4 4l1 10h6l1-10M7 7v4m2-4v4',
  };
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]}/>
    </svg>
  );
}

function AnswerLogo({index}) {
  return <span className="qe-answer-logo" data-tile={index} aria-hidden="true"/>;
}

function QuestionTypeIcon({type}) {
  return <img className="qe-type-icon" src={'/assets/icons/question-types/' + type + '.png'}
    width={36} height={36} alt=""/>;
}

function QuestionTypePicker({type, onChange}) {
  const picker = useRef(null);
  const trigger = useRef(null);

  function choose(nextType) {
    if (nextType !== type && !onChange(nextType)) return;
    picker.current.open = false;
    trigger.current.focus();
  }

  function moveFocus(event) {
    const offset = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2}[event.key];
    if (offset === undefined) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
    const index = buttons.indexOf(event.target);
    if (index === -1) return;
    event.preventDefault();
    buttons[index + offset]?.focus();
  }

  return <div className="qe-property">
    <span>Question type</span>
    <details className="qe-popover qe-type-picker" name="qe-popover" ref={picker}>
      <summary className="qe-control qe-type-trigger" aria-label={'Question type, ' + types[type]} ref={trigger}>
        <QuestionTypeIcon type={type}/>
        <span>{types[type]}</span>
        <EditorIcon name="chevron"/>
      </summary>
      <div className="qe-popover-panel qe-type-options" role="group" aria-label="Question types" onKeyDown={moveFocus}>
        {Object.entries(types).map(([value, label]) => (
          <button className="qe-type-option" type="button" key={value} aria-pressed={type === value}
            onClick={() => choose(value)}>
            <QuestionTypeIcon type={value}/>
            <span>{label}</span>
            {type === value && <EditorIcon name="check"/>}
          </button>
        ))}
      </div>
    </details>
  </div>;
}

function NumberSetting({label, value, unit, presets, min, max, fallback, onChange}) {
  return (
    <details className="qe-popover" name="qe-popover">
      <summary className="qe-control" aria-label={label + ', ' + value + ' ' + unit}>
        {value} {unit}<EditorIcon name="chevron"/>
      </summary>
      <div className="qe-popover-panel">
        <div className="qe-presets" role="group" aria-label={label + ' presets'}>
          {presets.map(preset => (
            <button type="button" key={preset} aria-pressed={value === preset} onClick={() => onChange(preset)}>
              {preset}{unit === 'seconds' ? 's' : ''}
            </button>
          ))}
        </div>
        <label className="qe-custom-value">
          <span>Custom ({min}–{max})</span>
          <input type="number" aria-label={'Custom ' + label.toLowerCase()} min={min} max={max} key={value}
            defaultValue={value} onBlur={event => {
              const input = event.currentTarget;
              const num = input.value === '' ? fallback : input.valueAsNumber;
              const next = Number.isFinite(num) ? Math.min(max, Math.max(min, Math.round(num))) : fallback;
              input.value = next;
              if (next !== value) onChange(next);
            }} onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}/>
        </label>
      </div>
    </details>
  );
}

const answerText = value => value.trim().toLowerCase().replace(/\s+/g, ' ');

export default function QuizEditor({draft, setDraft, editQ, blank, onBack, onSave, onSubmitApproval, onPublish, canPublish = false, canApprove = false, quizType = null, libraryEdit, backLabel, onPractice, hostProgress, solo = false, dark = false}) {
  const [selected, setSelected] = useState(0);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState(null);
  const editor = useRef(null);
  const titleMenu = useRef(null);
  const titleInput = useRef(null);
  const questionList = useRef(null);
  const focusQuestion = useRef(false);
  const propertiesHeading = useRef(null);
  const duplicateAction = useRef(null);
  const {questions} = draft;
  const index = Math.min(selected, questions.length - 1);
  const question = questions[index];
  const meta = question[3] || {};
  const type = kind(question);
  const correctKeys = keys(question);
  const hasChoice = !['id', 'seq'].includes(type);
  const time = meta.time || 20;
  const score = points(question);

  useEffect(() => {
    const list = questionList.current;
    const active = list?.querySelector('[aria-current="step"]');
    if (!active || !list.clientHeight) return;
    if (focusQuestion.current) {
      active.focus({preventScroll: true});
      focusQuestion.current = false;
    }
    const top = active.offsetTop;
    const bottom = top + active.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [index, questions.length]);

  useEffect(() => {
    function dismiss(event) {
      const openMenu = editor.current?.querySelector('.qe-popover[open]');
      if (!openMenu) return;
      if (event.type === 'click' && !openMenu.contains(event.target)) openMenu.open = false;
      if (event.type === 'keydown' && event.key === 'Escape') {
        openMenu.open = false;
        openMenu.querySelector('summary').focus();
        event.preventDefault();
      }
    }
    document.addEventListener('click', dismiss, true);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('click', dismiss, true);
      document.removeEventListener('keydown', dismiss);
    };
  }, []);

  function select(nextIndex) {
    setSelected(nextIndex);
    setPreview(false);
    setError(null);
  }

  function patch(values) {
    editQ(index, current => [current[0], current[1], current[2], {...current[3], ...values}]);
  }

  function finish(action) {
    if (!draft.title.trim()) {
      setError({field: 'title', message: 'Enter a quiz title first.'});
      titleMenu.current.open = true;
      titleInput.current.focus();
      return;
    }
    const invalid = questions.findIndex(item => !valid(item));
    if (invalid !== -1) {
      select(invalid);
      setError({field: 'question', message: 'Complete the question text and answers, then check the correct answer selection.'});
      return;
    }
    action();
  }

  function addQuestion() {
    setDraft(current => {
      const updated = [...current.questions, blank()];
      return {...current, questions: solo ? updated : withSharedQuestionTime(updated)};
    });
    select(questions.length);
  }

  function editQuestionList(duplicate, fromSidebar = false) {
    if (fromSidebar) focusQuestion.current = true;
    else if (!duplicate && questions.length === 2) duplicateAction.current.focus();
    setDraft(current => {
      const updated = solo ? [...current.questions] : withSharedQuestionTime(current.questions);
      if (duplicate) updated.splice(index + 1, 0, structuredClone(updated[index]));
      else updated.splice(index, 1);
      return {...current, questions: updated};
    });
    select(duplicate ? index + 1 : Math.max(0, index - 1));
  }

  return (
    <section className="qe-workspace" aria-label="Quiz editor" ref={editor}>
      <header className="qe-header">
        <div className="qe-identity">
          <NavIconButton label={'Back to ' + (backLabel || (libraryEdit ? 'Library' : 'Host Game'))} onClick={onBack}/>
          <img className="qe-logo" src={'/assets/brand/' + (dark ? 'logo-dark' : 'logo') + '.png'} alt="Quiz Arena"/>
          <details className="qe-popover qe-title-menu" name="qe-popover" ref={titleMenu}>
            <summary className="qe-title-trigger" aria-label="Edit quiz details">
              <span>{draft.title.trim() || 'Untitled quiz'}</span><EditorIcon name="pencil"/>
            </summary>
            <div className="qe-popover-panel qe-quiz-details">
              <label className="qe-field">
                Quiz title
                <input ref={titleInput} value={draft.title} placeholder="e.g. Computer Fundamentals"
                  aria-invalid={error?.field === 'title'} aria-describedby={error?.field === 'title' ? 'qe-title-error' : undefined}
                  onChange={event => {
                    const title = event.currentTarget.value;
                    if (title.trim() && error?.field === 'title') setError(null);
                    setDraft(current => ({...current, title}));
                  }}/>
              </label>
              {error?.field === 'title' && <p className="qe-error-message" id="qe-title-error" role="alert">{error.message}</p>}
              <div className="qe-field">
                <span>Quiz cover <small>(optional)</small></span>
                <Upload compact id={draft.coverImage} label="Add cover"
                  onChange={coverImage => setDraft(current => ({...current, coverImage}))}/>
              </div>
              {!solo && <>
                <label className="qe-field">
                  <input type="checkbox" checked={draft.allowPracticeCopy !== false}
                    onChange={event => setDraft(current => ({...current, allowPracticeCopy: event.target.checked}))}/>
                  <span>Allow players to save a separate practice copy</span>
                </label>
                {draft.status && <p className="qe-field"><small>Status: <strong>{QUIZ_STATUS_LABELS[quizStatus(draft)]}</strong>{draft.reviewNote ? ` — ${draft.reviewNote}` : ''}</small></p>}
              </>}
              {solo && ['subject', 'folder'].map(field => (
                <label className="qe-field" key={field}>
                  {field === 'subject' ? 'Subject' : 'Folder'}
                  <input value={draft[field] || ''} maxLength={100} onChange={event => {
                    const value = event.currentTarget.value;
                    setDraft(current => ({...current, [field]: value}));
                  }}/>
                </label>
              ))}
              <button type="button" className="qe-button" onClick={() => {
                titleMenu.current.open = false;
                titleMenu.current.querySelector('summary').focus();
              }}>Done</button>
            </div>
          </details>
        </div>
        <p className="qe-autosave"><EditorIcon name="check"/> Draft autosaves on this device{!solo && (draft.quizType || quizType) ? ` · ${(draft.quizType || quizType) === 'official' ? 'Official' : 'Casual'}` : ''}</p>
        <div className="qe-header-actions">
          {onPractice && <button type="button" className="qe-button qe-practice" onClick={() => finish(onPractice)}>Save &amp; practice</button>}
          <button type="button" className="qe-button" aria-pressed={preview}
            onClick={() => setPreview(value => !value)}>{preview ? 'Return to editor' : solo ? 'Preview quiz' : 'Preview'}</button>
          <button type="button" className="qe-button qe-primary" onClick={() => finish(onSave)}>
            {libraryEdit || solo ? 'Save to library' : <>Continue to setup <ArrowIcon direction="right" size={18}/></>}
          </button>
        </div>
        {hostProgress&&<div className="qe-host-progress">{hostProgress}</div>}
      </header>
      {solo && preview ? (<section className="card stack qa-solo-tools qa-flow-page qa-full-preview"><div className="qa-flow-heading"><h2>Quiz preview</h2><p>{draft.title||'Untitled quiz'} · {draft.subject||'General'}{draft.folder?' · '+draft.folder:''}</p></div><div className="qa-solo-metrics"><div><small>Questions</small><strong>{draft.questions.length}</strong></div><div><small>Complete</small><strong>{questions.filter(valid).length}/{draft.questions.length}</strong></div><div><small>Total points</small><strong>{questions.reduce((sum,item)=>sum+points(item),0)}</strong></div></div><div className="qa-preview-columns"><div className="qa-preview-list"><h3>Question list</h3>{draft.questions.map((item,j)=><article key={j} className="qa-preview-question"><div><b>{j+1}. {item[0]||'Untitled question'}</b><small>{types[kind(item)]} · {points(item)} pts · {item[3]?.time||20}s</small></div><span>{valid(item)?'Ready':'Needs attention'}</span><button onClick={()=>select(j)}>Edit</button></article>)}</div><div className="qa-preview-side"><h3>Available learning activities</h3><p>Practice Quiz (Standard &amp; Survival)</p><p>Flashcards</p><p>Active Recall</p><small>All activities use the same saved questions.</small></div></div>{error&&<p role="alert">{error.message}</p>}<div className="qa-flow-footer"><button onClick={()=>setPreview(false)}>Continue editing</button><button className="yellow" onClick={()=>finish(onSave)}>Save to Study Library</button></div></section>) : <>


      <div className="qe-workspace-body">
        <nav className="qe-navigator" aria-label="Quiz questions">
          <div className="qe-question-list" ref={questionList}>
            {questions.map((item, itemIndex) => {
              const title = item[0].trim() || 'Untitled question';
              const complete = valid(item);
              const current = itemIndex === index;
              const questionType = kind(item);
              const linear = questionType === 'id' || questionType === 'seq';
              return (
                <div className="qe-question-item" data-current={current || undefined} key={itemIndex}>
                  <button type="button" className="qe-question-link" title={title}
                    aria-label={`Question ${itemIndex + 1}: ${title}, ${complete ? 'complete' : 'incomplete'}`}
                    aria-current={current ? 'step' : undefined} onClick={() => select(itemIndex)}>
                    <span className="qe-question-caption" aria-hidden="true">{itemIndex + 1} <span>{types[questionType]}</span></span>
                    <span className="qe-question-thumb" aria-hidden="true">
                      <span className="qe-question-name">{title}</span>
                      <span className="qe-question-thumb-tools">
                        {solo && <span className="qe-question-time">{item[3]?.time || 20}s</span>}
                        {(item[3]?.image || item[3]?.audio) && <span className="qe-question-media"><EditorIcon name={item[3].image ? 'image' : 'audio'}/></span>}
                      </span>
                      <span className="qe-question-thumb-answers" data-linear={linear || undefined}>
                        {item[1].slice(0, 4).map((answer, slot) => <span key={slot} data-filled={Boolean(answer.trim())}/>)}
                      </span>
                      {!complete && <span className="qe-question-incomplete">!</span>}
                    </span>
                  </button>
                  {current && <div className="qe-question-actions">
                    <button type="button" aria-label="Duplicate selected question" title="Duplicate question"
                      onClick={() => editQuestionList(true, true)}><EditorIcon name="duplicate"/></button>
                    <button type="button" aria-label="Remove selected question" title="Remove question" disabled={questions.length === 1}
                      onClick={() => editQuestionList(false, true)}><EditorIcon name="remove"/></button>
                  </div>}
                </div>
              );
            })}
          </div>
          <select className="qe-question-picker qe-select" aria-label="Select question" value={index}
            onChange={event => select(Number(event.currentTarget.value))}>
            {questions.map((item, itemIndex) => (
              <option key={itemIndex} value={itemIndex}>
                {itemIndex + 1}. {(item[0].trim() || 'Untitled question').slice(0, 55)}
              </option>
            ))}
          </select>
          <button type="button" className="qe-button qe-primary qe-add" onClick={addQuestion}>+ Add question</button>
        </nav>

        <article className="qe-canvas" aria-labelledby="qe-question-heading">
          <div className="qe-canvas-heading">
            <div>
              <p className="qe-position">Question {index + 1} of {questions.length}</p>
              <h1 id="qe-question-heading">{preview ? 'Question preview' : 'Edit question'}</h1>
            </div>
            <button type="button" className="qe-button qe-properties-jump" onClick={() => propertiesHeading.current.focus()}>
              Properties
            </button>
          </div>

          {error?.field === 'question' && !valid(question) && <p className="qe-error-message" role="alert">{error.message}</p>}
          {preview ? (
            <div className="qe-preview">
              <h2>{question[0] || 'Untitled question'}</h2>
              <Photo id={meta.image}/>
              <QuizAudio id={meta.audio}/>
              <ol className="qe-answer-list" data-grid={hasChoice}>
                {question[1].map((answer, answerIndex) => (
                  <li key={answerIndex}>
                    {hasChoice && <AnswerLogo index={answerIndex}/>}
                    <div>{answer || 'Empty answer'}<Photo id={meta.options?.[answerIndex]}/></div>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div className="qe-question-form" key={`${index}:${questions.length}:${type}`}>
              <div className="qe-prompt">
                <label className="qe-field">
                  Question text
                  <textarea rows={2} value={question[0]} placeholder="Type your question here…"
                    onChange={event => {
                      const value = event.currentTarget.value;
                      editQ(index, current => [value, ...current.slice(1)]);
                    }}/>
                </label>
                <details className="qe-disclosure qe-media">
                  <summary>
                    <EditorIcon name="image"/>
                    <span>{meta.image || meta.audio ? 'Question media' : 'Add image or audio'}</span>
                  </summary>
                  <div className="qe-media-controls">
                    <div className="qe-field">
                      <span>Question image <small>(optional)</small></span>
                      <Upload compact id={meta.image} label="Add image" onChange={image => patch({image})}/>
                    </div>
                    <AudioUpload id={meta.audio} onChange={audio => patch({audio})}/>
                  </div>
                </details>
              </div>

              <div className="qe-answers" role="group" aria-labelledby="qe-answers-heading" aria-describedby="qe-answer-instructions">
                <h2 id="qe-answers-heading">{type === 'id' ? 'Accepted answers' : type === 'seq' ? 'Answer order' : 'Answers'}</h2>
                <p id="qe-answer-instructions">{instructions[type]}</p>
                <div className="qe-answer-list" data-grid={hasChoice}>
                  {question[1].map((answer, answerIndex) => {
                    const number = answerIndex + 1;
                    const label = `${type === 'id' ? 'Accepted answer' : type === 'seq' ? 'Item' : 'Answer'} ${number}`;
                    const normalized = answerText(answer);
                    const filled = Boolean(normalized);
                    const correct = hasChoice && filled && correctKeys.includes(answerIndex);
                    const duplicate = filled && question[1].some((other, otherIndex) => otherIndex !== answerIndex && answerText(other) === normalized);
                    const errorId = `qe-answer-error-${answerIndex}`;
                    const answerField = {
                      value: answer,
                      placeholder: hasChoice ? `Add answer ${number}` : label,
                      'aria-label': label,
                      'aria-invalid': duplicate,
                      'aria-describedby': duplicate ? errorId : undefined,
                      onChange(event) {
                        const value = event.currentTarget.value.replace(/\r?\n/g, ' ');
                        editQ(index, current => [
                          current[0], current[1].map((item, itemIndex) => itemIndex === answerIndex ? value : item), ...current.slice(2),
                        ]);
                      },
                    };
                    return (
                      <div key={answerIndex} className="qe-answer" data-tile={hasChoice ? answerIndex : undefined}
                        data-filled={filled}>
                        <label className="qe-answer-field">
                          {hasChoice
                            ? <AnswerLogo index={answerIndex}/>
                            : <span className="qe-answer-order" aria-hidden="true">{number}</span>}
                          {type === 'mc' || type === 'ms'
                            ? <span className="qe-answer-text" data-text={answer || answerField.placeholder}>
                              <textarea rows={1} {...answerField}/>
                            </span>
                            : <input readOnly={type === 'tf'} {...answerField}/>}
                        </label>
                        {hasChoice && (
                          <label className="qe-correct-choice">
                            <input type={type === 'ms' ? 'checkbox' : 'radio'} name="qe-correct" checked={correct} disabled={!filled}
                              aria-label={`${label} is correct`} onChange={() => editQ(index, current => {
                                const currentKeys = keys(current);
                                const selection = type !== 'ms' ? answerIndex : currentKeys.includes(answerIndex)
                                  ? currentKeys.filter(key => key !== answerIndex) : [...currentKeys, answerIndex];
                                return [current[0], current[1], selection, ...current.slice(3)];
                              })}/>
                            <span className="qe-correct-mark" aria-hidden="true"><EditorIcon name="check"/></span>
                          </label>
                        )}
                        {type === 'id' && question[1].length > 1 && (
                          <button type="button" className="qe-remove-answer" aria-label={`Remove accepted answer ${number}`}
                            onClick={() => editQ(index, current => [
                              current[0], current[1].filter((_, itemIndex) => itemIndex !== answerIndex), current[2], {...current[3], options: {}},
                            ])}>Remove</button>
                        )}
                        {type !== 'id' && (
                          <Upload compact icon={<EditorIcon name="image"/>} imageFor={label.toLowerCase()}
                            id={meta.options?.[answerIndex]} onChange={id => editQ(index, current => [
                              ...current.slice(0, 3), {...current[3], options: {...current[3]?.options, [answerIndex]: id}},
                            ])}/>
                        )}
                        {duplicate && <p id={errorId} className="qe-error-message">Use a different answer.</p>}
                      </div>
                    );
                  })}
                </div>
                {type === 'id' && (
                  <button type="button" className="qe-button qe-add-answer" onClick={() => editQ(index, current => [
                    current[0], [...current[1], ''], ...current.slice(2),
                  ])}>+ Add accepted answer</button>
                )}
              </div>

              {solo && (
                <details className="qe-disclosure qe-learning">
                  <summary>Learning settings</summary>
                  <div className="qe-learning-fields">
                    <label className="qe-field">Difficulty
                      <select className="qe-select" value={meta.difficulty || 'medium'} onChange={event => patch({difficulty: event.currentTarget.value})}>
                        <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                      </select>
                    </label>
                    <label className="qe-field">Keywords (comma separated)
                      <input value={meta.keywords || ''} maxLength={500} onChange={event => patch({keywords: event.currentTarget.value})}/>
                    </label>
                    <label className="qe-field">Hint
                      <input value={meta.hint || ''} maxLength={500} onChange={event => patch({hint: event.currentTarget.value})}/>
                    </label>
                    <label className="qe-field">Answer explanation
                      <textarea value={meta.explanation || ''} maxLength={3000} onChange={event => patch({explanation: event.currentTarget.value})}/>
                    </label>
                  </div>
                </details>
              )}
            </div>
          )}
        </article>

        <aside className="qe-properties" aria-labelledby="qe-properties-heading">
          <h2 id="qe-properties-heading" tabIndex={-1} ref={propertiesHeading}>Question properties</h2>
          {!solo && <div className="qe-property">
            <span>Time for all questions</span>
            <NumberSetting label="Time for all questions" value={sharedQuestionTime(questions)} unit="seconds"
              min={MIN_QUESTION_TIME} max={MAX_QUESTION_TIME} fallback={DEFAULT_QUESTION_TIME} presets={multiplayerTimePresets}
              onChange={seconds => setDraft(current => ({...current, questions: withSharedQuestionTime(current.questions, seconds)}))}/>
          </div>}
          <div className="qe-property-fields" key={index}>
            <QuestionTypePicker type={type} onChange={nextType => {
              if (question[1].some(answer => answer.trim()) &&
                !window.confirm('Change question type? Existing answer choices and answer images will be cleared.')) return false;
              editQ(index, current => changeType(current, nextType));
              return true;
            }}/>
            {solo && <div className="qe-property">
              <span>Time limit</span>
              <NumberSetting label="Time limit" value={time} unit="seconds" min={5} max={120} fallback={20}
                presets={soloTimePresets} onChange={value => patch({time: value})}/>
            </div>}
            <div className="qe-property">
              <span>Points</span>
              <NumberSetting label="Question points" value={score} unit={score === 1 ? 'point' : 'points'}
                min={0} max={10000} fallback={0} presets={pointPresets} onChange={value => patch({points: value})}/>
              <button type="button" className="qe-apply-points" onClick={() => {
                if (!window.confirm('Apply these points to all questions?')) return;
                setDraft(current => ({
                  ...current,
                  questions: current.questions.map(item => [...item.slice(0, 3), {...item[3], points: score}]),
                }));
              }}>Apply points to all questions</button>
            </div>
          </div>
          <div className="qe-property-actions">
            <button type="button" className="qe-button" aria-label="Duplicate question" ref={duplicateAction}
              onClick={() => editQuestionList(true)}>Duplicate</button>
            <button type="button" className="qe-button qe-remove" aria-label="Remove question" disabled={questions.length === 1}
              onClick={() => editQuestionList(false)}>Remove</button>
          </div>
        </aside>
      </div>

      </>}
    </section>
  );
}
