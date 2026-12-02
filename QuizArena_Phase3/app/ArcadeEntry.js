'use client';

import { useState } from 'react';
import { supabase } from '../lib/supabase';
import M from './manifest.json';
import glyphs from './glyphs';
import './arcade-entry.css';

function Mark({ text }) {
  let x = 0;
  const rects = [];
  for (const ch of text) {
    const rows = glyphs[ch]?.split('/');
    if (!rows) {
      x += 4;
      continue;
    }
    rows.forEach((row, y) => Array.from(row).forEach((pixel, i) => {
      if (pixel === '1') rects.push(<rect key={`${x + i}-${y}`} x={x + i} y={y} width="1" height="1" />);
    }));
    x += rows[0].length + 1;
  }
  return <svg viewBox={`0 0 ${x} 7`} fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">{rects}</svg>;
}

function Sprite({ register }) {
  const selected = { outfit: register ? 3 : 0, accessory: 2, hair: 0, face: 0, skin: 0 };
  return (
    <div className="qa3-sprite">
      {M.layerOrder.filter(layer => layer !== 'background').map(layer => (
        <img key={layer} src={'/' + (M.layers[layer][selected[layer] || 0] || M.layers[layer][0]).src} alt="" />
      ))}
    </div>
  );
}

export default function ArcadeEntry({ onGuest }) {
  const [register, setRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function switchMode(value) {
    setRegister(value);
    setError('');
    setMessage('');
    setPassword('');
    setConfirm('');
    setVisible(false);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');

    if (!supabase) {
      setError('Set the Supabase URL and publishable key in QuizArena_Phase3/.env.local.');
      return;
    }
    if (register && (!name.trim() || password.length < 8 || password !== confirm)) {
      setError('Enter a player name and matching passwords of at least 8 characters.');
      return;
    }

    setBusy(true);
    try {
      const credentials = { email: email.trim(), password };
      const result = register
        ? await supabase.auth.signUp({
          ...credentials,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: window.location.origin,
          },
        })
        : await supabase.auth.signInWithPassword(credentials);

      if (result.error) throw result.error;
      if (register && !result.data.session) {
        switchMode(false);
        setMessage('Check your email for a confirmation link, then log in.');
      }
    } catch (error) {
      setError(error.message || 'Account access is unavailable. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={'qa3-entry ' + (register ? 'qa3-new' : 'qa3-return')}>
      <div className="qa3-floor" aria-hidden="true" />
      <div className="qa3-brand">
        <img src="/assets/brand/app-icon.png" alt="" />
        <div role="img" aria-label="Quiz Arena"><Mark text="QUIZ ARENA" /></div>
      </div>
      <div className="qa3-stage">
        <div className="qa3-side" aria-hidden="true">
          <div className="qa3-flag"><Mark text={register ? 'NEW' : 'PLAY'} /><img src="/assets/illustrations/trophy.png" alt="" /></div>
          <Sprite register={register} />
          <div className="qa3-platform" />
        </div>
        <section className="qa3-cab" aria-labelledby="qa3-heading">
          <div className="qa3-marquee">
            <span className="qa3-bulb" />
            <div><h1 id="qa3-heading">{register ? 'New Player' : 'Player Login'}</h1><p>{register ? 'Your adventure starts here.' : 'Welcome back!'}</p></div>
            <span className="qa3-bulb" />
          </div>
          <div className="qa3-form-panel">
            <div className="qa3-tabs" aria-label="Account access">
              <button type="button" disabled={busy} aria-pressed={!register} onClick={() => switchMode(false)}>LOG IN</button>
              <button type="button" disabled={busy} aria-pressed={register} onClick={() => switchMode(true)}>SIGN UP</button>
            </div>
            <form onSubmit={submit} className="qa3-form" aria-busy={busy}>
              {register && <label>Player name<input required maxLength={30} autoComplete="nickname" value={name} onChange={event => setName(event.target.value)} placeholder="Enter your player name" /></label>}
              <label>Email address<input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="Enter your email" /></label>
              <label>Password
                <span className="qa3-password">
                  <input required type={visible ? 'text' : 'password'} minLength={register ? 8 : undefined} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} placeholder={register ? 'At least 8 characters' : 'Enter your password'} />
                  <button type="button" onClick={() => setVisible(value => !value)} aria-label={visible ? 'Hide passwords' : 'Show passwords'}>{visible ? 'Hide' : 'Show'}</button>
                </span>
              </label>
              {register && <label>Confirm password<input required type={visible ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} placeholder="Repeat your password" /></label>}
              {error && <p className="qa3-error" role="alert">{error}</p>}
              {message && <p role="status">{message}</p>}
              <button type="submit" className="qa3-start" disabled={busy}>
                {busy ? 'PLEASE WAIT' : register ? 'CREATE ACCOUNT' : 'LOG IN'} <span aria-hidden="true">→</span>
              </button>
            </form>
            {register
              ? <p className="qa3-switch">Already registered? <button type="button" className="qa3-textlink" disabled={busy} onClick={() => switchMode(false)}>Log in</button></p>
              : <><div className="qa3-or">OR</div><button className="qa3-guest" type="button" disabled={busy} onClick={onGuest}>CONTINUE AS GUEST</button></>}
            <small className="qa3-local">Sign in to access shared quizzes and multiplayer rooms.</small>
          </div>
          <div className="qa3-deck" aria-hidden="true"><span className="qa3-joystick" /><span className="qa3-check" /><span className="qa3-button" /><span className="qa3-button red" /></div>
        </section>
        <div className="qa3-side" aria-hidden="true">
          <div className="qa3-flag"><Mark text={register ? 'START' : 'WIN'} /><img src="/assets/illustrations/solo.png" alt="" /></div>
          <img className="qa3-machine" src="/assets/illustrations/arcade-machine.png" alt="" />
          <div className="qa3-platform" />
        </div>
      </div>
    </main>
  );
}
