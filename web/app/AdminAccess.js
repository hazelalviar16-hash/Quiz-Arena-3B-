'use client';

import {useMemo, useState} from 'react';
import {
  ASSIGNABLE_ROLES,
  DEFAULT_ACCESS_POLICY,
  PERMISSIONS,
  QUIZ_STATUS_LABELS,
  ROLES,
  ROLE_LABELS,
  activeAdminCount,
  appendAuditEntry,
  hasPermission,
  normalizePolicy,
  quizStatus,
  resolvePermissions,
  validateAccountMutation,
} from './AccessControl.mjs';
import {digestPassword} from './ArcadeEntry';
import {
  isUuid,
  recordCloudAuditLog,
  reviewCloudQuiz,
  saveCloudAccessPolicy,
  updateCloudProfile,
} from './SupabaseSync';
import './admin-access.css';

const ACTION_LABELS = {
  admin_bootstrap: 'Admin bootstrap',
  account_created: 'Account created',
  account_registered: 'Self-registered',
  register_blocked: 'Registration blocked',
  login_success: 'Signed in',
  login_failed: 'Failed sign-in',
  login_blocked: 'Blocked sign-in',
  guest_entry: 'Guest sign-in',
  role_changed: 'Role changed',
  status_changed: 'Status changed',
  permissions_updated: 'Permissions updated',
  password_reset: 'Password reset',
  account_deleted: 'Account deleted',
  policy_updated: 'Policy updated',
  quiz_submitted: 'Quiz submitted',
  quiz_approved: 'Quiz approved',
  quiz_rejected: 'Quiz rejected',
  quiz_published: 'Quiz published',
  quiz_unpublished: 'Quiz unpublished',
  access_denied: 'Access denied',
  audit_cleared: 'Audit cleared',
};

const ACTION_GROUPS = {
  all: null,
  auth: ['admin_bootstrap', 'login_success', 'login_failed', 'login_blocked', 'guest_entry', 'register_blocked', 'access_denied'],
  accounts: ['account_created', 'account_registered', 'role_changed', 'status_changed', 'permissions_updated', 'password_reset', 'account_deleted'],
  policy: ['policy_updated', 'audit_cleared'],
  quizzes: ['quiz_submitted', 'quiz_approved', 'quiz_rejected', 'quiz_published', 'quiz_unpublished'],
};

function formatTime(iso) {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? new Date(ts).toLocaleString() : 'Unknown';
}

export function QuizApprovalsPanel({
  currentUser,
  policy,
  quizzes = [],
  setQuizzes,
  onLog,
}) {
  const [statusFilter, setStatusFilter] = useState('pending_approval');
  const [notes, setNotes] = useState({});
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const canApprove = hasPermission(currentUser, 'approveQuizzes', policy);
  const canPublish = hasPermission(currentUser, 'publishQuizzes', policy);
  const actor = currentUser?.email || currentUser?.name || 'Reviewer';

  const reviewable = useMemo(
    () => quizzes.filter(q => !q.practiceOnly && (statusFilter === 'all' || quizStatus(q) === statusFilter)),
    [quizzes, statusFilter],
  );

  async function transitionQuiz(quiz, nextStatus, auditAction, detail) {
    setError('');
    setFeedback('');
    const note = String(notes[quiz.id] || '').trim().slice(0, 300);
    if (nextStatus === 'rejected' && !note) {
      setError(`Enter a review note before rejecting "${quiz.title}".`);
      return;
    }
    if (currentUser?.cloud && isUuid(quiz.id) && ['pending_approval', 'approved', 'rejected', 'published'].includes(nextStatus)) {
      const res = await reviewCloudQuiz(quiz.id, nextStatus, note);
      if (!res.ok) {
        setError(res.error || 'Could not update quiz status in Supabase.');
        return;
      }
    }
    const nowIso = new Date().toISOString();
    setQuizzes?.(prev => prev.map(item => {
      if (item.id !== quiz.id) return item;
      const version = nextStatus === 'published' ? (item.version || 0) + 1 : item.version || 1;
      return {
        ...item,
        status: nextStatus,
        version,
        reviewNote: nextStatus === 'rejected' ? note : (note || item.reviewNote || ''),
        reviewedBy: actor,
        reviewedAt: nowIso,
        ...(nextStatus === 'published' ? {publishedAt: nowIso, publishedBy: actor} : {}),
      };
    }));
    onLog?.(auditAction, quiz.title, detail + (note ? ` (${note})` : ''));
    setFeedback(`"${quiz.title}" → ${QUIZ_STATUS_LABELS[nextStatus]}.`);
  }

  return <section className="stack" aria-label="Quiz approval and publishing queue">
    <div className="card qa-perm-head">
      <div>
        <h3>Quiz approval &amp; publishing queue</h3>
        <p className="muted">Review submitted quizzes, approve or reject drafts, and publish approved quizzes for Multiplayer hosting.</p>
      </div>
      <select aria-label="Filter quizzes by approval status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
        <option value="pending_approval">Pending approval ({quizzes.filter(q => !q.practiceOnly && quizStatus(q) === 'pending_approval').length})</option>
        <option value="approved">Approved ({quizzes.filter(q => !q.practiceOnly && quizStatus(q) === 'approved').length})</option>
        <option value="published">Published ({quizzes.filter(q => !q.practiceOnly && quizStatus(q) === 'published').length})</option>
        <option value="draft">Drafts ({quizzes.filter(q => !q.practiceOnly && quizStatus(q) === 'draft').length})</option>
        <option value="rejected">Rejected ({quizzes.filter(q => !q.practiceOnly && quizStatus(q) === 'rejected').length})</option>
        <option value="all">All quizzes ({quizzes.filter(q => !q.practiceOnly).length})</option>
      </select>
    </div>

    {error && <p className="qa-admin-alert error" role="alert">{error}</p>}
    {feedback && <p className="qa-admin-alert ok" role="status">{feedback}</p>}

    {!reviewable.length ? <article className="card">No quizzes in this status.</article> :
      reviewable.map(quiz => {
        const st = quizStatus(quiz);
        return <article className="card stack qa-account-row" key={quiz.id}>
          <div className="qa-account-head">
            <div>
              <div className="qa-account-title">
                <strong>{quiz.title}</strong>
                <span className="qa-pill">{QUIZ_STATUS_LABELS[st]}</span>
                {quiz.quizType && <span className="qa-pill">{quiz.quizType === 'official' ? 'Official' : 'Casual'}</span>}
                {quiz.version && <span className="qa-pill">v{quiz.version}</span>}
              </div>
              <small>
                {quiz.questions.length} question{quiz.questions.length === 1 ? '' : 's'}
                {quiz.createdBy ? ` · Author: ${quiz.createdBy}` : ''}
                {quiz.reviewedBy ? ` · Last reviewed by ${quiz.reviewedBy}` : ''}
              </small>
              {quiz.reviewNote && <p className="muted"><small>Review note: {quiz.reviewNote}</small></p>}
            </div>
          </div>
          <div className="qa-account-controls">
            <input aria-label={`Review note for ${quiz.title}`} maxLength={300}
              placeholder="Optional approval note or required rejection reason…"
              value={notes[quiz.id] || ''}
              onChange={e => setNotes(prev => ({...prev, [quiz.id]: e.target.value}))}/>
            {canApprove && st !== 'approved' && st !== 'published' && (
              <button type="button" className="green"
                onClick={() => transitionQuiz(quiz, 'approved', 'quiz_approved', 'Approved for publishing')}>
                Approve
              </button>
            )}
            {canApprove && canPublish && st !== 'published' && (
              <button type="button" className="yellow"
                onClick={() => transitionQuiz(quiz, 'published', 'quiz_published', 'Approved and published for hosting')}>
                Approve &amp; Publish
              </button>
            )}
            {canPublish && st === 'approved' && (
              <button type="button" className="yellow"
                onClick={() => transitionQuiz(quiz, 'published', 'quiz_published', 'Published for hosting')}>
                Publish
              </button>
            )}
            {canApprove && st !== 'rejected' && quiz.id !== 'starter' && (
              <button type="button" className="red"
                onClick={() => transitionQuiz(quiz, 'rejected', 'quiz_rejected', 'Returned for revisions')}>
                Reject
              </button>
            )}
            {canPublish && st === 'published' && quiz.id !== 'starter' && (
              <button type="button"
                onClick={() => transitionQuiz(quiz, 'draft', 'quiz_unpublished', 'Unpublished back to draft')}>
                Unpublish
              </button>
            )}
          </div>
        </article>;
      })}
  </section>;
}

export default function AdminAccess({
  currentUser,
  accounts,
  setAccounts,
  policy,
  setPolicy,
  auditLog,
  setAuditLog,
  onSyncSession,
  quizzes = [],
  setQuizzes,
}) {
  const [tab, setTab] = useState('accounts');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [auditFilter, setAuditFilter] = useState('all');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // New account creation form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('player');
  const [newStatus, setNewStatus] = useState('active');

  // Inline password reset & permission drawer state
  const [resetId, setResetId] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  const [permId, setPermId] = useState(null);

  const actorLabel = currentUser?.email || currentUser?.name || 'Admin';
  const adminTotal = useMemo(() => activeAdminCount(accounts), [accounts]);
  const hostModCount = useMemo(
    () => accounts.filter(a => a.status === 'active' && (a.role === 'host' || a.role === 'moderator')).length,
    [accounts],
  );
  const suspendedCount = useMemo(() => accounts.filter(a => a.status === 'suspended').length, [accounts]);
  const pendingQuizCount = useMemo(
    () => quizzes.filter(q => !q.practiceOnly && quizStatus(q) === 'pending_approval').length,
    [quizzes],
  );

  const visibleAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter(account => {
      if (q && !`${account.name} ${account.email}`.toLowerCase().includes(q)) return false;
      if (roleFilter !== 'all' && account.role !== roleFilter) return false;
      if (statusFilter !== 'all' && account.status !== statusFilter) return false;
      return true;
    });
  }, [accounts, search, roleFilter, statusFilter]);

  const visibleAudit = useMemo(() => {
    const allowed = ACTION_GROUPS[auditFilter];
    if (!allowed) return auditLog;
    return auditLog.filter(entry => allowed.includes(entry.action));
  }, [auditLog, auditFilter]);

  function logEvent(action, target, detail) {
    setAuditLog(prev => appendAuditEntry(prev, {actor: actorLabel, action, target, detail}));
    if (currentUser?.cloud) {
      recordCloudAuditLog({actorId: currentUser.id, actorLabel, action, target, detail}).catch(() => {});
    }
  }

  function clearMessages() {
    setFeedback('');
    setError('');
  }

  async function createAccount(event) {
    event.preventDefault();
    if (busy) return;
    clearMessages();

    const displayName = newName.trim().slice(0, 40);
    const email = newEmail.trim().toLowerCase();
    if (!displayName || !email) {
      setError('Enter both a display name and email address.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (accounts.some(a => a.email === email)) {
      setError('An account with that email address already exists.');
      return;
    }

    setBusy(true);
    try {
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
      const hash = await digestPassword(newPassword, salt);
      const created = {
        id: globalThis.crypto?.randomUUID?.() || `acct-${Date.now()}`,
        name: displayName,
        email,
        salt,
        hash,
        role: ASSIGNABLE_ROLES.includes(newRole) ? newRole : 'player',
        status: newStatus === 'suspended' ? 'suspended' : 'active',
        permissions: {},
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
      };
      setAccounts(prev => [...prev, created]);
      logEvent('account_created', email, `Role: ${created.role} · Status: ${created.status}`);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('player');
      setNewStatus('active');
      setFeedback(`Created ${ROLE_LABELS[created.role]} account for ${created.email}.`);
    } catch {
      setError('Could not hash password in this browser.');
    } finally {
      setBusy(false);
    }
  }

  async function updateAccount(account, changes, auditAction, auditDetail) {
    clearMessages();
    const check = validateAccountMutation(accounts, account.id, changes, currentUser?.id);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (currentUser?.cloud && isUuid(account.id)) {
      const res = await updateCloudProfile(account.id, changes);
      if (!res.ok) {
        setError(res.error || 'Could not update profile in Supabase.');
        return;
      }
    }
    const updated = {...account, ...changes};
    setAccounts(prev => prev.map(item => item.id === account.id ? updated : item));
    if (currentUser?.id === account.id) onSyncSession?.(updated);
    logEvent(auditAction, account.email, auditDetail);
    setFeedback(`Updated ${account.name} (${auditDetail}).`);
  }

  function deleteAccount(account) {
    clearMessages();
    const check = validateAccountMutation(accounts, account.id, {action: 'delete'}, currentUser?.id);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (!confirm(`Delete account "${account.name}" (${account.email})? This cannot be undone.`)) return;
    setAccounts(prev => prev.filter(item => item.id !== account.id));
    if (resetId === account.id) setResetId(null);
    if (permId === account.id) setPermId(null);
    logEvent('account_deleted', account.email, `Deleted ${account.role} account`);
    setFeedback(`Deleted account ${account.email}.`);
  }

  async function saveResetPassword(event, account) {
    event.preventDefault();
    if (busy) return;
    clearMessages();
    if (resetPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
      const hash = await digestPassword(resetPassword, salt);
      setAccounts(prev => prev.map(item => item.id === account.id ? {...item, salt, hash} : item));
      logEvent('password_reset', account.email, 'Administrator reset password');
      setResetId(null);
      setResetPassword('');
      setFeedback(`Password updated for ${account.email}.`);
    } catch {
      setError('Could not update password.');
    } finally {
      setBusy(false);
    }
  }

  async function setOverride(account, key, modeValue) {
    clearMessages();
    const nextPermissions = {...(account.permissions || {})};
    if (modeValue === 'default') delete nextPermissions[key];
    else nextPermissions[key] = modeValue === 'allow';
    if (currentUser?.cloud && isUuid(account.id)) {
      const res = await updateCloudProfile(account.id, {permissions: nextPermissions});
      if (!res.ok) {
        setError(res.error || 'Could not save permission override in Supabase.');
        return;
      }
    }
    const updated = {...account, permissions: nextPermissions};
    setAccounts(prev => prev.map(item => item.id === account.id ? updated : item));
    if (currentUser?.id === account.id) onSyncSession?.(updated);
    logEvent('permissions_updated', account.email, `${key} → ${modeValue}`);
    setFeedback(`Updated permission override for ${account.name}.`);
  }

  function updatePolicy(patch, detail) {
    clearMessages();
    const next = normalizePolicy({...policy, ...patch});
    setPolicy(next);
    if (currentUser?.cloud) {
      saveCloudAccessPolicy(next, currentUser.id).catch(() => {});
    }
    logEvent('policy_updated', 'System policy', detail);
    setFeedback(`Policy saved: ${detail}.`);
  }

  function toggleRolePermission(role, key, checked) {
    if (role === 'admin' || key === 'manageAccounts' || key === 'viewAuditLog') return;
    const nextRolePerms = {
      ...policy.rolePermissions,
      [role]: {...policy.rolePermissions[role], [key]: checked},
    };
    updatePolicy({rolePermissions: nextRolePerms}, `${ROLE_LABELS[role]} ${key} = ${checked ? 'allowed' : 'denied'}`);
  }

  function exportAudit() {
    const blob = new Blob([JSON.stringify(auditLog, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'quiz-arena-access-audit.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="qa-admin stack" aria-label="Administrator accounts and access management">
    <header className="qa-admin-banner">
      <div>
        <small>ADMINISTRATION · ACCESS CONTROL</small>
        <h2>Administrator Accounts &amp; Access Management</h2>
        <p>Manage user accounts, role assignments, granular permissions, login policies, and the security audit trail.</p>
      </div>
      <span className="qa-admin-badge">Signed in as {ROLE_LABELS[currentUser?.role] || 'Admin'}</span>
    </header>

    <div className="qa-admin-stats">
      <article className="card qa-admin-stat"><small>Total accounts</small><strong>{accounts.length}</strong></article>
      <article className="card qa-admin-stat"><small>Active admins</small><strong>{adminTotal}</strong></article>
      <article className="card qa-admin-stat"><small>Active hosts &amp; mods</small><strong>{hostModCount}</strong></article>
      <article className="card qa-admin-stat"><small>Suspended</small><strong>{suspendedCount}</strong></article>
    </div>

    <div className="qa-admin-tabs" role="tablist" aria-label="Administration sections">
      {[
        ['accounts', `Accounts & Roles (${accounts.length})`],
        ['approvals', `Quiz Approvals (${pendingQuizCount})`],
        ['policies', 'Access Policies & Role Matrix'],
        ['audit', `Audit Log (${auditLog.length})`],
      ].map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id}
          className={tab === id ? 'yellow' : ''} onClick={() => {setTab(id); clearMessages();}}>
          {label}
        </button>
      ))}
    </div>

    {error && <p className="qa-admin-alert error" role="alert">{error}</p>}
    {feedback && <p className="qa-admin-alert ok" role="status">{feedback}</p>}

    {tab === 'accounts' && <div className="qa-admin-grid">
      <form className="card stack qa-admin-create" onSubmit={createAccount}>
        <h3>Provision new account</h3>
        <p className="muted">Create a local account with an assigned role and immediate access status.</p>
        <label>
          Display name
          <input required maxLength={40} placeholder="e.g. Prof. Reyes" value={newName}
            disabled={busy} onChange={e => setNewName(e.target.value)}/>
        </label>
        <label>
          Email address
          <input required type="email" placeholder="user@school.edu" value={newEmail}
            disabled={busy} onChange={e => setNewEmail(e.target.value)}/>
        </label>
        <label>
          Initial password (8+ characters)
          <input required type="password" minLength={8} placeholder="At least 8 characters" value={newPassword}
            disabled={busy} onChange={e => setNewPassword(e.target.value)}/>
        </label>
        <div className="qa-admin-inline">
          <label>
            Role
            <select value={newRole} disabled={busy} onChange={e => setNewRole(e.target.value)}>
              {ASSIGNABLE_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
            </select>
          </label>
          <label>
            Status
            <select value={newStatus} disabled={busy} onChange={e => setNewStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </label>
        </div>
        <button type="submit" className="yellow" disabled={busy}>
          {busy ? 'Creating…' : '+ Create account'}
        </button>
      </form>

      <div className="stack qa-admin-directory">
        <div className="card qa-admin-filters">
          <input aria-label="Search accounts" placeholder="Search by name or email…"
            value={search} onChange={e => setSearch(e.target.value)}/>
          <select aria-label="Filter by role" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
            <option value="all">All roles</option>
            {ASSIGNABLE_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
          </select>
          <select aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {!visibleAccounts.length ? <article className="card">No accounts match the current filters.</article> :
          visibleAccounts.map(account => {
            const isSelf = currentUser?.id === account.id;
            const effective = resolvePermissions(account, policy);
            const overrideCount = Object.keys(account.permissions || {}).length;
            return <article className="card stack qa-account-row" key={account.id}>
              <div className="qa-account-head">
                <div>
                  <div className="qa-account-title">
                    <strong>{account.name}</strong>
                    {isSelf && <span className="qa-pill qa-pill-self">You</span>}
                    <span className={`qa-pill qa-pill-role-${account.role}`}>{ROLE_LABELS[account.role]}</span>
                    <span className={`qa-pill ${account.status === 'suspended' ? 'qa-pill-suspended' : 'qa-pill-active'}`}>
                      {account.status === 'suspended' ? 'Suspended' : 'Active'}
                    </span>
                    {overrideCount > 0 && <span className="qa-pill">{overrideCount} custom override{overrideCount === 1 ? '' : 's'}</span>}
                  </div>
                  <small>{account.email} · Created: {formatTime(account.createdAt)} · Last sign-in: {formatTime(account.lastLoginAt)}</small>
                </div>
              </div>

              <div className="qa-account-controls">
                <label className="qa-role-select">
                  <span>Role</span>
                  <select aria-label={`Role for ${account.name}`} value={account.role}
                    onChange={e => updateAccount(account, {role: e.target.value}, 'role_changed', `Role → ${ROLE_LABELS[e.target.value]}`)}>
                    {ASSIGNABLE_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                  </select>
                </label>

                <button type="button"
                  className={account.status === 'suspended' ? 'green' : ''}
                  onClick={() => {
                    const nextStatus = account.status === 'suspended' ? 'active' : 'suspended';
                    updateAccount(account, {status: nextStatus}, 'status_changed', `Status → ${nextStatus}`);
                  }}>
                  {account.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                </button>

                {account.role !== 'admin' && <button type="button" aria-expanded={permId === account.id}
                  onClick={() => setPermId(permId === account.id ? null : account.id)}>
                  Permissions
                </button>}

                <button type="button" aria-expanded={resetId === account.id}
                  onClick={() => {setResetId(resetId === account.id ? null : account.id); setResetPassword('');}}>
                  Reset password
                </button>

                <button type="button" className="red" disabled={isSelf} onClick={() => deleteAccount(account)}>
                  Delete
                </button>
              </div>

              {permId === account.id && account.role !== 'admin' && <div className="qa-perm-drawer">
                <div className="qa-perm-head">
                  <strong>Effective permissions for {account.name}</strong>
                  {overrideCount > 0 && <button type="button" onClick={async () => {
                    if (currentUser?.cloud && isUuid(account.id)) {
                      const res = await updateCloudProfile(account.id, {permissions: {}});
                      if (!res.ok) { setError(res.error || 'Could not reset overrides in Supabase.'); return; }
                    }
                    const updated = {...account, permissions: {}};
                    setAccounts(prev => prev.map(item => item.id === account.id ? updated : item));
                    if (currentUser?.id === account.id) onSyncSession?.(updated);
                    logEvent('permissions_updated', account.email, 'Reset overrides to role defaults');
                    setFeedback(`Reset permission overrides for ${account.name}.`);
                  }}>Reset to role defaults</button>}
                </div>
                <div className="qa-perm-list">
                  {PERMISSIONS.filter(p => p.key !== 'manageAccounts' && p.key !== 'viewAuditLog').map(perm => {
                    const override = account.permissions?.[perm.key];
                    const modeValue = override === true ? 'allow' : override === false ? 'deny' : 'default';
                    return <label key={perm.key} className="qa-perm-item">
                      <span>
                        <b>{perm.label}</b>
                        <small>Effective: {effective[perm.key] ? 'Allowed' : 'Denied'}</small>
                      </span>
                      <select aria-label={`${perm.label} for ${account.name}`} value={modeValue}
                        onChange={e => setOverride(account, perm.key, e.target.value)}>
                        <option value="default">Role default</option>
                        <option value="allow">Allow override</option>
                        <option value="deny">Deny override</option>
                      </select>
                    </label>;
                  })}
                </div>
              </div>}

              {resetId === account.id && <form className="qa-reset-form" onSubmit={e => saveResetPassword(e, account)}>
                <label>
                  New password for {account.name}
                  <input type="password" required minLength={8} placeholder="At least 8 characters"
                    value={resetPassword} onChange={e => setResetPassword(e.target.value)}/>
                </label>
                <div className="controls">
                  <button type="submit" className="yellow" disabled={busy}>Save password</button>
                  <button type="button" onClick={() => setResetId(null)}>Cancel</button>
                </div>
              </form>}
            </article>;
          })}
      </div>
    </div>}

    {tab === 'approvals' && <QuizApprovalsPanel
      currentUser={currentUser}
      policy={policy}
      quizzes={quizzes}
      setQuizzes={setQuizzes}
      onLog={logEvent}
    />}

    {tab === 'policies' && <div className="stack">
      <article className="card stack">
        <div className="qa-perm-head">
          <div>
            <h3>Registration &amp; entry policies</h3>
            <p className="muted">Control how new users enter Quiz Arena and whether role permissions are strictly enforced.</p>
          </div>
          <button type="button" onClick={() => {
            if (!confirm('Reset all access policies and role permissions to default?')) return;
            const next = structuredClone(DEFAULT_ACCESS_POLICY);
            setPolicy(next);
            if (currentUser?.cloud) saveCloudAccessPolicy(next, currentUser.id).catch(() => {});
            logEvent('policy_updated', 'System policy', 'Reset to default policies');
            setFeedback('Access policies reset to defaults.');
          }}>Reset to defaults</button>
        </div>
        <div className="qa-policy-switches">
          <label className="qa-policy-toggle">
            <input type="checkbox" checked={policy.allowSelfRegistration}
              onChange={e => updatePolicy({allowSelfRegistration: e.target.checked}, `Self-registration ${e.target.checked ? 'enabled' : 'disabled'}`)}/>
            <span>
              <strong>Allow self-registration</strong>
              <small>Let visitors create their own local account from the sign-in screen.</small>
            </span>
          </label>
          <label className="qa-policy-toggle">
            <input type="checkbox" checked={policy.allowGuestEntry}
              onChange={e => updatePolicy({allowGuestEntry: e.target.checked}, `Guest entry ${e.target.checked ? 'enabled' : 'disabled'}`)}/>
            <span>
              <strong>Allow guest &amp; local-name entry</strong>
              <small>Permit temporary play without registering or signing in.</small>
            </span>
          </label>
          <label className="qa-policy-toggle">
            <input type="checkbox" checked={policy.enforceRolePermissions}
              onChange={e => updatePolicy({enforceRolePermissions: e.target.checked}, `Role permission enforcement ${e.target.checked ? 'enabled' : 'disabled'}`)}/>
            <span>
              <strong>Enforce role permissions</strong>
              <small>Restrict hosting, Official quizzes, and quiz creation based on role and per-user overrides.</small>
            </span>
          </label>
          <label className="qa-policy-select">
            <strong>Default role for new self-registered accounts</strong>
            <select value={policy.defaultNewRole}
              onChange={e => updatePolicy({defaultNewRole: e.target.value}, `Default registration role → ${ROLE_LABELS[e.target.value]}`)}>
              <option value="player">Player (Play, create &amp; host quizzes)</option>
              <option value="host">Host (Play, create, host &amp; publish quizzes)</option>
            </select>
          </label>
        </div>
      </article>

      <article className="card stack">
        <h3>Role permissions matrix</h3>
        <p className="muted">Configure default capabilities for each role. Administrators manage accounts, policies, and approvals, and do not host games.</p>
        <div className="qa-matrix-scroll">
          <table className="qa-matrix">
            <thead>
              <tr>
                <th>Permission</th>
                {ROLES.map(role => <th key={role}>{ROLE_LABELS[role]}</th>)}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map(perm => (
                <tr key={perm.key}>
                  <td>
                    <strong>{perm.label}</strong>
                    <small>{perm.desc}</small>
                  </td>
                  {ROLES.map(role => {
                    const locked = role === 'admin' || perm.key === 'manageAccounts' || perm.key === 'viewAuditLog';
                    const checked = Boolean(policy.rolePermissions[role]?.[perm.key]);
                    return <td key={role}>
                      <input type="checkbox" aria-label={`${ROLE_LABELS[role]}: ${perm.label}`}
                        checked={checked} disabled={locked}
                        onChange={e => toggleRolePermission(role, perm.key, e.target.checked)}/>
                    </td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </div>}

    {tab === 'audit' && <article className="card stack">
      <div className="qa-perm-head">
        <div>
          <h3>Access &amp; security audit log</h3>
          <p className="muted">Most recent 200 authentication, role, and policy events on this browser.</p>
        </div>
        <div className="controls">
          <select aria-label="Filter audit log" value={auditFilter} onChange={e => setAuditFilter(e.target.value)}>
            <option value="all">All events</option>
            <option value="auth">Sign-ins &amp; blocks</option>
            <option value="accounts">Account &amp; role changes</option>
            <option value="quizzes">Quiz approvals &amp; publishing</option>
            <option value="policy">Policy updates</option>
          </select>
          <button type="button" onClick={exportAudit} disabled={!auditLog.length}>Export JSON</button>
          <button type="button" className="red" disabled={!auditLog.length} onClick={() => {
            if (!confirm('Clear prior audit log entries?')) return;
            setAuditLog(appendAuditEntry([], {actor: actorLabel, action: 'audit_cleared', target: 'Audit log', detail: 'Previous entries cleared by administrator'}));
            setFeedback('Audit log cleared.');
          }}>Clear log</button>
        </div>
      </div>

      {!visibleAudit.length ? <p className="muted">No audit events recorded for this filter.</p> :
        <div className="qa-matrix-scroll">
          <table className="qa-audit-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {visibleAudit.map(entry => (
                <tr key={entry.id}>
                  <td>{formatTime(entry.at)}</td>
                  <td>{entry.actor}</td>
                  <td><span className="qa-pill">{ACTION_LABELS[entry.action] || entry.action}</span></td>
                  <td>{entry.target || '—'}</td>
                  <td>{entry.detail || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
    </article>}
  </section>;
}
