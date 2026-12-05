'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import NavIconButton from './NavIconButton';
import './join-entry.css';

export default function JoinEntry({code, onCodeChange, displayName, onNameChange, defaultName, dark, error, busy, ready, onJoin, onBack}) {
  const heading = useRef(null);
  const dialog = useRef(null);
  const [panel, setPanel] = useState(null);
  const [nameDraft, setNameDraft] = useState('');
  const name = displayName.trim() || defaultName;
  const invalidCode = Boolean(error && code.length !== 6);
  const acceptScannedCode = useCallback(scanned => {
    if (!dialog.current?.open) return;
    onCodeChange(scanned);
    dialog.current.close();
  }, [onCodeChange]);

  useEffect(() => {heading.current?.focus();}, []);

  function openPanel(next) {
    if (next === 'name') setNameDraft(name);
    setPanel(next);
    dialog.current.showModal();
  }

  function saveName(event) {
    event.preventDefault();
    onNameChange(nameDraft.trim() || defaultName);
    dialog.current.close();
  }

  return <section className="qa-join-entry" aria-labelledby="qa-join-title">
    <NavIconButton className="qa-join-back" label="Back to Multiplayer" onClick={onBack}/>
    <div className="qa-join-card">
      <img className="qa-join-brand" src={dark ? '/assets/brand/logo-dark.png' : '/assets/brand/logo.png'} alt="Quiz Arena"/>
      <h1 id="qa-join-title" ref={heading} tabIndex={-1}>Join</h1>
      <form className="qa-join-form" onSubmit={onJoin}>
        <label htmlFor="qa-join-code">Room code</label>
        <div className="qa-join-code-field">
          <input id="qa-join-code" type="text" inputMode="numeric" autoComplete="off"
            value={code} onChange={event => onCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit code" readOnly={busy} aria-invalid={invalidCode || undefined}
            aria-describedby={error ? 'qa-join-error' : undefined}/>
          <div className="qa-join-code-digits" aria-hidden="true">
            {Array.from({length: 6}, (_, index) => (
              <span key={index} data-current={index === Math.min(code.length, 5) || undefined}>{code[index] || '–'}</span>
            ))}
          </div>
        </div>
        {error && <p id="qa-join-error" className="qa-join-error" role="alert">{error}</p>}
        <button type="submit" className="qa-join-primary" disabled={busy || !ready}>
          {busy ? 'Joining…' : 'Join'}
        </button>
      </form>
      <div className="qa-join-secondary">
        <button type="button" className="qa-join-text-button" aria-haspopup="dialog" disabled={busy}
          onClick={() => openPanel('scanner')}>Scan QR code</button>
        <button type="button" className="qa-join-text-button qa-join-name" aria-haspopup="dialog" disabled={busy}
          aria-label={'Change player name. Playing as ' + name} onClick={() => openPanel('name')}>Playing as {name}</button>
      </div>
    </div>

    <dialog ref={dialog} className="qa-join-dialog" aria-labelledby="qa-join-dialog-title" onClose={() => setPanel(null)}>
      <div className="qa-join-dialog-heading">
        <h2 id="qa-join-dialog-title">{panel === 'name' ? 'Player name' : 'Scan QR code'}</h2>
        <button type="button" className="qa-join-text-button" onClick={() => dialog.current.close()}>Close</button>
      </div>
      {panel === 'scanner' && <QRScanner onCode={acceptScannedCode}/>}
      {panel === 'name' && <form className="qa-join-form" onSubmit={saveName}>
        <label htmlFor="qa-join-name">Display name</label>
        <input id="qa-join-name" autoComplete="nickname" maxLength={40} value={nameDraft}
          onChange={event => setNameDraft(event.target.value)}/>
        <button type="submit" className="qa-join-primary">Save name</button>
      </form>}
    </dialog>
  </section>;
}

function QRScanner({onCode}) {
  const video = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    let stream;
    let timer;

    async function scan() {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.BarcodeDetector) {
          setError('Use your phone camera to open the host’s QR link, or enter the room code.');
          return;
        }
        const detector = new window.BarcodeDetector({formats: ['qr_code']});
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}}, audio: false});
        if (!live) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();

        async function detect() {
          if (!live) return;
          try {
            const codes = await detector.detect(video.current);
            if (!live) return;
            for (const {rawValue} of codes) {
              let code = rawValue;
              try { code = new URL(rawValue).searchParams.get('room'); } catch {}
              if (/^\d{6}$/.test(code || '')) {
                onCode(code);
                return;
              }
            }
          } catch {}
          if (live) timer = setTimeout(detect, 250);
        }
        detect();
      } catch {
        if (live) {
          stream?.getTracks().forEach(track => track.stop());
          setError('The camera couldn’t open. Use your phone camera or enter the room code.');
        }
      }
    }

    scan();
    return () => {
      live = false;
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
  }, [onCode]);

  return <>
    <video ref={video} className="qa-join-camera" muted playsInline hidden={Boolean(error)} aria-label="QR camera"/>
    {error && <p role="alert">{error}</p>}
  </>;
}
