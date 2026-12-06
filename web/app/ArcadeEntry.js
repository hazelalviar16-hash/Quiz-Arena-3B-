'use client';

import {useEffect, useRef, useState} from 'react';
import glyphs from './glyphs';
import {
  ACCOUNTS_STORAGE_KEY,
  AUDIT_STORAGE_KEY,
  POLICY_STORAGE_KEY,
  appendAuditEntry,
  guestSessionUser,
  hasActiveAdmin,
  normalizeAccounts,
  normalizePolicy,
  sessionUserFromAccount,
} from './AccessControl.mjs';
import {isSupabaseConfigured} from './SupabaseClient';
import {
  loadCloudAccessPolicy,
  recordCloudAuditLog,
  signInWithSupabase,
  signUpWithSupabase,
} from './SupabaseSync';
import './arcade-entry.css';

const entryModes = {
  login: {title: 'Welcome back', submit: 'Log in'},
  register: {title: 'Create an account', submit: 'Create account'},
  adminSetup: {title: 'Set up first administrator', submit: 'Create administrator'},
  local: {title: 'Use a local player name', submit: 'Continue'},
};

function getAccounts() {
  try {
    return normalizeAccounts(JSON.parse(localStorage.getItem(ACCOUNTS_STORAGE_KEY) || '[]'));
  } catch {
    return [];
  }
}

function getPolicy() {
  try {
    return normalizePolicy(JSON.parse(localStorage.getItem(POLICY_STORAGE_KEY) || 'null'));
  } catch {
    return normalizePolicy(null);
  }
}

function recordAudit(event) {
  try {
    const current = JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) || '[]');
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(appendAuditEntry(current, event)));
  } catch {}
}

export async function digestPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bytes = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations: 210000,
  }, key, 256);
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

function Mark({text}) {
  let x = 0;
  const pixels = [];
  for (const character of text) {
    const rows = glyphs[character]?.split('/');
    if (!rows) {
      x += 4;
      continue;
    }
    rows.forEach((row, y) => Array.from(row).forEach((pixel, offset) => {
      if (pixel === '1') pixels.push(<rect key={`${x + offset}:${y}`} x={x + offset} y={y} width="1" height="1"/>);
    }));
    x += rows[0].length + 1;
  }
  return <svg viewBox={`0 0 ${x} 7`} fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">{pixels}</svg>;
}

export default function ArcadeEntry({onEnter}) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [adminExists, setAdminExists] = useState(true);
  const [policy, setPolicy] = useState(() => normalizePolicy(null));
  const title = useRef(null);
  const previousMode = useRef(mode);
  const register = mode === 'register';
  const adminSetup = mode === 'adminSetup';
  const creatingAccount = register || adminSetup;
  const localPlayer = mode === 'local';
  const showAccountModes = (mode === 'login' || register) && policy.allowSelfRegistration;

  useEffect(() => {
    const accounts = getAccounts();
    setAdminExists(hasActiveAdmin(accounts));
    setPolicy(getPolicy());
    if (isSupabaseConfigured) {
      loadCloudAccessPolicy().then(cloudPolicy => {
        if (cloudPolicy) {
          setPolicy(cloudPolicy);
          try { localStorage.setItem(POLICY_STORAGE_KEY, JSON.stringify(cloudPolicy)); } catch {}
        }
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (mode !== previousMode.current) {
      const switchingAccountModes = (mode === 'login' || mode === 'register') &&
        (previousMode.current === 'login' || previousMode.current === 'register');
      title.current?.focus({preventScroll: switchingAccountModes});
      previousMode.current = mode;
    }
  }, [mode]);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setInfo('');
    setPassword('');
    setConfirmation('');
    setVisible(false);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setInfo('');
    const currentPolicy = getPolicy();
    setPolicy(currentPolicy);
    const playerName = name.trim();

    if (localPlayer) {
      if (!currentPolicy.allowGuestEntry) {
        setError('Guest and local-only entry are disabled by an administrator.');
        return;
      }
      if (playerName) onEnter(guestSessionUser(playerName));
      return;
    }

    const address = email.trim().toLowerCase();
    if (creatingAccount && (!playerName || password.length < 8 || password !== confirmation)) {
      setError('Enter a display name and matching passwords of at least 8 characters.');
      return;
    }

    setBusy(true);
    try {
      const accounts = getAccounts();
      const adminPresent = hasActiveAdmin(accounts);
      setAdminExists(adminPresent);
      const existing = accounts.find(account => account.email === address);

      if (adminSetup) {
        if (adminPresent) {
          setError('An administrator account already exists. Log in or ask an administrator for access.');
          setMode('login');
          return;
        }
        if (existing) {
          setError('An account with this email already exists on this browser. Log in instead.');
          return;
        }
        const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
        const hash = await digestPassword(password, salt);
        const now = new Date().toISOString();
        const created = {
          id: globalThis.crypto?.randomUUID?.() || `admin-${Date.now()}`,
          name: playerName,
          email: address,
          salt,
          hash,
          role: 'admin',
          status: 'active',
          permissions: {},
          createdAt: now,
          lastLoginAt: now,
        };
        localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify([...accounts, created]));
        recordAudit({actor: address, action: 'admin_bootstrap', target: address, detail: 'Initial administrator account created'});
        onEnter(sessionUserFromAccount(created));
      } else if (register) {
        if (!currentPolicy.allowSelfRegistration) {
          recordAudit({actor: address || 'Visitor', action: 'register_blocked', target: address, detail: 'Self-registration disabled by policy'});
          setError('Account registration is currently disabled by an administrator.');
          return;
        }
        if (isSupabaseConfigured) {
          const result = await signUpWithSupabase(playerName, address, password);
          if (result.needsEmailConfirmation) {
            setInfo('Account created in Supabase! Check your email inbox to confirm your address, then log in.');
            setMode('login');
            setPassword('');
            setConfirmation('');
            return;
          }
          if (result.user) {
            await recordCloudAuditLog({actorId: result.user.id, actorLabel: address, action: 'account_registered', target: address, detail: `Role: ${result.user.role}`});
            onEnter(result.user);
            return;
          }
        }
        if (existing) {
          setError('An account already exists on this browser. Log in instead.');
          return;
        }
        const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
        const hash = await digestPassword(password, salt);
        const now = new Date().toISOString();
        const created = {
          id: globalThis.crypto?.randomUUID?.() || `acct-${Date.now()}`,
          name: playerName,
          email: address,
          salt,
          hash,
          role: currentPolicy.defaultNewRole,
          status: 'active',
          permissions: {},
          createdAt: now,
          lastLoginAt: now,
        };
        localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify([...accounts, created]));
        recordAudit({actor: address, action: 'account_registered', target: address, detail: `Role: ${created.role}`});
        onEnter(sessionUserFromAccount(created));
      } else {
        if (isSupabaseConfigured) {
          try {
            const cloudUser = await signInWithSupabase(address, password);
            await recordCloudAuditLog({actorId: cloudUser.id, actorLabel: address, action: 'login_success', target: address, detail: `Signed in as ${cloudUser.role}`});
            onEnter(cloudUser);
            return;
          } catch (cloudErr) {
            if (!existing) {
              recordAudit({actor: address || 'Unknown', action: 'login_failed', target: address, detail: cloudErr.message || 'Supabase login failed'});
              setError(cloudErr.message || 'Email or password is incorrect.');
              return;
            }
          }
        }
        if (!existing || await digestPassword(password, existing.salt) !== existing.hash) {
          recordAudit({actor: address || 'Unknown', action: 'login_failed', target: address, detail: 'Invalid credentials'});
          setError('Email or password does not match a local account.');
          return;
        }
        if (existing.status === 'suspended') {
          recordAudit({actor: address, action: 'login_blocked', target: address, detail: 'Suspended account attempted sign in'});
          setError('This account has been suspended by an administrator.');
          return;
        }
        const now = new Date().toISOString();
        const updated = {...existing, lastLoginAt: now};
        localStorage.setItem(
          ACCOUNTS_STORAGE_KEY,
          JSON.stringify(accounts.map(account => account.id === existing.id ? updated : account)),
        );
        recordAudit({actor: address, action: 'login_success', target: address, detail: `Signed in as ${updated.role}`});
        onEnter(sessionUserFromAccount(updated));
      }
    } catch (err) {
      setError(err?.message || 'Account access is unavailable.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="qa3-entry">
    <section className="qa3-cab" data-account-modes={showAccountModes || undefined} aria-labelledby="qa3-heading">
      <div className="qa3-form-panel">
        <header className="qa3-header">
          <h1 className="qa3-brand" id="qa3-heading" aria-label="Quiz Arena">
            <img src="/assets/brand/app-icon.png" alt="" width="44" height="44"/>
            <Mark text="QUIZ ARENA"/>
          </h1>
          <h2 className="qa3-form-title" data-mode={mode} ref={title} tabIndex={-1}>{entryModes[mode].title}</h2>
        </header>
        {showAccountModes && <div className="qa3-account-modes" role="group" aria-label="Account options">
          <button type="button" aria-pressed={mode === 'login'} disabled={busy}
            onClick={() => { if (register) switchMode('login'); }}>Log in</button>
          <button type="button" aria-pressed={register} disabled={busy}
            onClick={() => { if (!register) switchMode('register'); }}>Sign up</button>
        </div>}
        {adminSetup && <p className="qa3-policy-note">No administrator exists on this browser yet. Create the first Administrator account to manage users and access policies.</p>}
        <form onSubmit={submit} className="qa3-form" aria-busy={busy}>
          {(creatingAccount || localPlayer) && <label>
            {adminSetup ? 'Administrator name' : 'Player name'}
            <input name="playerName" required maxLength={30} autoComplete="nickname" disabled={busy}
              value={name} onChange={event => setName(event.target.value)}/>
          </label>}
          {!localPlayer && <>
            <label>
              Email address
              <input name="email" required type="email" autoComplete="email" placeholder="Enter your email" disabled={busy}
                value={email} onChange={event => setEmail(event.target.value)}/>
            </label>
            <div className="qa3-password-field">
              <label htmlFor="qa3-password">Password</label>
              <div className="qa3-password">
                <input id="qa3-password" name="password" required type={visible ? 'text' : 'password'}
                  minLength={creatingAccount ? 8 : undefined} autoComplete={creatingAccount ? 'new-password' : 'current-password'}
                  placeholder={creatingAccount ? 'At least 8 characters' : 'Enter your password'} disabled={busy}
                  value={password} onChange={event => setPassword(event.target.value)}/>
                <button type="button" disabled={busy} onClick={() => setVisible(value => !value)}
                  aria-label={visible ? 'Hide password' : 'Show password'}
                  aria-controls={creatingAccount ? 'qa3-password qa3-confirm-password' : 'qa3-password'}>
                  {visible ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            {creatingAccount && <label>
              Confirm password
              <input id="qa3-confirm-password" name="confirmPassword" required type={visible ? 'text' : 'password'}
                autoComplete="new-password" disabled={busy} value={confirmation}
                onChange={event => setConfirmation(event.target.value)}/>
            </label>}
          </>}
          {info && <p className="qa3-policy-note" role="status">{info}</p>}
          {error && <p className="qa3-error" role="alert">{error}</p>}
          <button type="submit" className="qa3-start" disabled={busy}>
            {busy ? 'Please wait…' : entryModes[mode].submit}
            {!busy && mode === 'login' && <span aria-hidden="true"> →</span>}
          </button>
        </form>
        {!creatingAccount && policy.allowGuestEntry && <div className="qa3-guest-entry">
          <button className="qa3-guest" type="button" disabled={busy} aria-describedby="qa3-guest-hint"
            onClick={() => {
              recordAudit({actor: 'Guest', action: 'guest_entry', target: 'Guest', detail: 'Continued as guest'});
              onEnter(guestSessionUser('Guest'));
            }}>Continue as guest</button>
          <p id="qa3-guest-hint">Start playing without an account.</p>
        </div>}
        {!creatingAccount && !policy.allowGuestEntry && <p className="qa3-policy-note">Guest access is disabled by an administrator. Sign in with an account.</p>}
        {mode === 'login' ? (policy.allowGuestEntry || !adminExists) &&
          <div className="qa3-entry-links">
            {policy.allowGuestEntry && <button className="qa3-textlink" type="button" disabled={busy} onClick={() => switchMode('local')}>Use a local player name</button>}
            {!adminExists && <button className="qa3-textlink qa3-admin-setup-link" type="button" disabled={busy} onClick={() => switchMode('adminSetup')}>Set up first administrator account</button>}
          </div> : !showAccountModes && <button className="qa3-textlink" type="button" disabled={busy}
            onClick={() => switchMode('login')}>Back to log in</button>}
        {(mode === 'login' || register) && <p className="qa3-account-note">{isSupabaseConfigured ? 'Connected to Supabase Auth & Postgres.' : 'Accounts are saved in this browser.'}</p>}
      </div>
      <div className="qa3-entry-art" aria-hidden="true"/>
    </section>
  </main>;
}
