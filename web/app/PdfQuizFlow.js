'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowIcon } from './NavIconButton';
import './pdf-quiz-flow.css';

const maxPdfBytes = 60 * 1024 * 1024;
const titles = { file: 'Choose a lesson PDF', pages: 'Select lesson pages' };

export const AI_QUESTION_TYPES = [
  ['mc', 'Multiple choice'],
  ['mix', 'Mixed types'],
  ['ms', 'Multiple select'],
  ['tf', 'True or false'],
  ['id', 'Identification'],
  ['seq', 'Sequencing'],
];

const TYPE_LABELS = {
  mc: 'Multiple choice',
  ms: 'Multiple select',
  tf: 'True or false',
  id: 'Identification',
  seq: 'Sequencing',
};

const MIX_ORDER = ['mc', 'id', 'tf', 'seq', 'ms', 'mc', 'id', 'tf', 'seq', 'mc'];

function MiniQuestionVisual({ type, step }) {
  if (type === 'mc') {
    const hit = (step + 1) % 4;
    return (
      <div className="qa-mini-grid-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className={`qa-mini-pill c${i}`}>
            <span className="qa-mini-dot" />
            <span className="qa-mini-pill-bar" />
            {i === hit && <i className="qa-mini-check">✓</i>}
          </div>
        ))}
      </div>
    );
  }
  if (type === 'ms') {
    const c1 = step % 4;
    const c2 = (step + 2) % 4;
    return (
      <div className="qa-mini-grid-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className={`qa-mini-pill c${i}`}>
            <span className="qa-mini-dot" />
            <span className="qa-mini-pill-bar" />
            {(i === c1 || i === c2) && <i className="qa-mini-check sq">✓</i>}
          </div>
        ))}
      </div>
    );
  }
  if (type === 'tf') {
    const trueHit = step % 2 === 0;
    return (
      <div className="qa-mini-grid-2">
        <div className="qa-mini-tf t">
          <span>True</span>
          {trueHit && <i className="qa-mini-check">✓</i>}
        </div>
        <div className="qa-mini-tf f">
          <span>False</span>
          {!trueHit && <i className="qa-mini-check">✓</i>}
        </div>
      </div>
    );
  }
  if (type === 'id') {
    return (
      <div className="qa-mini-id-box">
        <span className="qa-mini-typed" />
        <span className="qa-mini-cursor" />
      </div>
    );
  }
  return (
    <div className="qa-mini-seq-list">
      {[1, 2, 3].map((n, idx) => (
        <div key={n} className="qa-mini-seq-item">
          <span className="qa-mini-seq-n">{n}</span>
          <span className="qa-mini-pill-bar" style={{ maxWidth: `${72 - idx * 14}%` }} />
        </div>
      ))}
    </div>
  );
}

export function QuizGeneratingDeck({
  count,
  questionType = 'mc',
  ready = false,
  embedded = false,
}) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (ready) return;
    const id = setInterval(() => setTick(t => t + 1), 950);
    return () => clearInterval(id);
  }, [ready]);

  const qNum = ready ? count : (tick % count) + 1;
  const activeType =
    questionType === 'mix'
      ? MIX_ORDER[(qNum - 1) % MIX_ORDER.length]
      : TYPE_LABELS[questionType]
        ? questionType
        : 'mc';
  const pct = ready
    ? 100
    : Math.min(92, Math.max(15, Math.round((Math.min(tick + 1, count) / count) * 90)));

  return (
    <div
      className={'qa-clean-forge' + (embedded ? ' is-embedded' : '')}
      role="status"
      aria-live="polite"
    >
      <div className="qa-mini-deck" aria-hidden="true">
        <div className="qa-mini-card" key={ready ? 'ready' : tick}>
          <div className="qa-mini-prompt">
            <span className="qa-mini-line" style={{ width: '82%' }} />
            <span className="qa-mini-line" style={{ width: '54%' }} />
          </div>
          <MiniQuestionVisual type={activeType} step={tick} />
        </div>
      </div>

      <div className="qa-clean-copy">
        <h3>{ready ? `${count} questions ready!` : `Creating ${count} questions…`}</h3>
        <p>
          {ready
            ? 'Opening Quiz Editor…'
            : `Question ${qNum} of ${count} \u00A0·\u00A0 ${TYPE_LABELS[activeType]}`}
        </p>
      </div>

      <div className="qa-clean-progress" aria-hidden="true">
        <div className="qa-clean-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function PdfPagePreview({ pdf, number }) {
  const canvasRef = useRef(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    let cancelled = false;
    let task;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const page = await pdf.getPage(number);
        if (cancelled) return;
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 520 / Math.max(natural.width, natural.height) });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        task = page.render({ canvas, viewport });
        await task.promise;
      } catch {
        if (!cancelled) setUnavailable(true);
      }
    }, { rootMargin: '100px' });
    observer.observe(canvas);
    return () => {
      cancelled = true;
      observer.disconnect();
      task?.cancel();
    };
  }, [pdf, number]);

  return unavailable ? <span className="pdf-quiz-preview-error">Preview unavailable</span> :
    <canvas ref={canvasRef} aria-hidden="true" />;
}

export default function PdfQuizFlow({
  onDraft,
  defaultTopic = '',
}) {
  const [step, setStep] = useState('file');
  const [file, setFile] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [count, setCount] = useState(5);
  const [questionType, setQuestionType] = useState('mc');
  const [busy, setBusy] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const dialog = useRef(null);
  const heading = useRef(null);
  const input = useRef(null);
  const loading = Boolean(file && !pdf);

  useEffect(() => {
    if (dialog.current.open) heading.current.focus();
  }, [step]);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let task;

    async function loadPdf() {
      try {
        const [pdfjs, bytes] = await Promise.all([import('pdfjs-dist/build/pdf.mjs'), file.arrayBuffer()]);
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
        task = pdfjs.getDocument({ data: bytes });
        const document = await task.promise;
        if (!cancelled) {
          setPdf(document);
          setStep('pages');
        }
      } catch (failure) {
        if (cancelled) return;
        setFile(null);
        setError(failure.name === 'PasswordException' ? 'This PDF is password protected. Choose an unlocked copy.' :
          'This PDF could not be opened. Choose a readable PDF and try again.');
      }
    }

    loadPdf();
    return () => {
      cancelled = true;
      task?.destroy().catch(() => { });
    };
  }, [file]);

  function reset() {
    setStep('file');
    setFile(null);
    setPdf(null);
    setSelected(new Set());
    setCount(5);
    setQuestionType('mc');
    setBusy(false);
    setAiReady(false);
    setError('');
    setDragging(false);
  }

  function pickFile(files) {
    if (loading || !files.length) return;
    const first = files[0];
    if (files.length !== 1 || !(first.type === 'application/pdf' || /\.pdf$/i.test(first.name))) {
      setError('Choose one PDF file.');
      return;
    }
    if (first.size > maxPdfBytes) {
      setError('Choose a PDF that is 60 MB or smaller.');
      return;
    }
    setError('');
    setFile(first);
  }

  function togglePage(number) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(number)) next.delete(number);
      else next.add(number);
      return next;
    });
  }

  function goBack() {
    if (busy) return;
    if (step === 'pages') reset();
    else dialog.current.close();
  }

  async function generateFromPdf() {
    if (busy || !pdf || !selected.size) return;
    setBusy(true);
    setAiReady(false);
    setError('');
    try {
      const pages = [...selected].sort((a, b) => a - b);
      const chunks = [];
      for (const num of pages) {
        const page = await pdf.getPage(num);
        const content = await page.getTextContent();
        const text = content.items.map(item => item.str).join(' ').trim();
        if (text) chunks.push(`Page ${num}: ${text}`);
      }
      const lesson = chunks.join('\n\n').slice(0, 12000);
      if (!lesson.trim()) {
        throw new Error('No selectable text found on those pages.');
      }
      const title = (
        defaultTopic ||
        file.name.replace(/\.pdf$/i, '') ||
        'Lesson quiz'
      ).slice(0, 300);

      const res = await fetch('/api/quiz-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: title,
          lesson,
          count,
          questionType,
        }),
      });
      const draft = await res.json();
      if (!res.ok) {
        throw new Error(draft.error || 'Generation failed.');
      }
      setAiReady(true);
      await new Promise(resolve => setTimeout(resolve, 320));
      onDraft?.(draft);
      dialog.current?.close();
    } catch (err) {
      setAiReady(false);
      setError(err.message || 'Could not generate draft.');
    } finally {
      setBusy(false);
    }
  }

  const pageNumbers = pdf ? Array.from({ length: pdf.numPages }, (_, index) => index + 1) : [];
  const allSelected = pageNumbers.length > 0 && selected.size === pageNumbers.length;

  return <>
    <button type="button" className="ai-draft-source ai-draft-source-pdf" aria-haspopup="dialog" onClick={() => {
      dialog.current.showModal();
      heading.current.focus();
    }}>
      <img src="/assets/icons/book.png" alt="" width="40" height="40" />
      <span><strong>PDF to quiz</strong><small>Choose pages from a lesson PDF.</small></span>
      <span className="ai-draft-source-arrow" aria-hidden="true"><ArrowIcon direction="right" size={22}/></span>
    </button>
    <dialog className="pdf-quiz-dialog" ref={dialog} aria-labelledby="pdf-quiz-title" onClose={reset}>
      <header className="pdf-quiz-header">
        <button type="button" className="pdf-quiz-nav" disabled={busy} aria-label={step === 'file' ? 'Back to quiz sources' : 'Go back a step'} onClick={goBack}>
          <ArrowIcon direction="left" size={22}/>
        </button>
        <h2 ref={heading} tabIndex={-1} id="pdf-quiz-title">{titles[step]}</h2>
        <button type="button" className="pdf-quiz-nav pdf-quiz-close" disabled={busy} aria-label="Close PDF selection" onClick={() => !busy && dialog.current.close()}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      {step === 'file' && <div className="pdf-quiz-upload">
        <div className="pdf-quiz-dropzone" data-dragging={dragging || undefined}
          onDragOver={event => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            setDragging(!loading);
          }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
          onDrop={event => {
            event.preventDefault();
            setDragging(false);
            pickFile(event.dataTransfer.files);
          }}>
          <img src="/assets/icons/book.png" alt="" width="46" height="46" />
          <h3>Drop your lesson PDF here</h3>
          <p id="pdf-quiz-limit">One PDF, up to 60 MB</p>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={event => {
            pickFile(event.target.files);
            event.target.value = '';
          }} />
          <button type="button" className="yellow" aria-describedby="pdf-quiz-limit" disabled={loading} onClick={() => input.current.click()}>Browse files</button>
          <p role="status" className="pdf-quiz-status">{loading ? 'Opening ' + file.name + '…' : ''}</p>
          {error && <p role="alert" className="pdf-quiz-error">{error}</p>}
        </div>
        <p className="pdf-quiz-local">The PDF stays in this browser.</p>
      </div>}
      {step === 'pages' && <>
        <div className="pdf-quiz-stage-wrap">
          <div className="pdf-quiz-page-picker" aria-hidden={busy || undefined}>
            <div className="pdf-quiz-page-tools">
              <p role="status">{selected.size} of {pdf.numPages} pages selected</p>
              <button type="button" className="pdf-quiz-text-button" disabled={busy} onClick={() => setSelected(new Set(allSelected ? [] : pageNumbers))}>
                {allSelected ? 'Clear selection' : 'Select all'}
              </button>
            </div>
            <ul className="pdf-quiz-pages">
              {pageNumbers.map(number => <li key={number}>
                <label className="pdf-quiz-page">
                  <input type="checkbox" checked={selected.has(number)} disabled={busy} onChange={() => togglePage(number)} />
                  <span className="pdf-quiz-paper">
                    <PdfPagePreview pdf={pdf} number={number} />
                    <span className="pdf-quiz-page-number">{number}</span>
                  </span>
                </label>
              </li>)}
            </ul>
          </div>
          {busy && (
            <div className="pdf-ai-overlay">
              <QuizGeneratingDeck count={count} questionType={questionType} ready={aiReady} />
            </div>
          )}
        </div>
        <footer className="pdf-quiz-footer">
          {error && <p role="alert" className="pdf-quiz-error">{error}</p>}
          <div className="pdf-quiz-footer-actions">
            <select className="pdf-quiz-count-select" aria-label="Question type" value={questionType} disabled={busy} onChange={e => setQuestionType(e.target.value)}>
              {AI_QUESTION_TYPES.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
            </select>
            <select className="pdf-quiz-count-select" aria-label="Number of questions" value={count} disabled={busy} onChange={e => setCount(Number(e.target.value))}>
              {[3, 5, 10].map(n => <option key={n} value={n}>{n} questions</option>)}
            </select>
            <button type="button" className={'yellow' + (busy ? ' pdf-ai-btn-busy' : '')} disabled={!selected.size || busy} onClick={generateFromPdf}>
              {busy ? 'Creating…' : 'Create'}
            </button>
          </div>
        </footer>
      </>}
    </dialog>
  </>;
}
