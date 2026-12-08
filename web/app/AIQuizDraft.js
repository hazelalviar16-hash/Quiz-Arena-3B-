'use client';

import { useState } from 'react';
import NavIconButton, { ArrowIcon } from './NavIconButton';
import PdfQuizFlow, { AI_QUESTION_TYPES, QuizGeneratingDeck } from './PdfQuizFlow';
import './ai-quiz-draft.css';

const questionCounts = [3, 5, 10];

export default function AIQuizDraft({ onBack, backLabel, onMaterials, ...draftProps }) {
  const [useTopic, setUseTopic] = useState(false);

  return <>
    <NavIconButton inHeader label={useTopic ? 'Back to quiz sources' : 'Back to ' + backLabel}
      onClick={useTopic ? () => setUseTopic(false) : onBack} />
    {useTopic ? <TopicDraftForm {...draftProps} /> : <section className="ai-draft-sources" aria-labelledby="ai-draft-source-title">
      <h2 id="ai-draft-source-title">Choose a quiz source</h2>
      <div className="ai-draft-source-options">
        <PdfQuizFlow
          onDraft={draftProps.onDraft}
          defaultTopic={draftProps.topic}
        />
        <button type="button" className="ai-draft-source" onClick={() => setUseTopic(true)}>
          <img src="/assets/icons/puzzle.png" alt="" width="40" height="40" />
          <span><strong>Topic to quiz</strong><small>Start with a topic or paste lesson notes.</small></span>
          <span className="ai-draft-source-arrow" aria-hidden="true"><ArrowIcon direction="right" size={22}/></span>
        </button>
        {onMaterials && <button type="button" className="ai-draft-source" onClick={onMaterials}>
          <img src="/assets/icons/share.png" alt="" width="40" height="40" />
          <span><strong>Upload file / paste notes</strong><small>Turn lesson material into a study draft.</small></span>
          <span className="ai-draft-source-arrow" aria-hidden="true"><ArrowIcon direction="right" size={22}/></span>
        </button>}
      </div>
      <button type="button" className="ai-draft-manual" onClick={draftProps.onManual}>Create manually instead</button>
    </section>}
  </>;
}

function TopicDraftForm({ topic, setTopic, onDraft, onManual }) {
  const [lesson, setLesson] = useState('');
  const [count, setCount] = useState(5);
  const [questionType, setQuestionType] = useState('mc');
  const [busy, setBusy] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  const [error, setError] = useState('');

  async function generate(event) {
    event.preventDefault();
    if (busy || !topic.trim()) return;
    setBusy(true);
    setAiReady(false);
    setError('');
    try {
      const response = await fetch('/api/quiz-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          lesson: lesson.trim(),
          count,
          questionType,
        }),
      });
      const draft = await response.json();
      if (!response.ok) throw new Error(draft.error || 'Generation failed.');
      setAiReady(true);
      await new Promise(resolve => setTimeout(resolve, 320));
      onDraft(draft);
    } catch (error) {
      setAiReady(false);
      setError(error.message || 'Generation unavailable. Use manual creation.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="ai-draft" aria-labelledby="ai-draft-title">
    <div className="ai-draft-art" aria-hidden="true">
      <img src="/assets/illustrations/host-quiz-ai.webp" alt="" width="1556" height="1011" />
    </div>
    {busy ? (
      <QuizGeneratingDeck count={count} questionType={questionType} ready={aiReady} embedded />
    ) : (
      <form className="ai-draft-form" onSubmit={generate}>
        <div className="ai-draft-intro">
          <h2 id="ai-draft-title">Create a quiz draft</h2>
          <p>Review the generated questions and answers in the editor.</p>
        </div>
        <div className="ai-draft-settings">
          <label className="ai-draft-field ai-draft-topic-field">
            Quiz topic
            <input type="text" required maxLength={300} placeholder="e.g. The solar system"
              value={topic} disabled={busy} onChange={event => setTopic(event.target.value)} />
          </label>
          <label className="ai-draft-field">
            Question type
            <select className="ai-draft-select" value={questionType} disabled={busy}
              onChange={event => setQuestionType(event.target.value)}>
              {AI_QUESTION_TYPES.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
            </select>
          </label>
          <fieldset className="ai-draft-count" disabled={busy}>
            <legend>Questions</legend>
            <div className="ai-draft-options">
              {questionCounts.map(number => <label key={number}>
                <input type="radio" name="question-count" value={number} checked={count === number}
                  onChange={() => setCount(number)} />
                <span>{number}</span>
              </label>)}
            </div>
          </fieldset>
        </div>
        <label className="ai-draft-field">
          <span>Lesson notes <span className="ai-draft-optional">(optional)</span></span>
          <textarea rows={4} maxLength={12000} placeholder="Paste the notes you want the quiz to cover."
            value={lesson} disabled={busy} onChange={event => setLesson(event.target.value)} />
        </label>
        {error && <p className="ai-draft-error" role="alert">{error}</p>}
        <div className="ai-draft-actions">
          <button className="yellow ai-draft-generate" type="submit" disabled={busy || !topic.trim()}>
            Generate draft <ArrowIcon direction="right" size={19} />
          </button>
          <button className="ai-draft-manual" type="button" disabled={busy} onClick={onManual}>Create manually instead</button>
        </div>
      </form>
    )}
  </section>;
}
