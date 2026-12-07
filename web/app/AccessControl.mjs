// Pure role-based access control, account management, policy, and audit helpers.

export const ROLES = ['admin', 'host', 'moderator', 'player', 'guest'];
export const ASSIGNABLE_ROLES = ['admin', 'host', 'moderator', 'player'];

export const ROLE_LABELS = {
  admin: 'Administrator',
  host: 'Host',
  moderator: 'Moderator',
  player: 'Player',
  guest: 'Guest',
};

export const PERMISSIONS = [
  {key: 'createQuizzes', label: 'Create & edit quizzes', desc: 'Build quizzes in Library, Solo Mode, and Host creation.'},
  {key: 'hostGames', label: 'Host casual rooms', desc: 'Open multiplayer Casual rooms and manage lobbies.'},
  {key: 'hostOfficial', label: 'Host official quizzes', desc: 'Open graded Official rooms, override grades, and release results.'},
  {key: 'moderateSessions', label: 'Moderate sessions', desc: 'Use session moderator preview and delegated room controls.'},
  {key: 'approveQuizzes', label: 'Approve & review quizzes', desc: 'Approve or reject submitted quizzes before publishing.'},
  {key: 'publishQuizzes', label: 'Publish quizzes', desc: 'Publish approved quizzes so they can be hosted in Multiplayer.'},
  {key: 'copyForPractice', label: 'Save separate practice copies', desc: 'Save shared practice handouts and copy quizzes for solo study.'},
  {key: 'manageAccounts', label: 'Manage accounts & access', desc: 'Create/suspend accounts, change roles, and edit access policies.'},
  {key: 'viewAuditLog', label: 'View access audit log', desc: 'Inspect authentication and access-management events.'},
];

export const QUIZ_STATUSES = ['draft', 'pending_approval', 'approved', 'published', 'rejected'];

export const QUIZ_STATUS_LABELS = {
  draft: 'Draft',
  pending_approval: 'Pending Approval',
  approved: 'Approved',
  published: 'Published',
  rejected: 'Rejected',
};

export const DEFAULT_ROLE_PERMISSIONS = {
  admin: {
    createQuizzes: false,
    hostGames: false,
    hostOfficial: false,
    moderateSessions: true,
    approveQuizzes: true,
    publishQuizzes: true,
    copyForPractice: false,
    manageAccounts: true,
    viewAuditLog: true,
  },
  host: {
    createQuizzes: true,
    hostGames: true,
    hostOfficial: true,
    moderateSessions: true,
    approveQuizzes: true,
    publishQuizzes: true,
    copyForPractice: true,
    manageAccounts: false,
    viewAuditLog: false,
  },
  moderator: {
    createQuizzes: true,
    hostGames: true,
    hostOfficial: true,
    moderateSessions: true,
    approveQuizzes: true,
    publishQuizzes: false,
    copyForPractice: true,
    manageAccounts: false,
    viewAuditLog: false,
  },
  player: {
    createQuizzes: true,
    hostGames: true,
    hostOfficial: true,
    moderateSessions: false,
    approveQuizzes: false,
    publishQuizzes: false,
    copyForPractice: true,
    manageAccounts: false,
    viewAuditLog: false,
  },
  guest: {
    createQuizzes: true,
    hostGames: true,
    hostOfficial: true,
    moderateSessions: false,
    approveQuizzes: false,
    publishQuizzes: false,
    copyForPractice: true,
    manageAccounts: false,
    viewAuditLog: false,
  },
};

export const POLICY_VERSION = 2;

export const DEFAULT_ACCESS_POLICY = {
  policyVersion: POLICY_VERSION,
  allowSelfRegistration: true,
  allowGuestEntry: true,
  defaultNewRole: 'player',
  enforceRolePermissions: true,
  rolePermissions: structuredClone(DEFAULT_ROLE_PERMISSIONS),
};

export const ACCOUNTS_STORAGE_KEY = 'qa-retro3-demo-accounts';
export const POLICY_STORAGE_KEY = 'qa-retro3-access-policy';
export const AUDIT_STORAGE_KEY = 'qa-retro3-access-audit';

const VALID_PERM_KEYS = new Set(PERMISSIONS.map(p => p.key));

/**
 * Normalize a stored policy object with safe defaults.
 * Admin always retains full permissions regardless of stored overrides.
 */
export function normalizePolicy(raw) {
  const base = structuredClone(DEFAULT_ACCESS_POLICY);
  if (!raw || typeof raw !== 'object') return base;
  base.allowSelfRegistration = raw.allowSelfRegistration !== false;
  base.allowGuestEntry = raw.allowGuestEntry !== false;
  base.defaultNewRole = ['player', 'host'].includes(raw.defaultNewRole) ? raw.defaultNewRole : 'player';
  base.enforceRolePermissions = raw.enforceRolePermissions !== false;

  if (raw.policyVersion === POLICY_VERSION && raw.rolePermissions && typeof raw.rolePermissions === 'object') {
    for (const role of ROLES) {
      if (role === 'admin') continue;
      const incoming = raw.rolePermissions[role];
      if (!incoming || typeof incoming !== 'object') continue;
      for (const {key} of PERMISSIONS) {
        if (key === 'manageAccounts' || key === 'viewAuditLog') continue;
        if (typeof incoming[key] === 'boolean') {
          base.rolePermissions[role][key] = incoming[key];
        }
      }
    }
  }
  base.rolePermissions.admin = {...DEFAULT_ROLE_PERMISSIONS.admin};
  return base;
}

/**
 * Normalize a stored account record, preserving legacy accounts safely.
 */
export function normalizeAccount(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const email = String(raw.email || '').trim().toLowerCase();
  const name = String(raw.name || '').trim().slice(0, 40);
  if (!email || !name) return null;
  const role = ASSIGNABLE_ROLES.includes(raw.role) ? raw.role : 'host';
  const status = raw.status === 'suspended' ? 'suspended' : 'active';
  const permissions = {};
  if (raw.permissions && typeof raw.permissions === 'object') {
    for (const [k, v] of Object.entries(raw.permissions)) {
      if (VALID_PERM_KEYS.has(k) && typeof v === 'boolean') permissions[k] = v;
    }
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `acct-${index}-${email}`,
    name,
    email,
    salt: Array.isArray(raw.salt) ? raw.salt : [],
    hash: typeof raw.hash === 'string' ? raw.hash : '',
    role,
    status,
    permissions,
    createdAt: raw.createdAt || null,
    lastLoginAt: raw.lastLoginAt || null,
  };
}

/**
 * Normalize an array of stored account records.
 */
export function normalizeAccounts(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const acct = normalizeAccount(list[i], i);
    if (!acct || seen.has(acct.email)) continue;
    seen.add(acct.email);
    out.push(acct);
  }
  return out;
}

/**
 * Count active administrator accounts.
 */
export function activeAdminCount(accounts) {
  return accounts.filter(a => a.role === 'admin' && a.status === 'active').length;
}

/**
 * Check whether any active administrator exists yet.
 */
export function hasActiveAdmin(accounts) {
  return activeAdminCount(accounts) > 0;
}

/**
 * Build the active session user object from an account or guest entry.
 */
export function sessionUserFromAccount(account) {
  return {
    id: account.id,
    name: account.name,
    email: account.email || null,
    role: ASSIGNABLE_ROLES.includes(account.role) ? account.role : 'player',
    status: account.status === 'suspended' ? 'suspended' : 'active',
    permissions: account.permissions && typeof account.permissions === 'object' ? {...account.permissions} : {},
  };
}

export function guestSessionUser(name = 'Guest') {
  return {
    id: 'guest',
    name: String(name || 'Guest').trim().slice(0, 30) || 'Guest',
    email: null,
    role: 'guest',
    status: 'active',
    permissions: {},
  };
}

/**
 * Resolve effective permissions for a user under the current access policy.
 */
export function resolvePermissions(user, policyInput) {
  const policy = normalizePolicy(policyInput);
  if (!user || user.status === 'suspended') {
    return Object.fromEntries(PERMISSIONS.map(p => [p.key, false]));
  }
  const role = ROLES.includes(user.role) ? user.role : 'guest';
  if (role === 'admin') {
    return {...DEFAULT_ROLE_PERMISSIONS.admin};
  }
  const base = {...(policy.rolePermissions[role] || DEFAULT_ROLE_PERMISSIONS.guest)};
  if (!policy.enforceRolePermissions && role !== 'guest') {
    base.createQuizzes = true;
    base.hostGames = true;
    base.hostOfficial = true;
    base.moderateSessions = true;
    base.approveQuizzes = true;
    base.publishQuizzes = true;
    base.copyForPractice = true;
  }
  if (user.permissions && typeof user.permissions === 'object') {
    for (const [k, v] of Object.entries(user.permissions)) {
      if (VALID_PERM_KEYS.has(k) && k !== 'manageAccounts' && k !== 'viewAuditLog' && typeof v === 'boolean') {
        base[k] = v;
      }
    }
  }
  base.manageAccounts = false;
  base.viewAuditLog = false;
  return base;
}

/**
 * Check a single permission for a user under the current access policy.
 */
export function hasPermission(user, permission, policy) {
  if (!VALID_PERM_KEYS.has(permission)) return false;
  return Boolean(resolvePermissions(user, policy)[permission]);
}

/**
 * Validate whether an account mutation preserves at least one active administrator
 * and prevents an admin from locking themselves out.
 */
export function validateAccountMutation(accounts, targetId, changes, actorId = null) {
  const target = accounts.find(a => a.id === targetId);
  if (!target) return {ok: false, error: 'Account not found.'};

  const nextRole = changes.role ?? target.role;
  const nextStatus = changes.status ?? target.status;

  if (changes.action === 'delete') {
    if (actorId && target.id === actorId) {
      return {ok: false, error: 'You cannot delete the currently signed-in administrator account.'};
    }
    if (target.role === 'admin' && target.status === 'active' && activeAdminCount(accounts) <= 1) {
      return {ok: false, error: 'Cannot delete the last active administrator account.'};
    }
    return {ok: true};
  }

  if (actorId && target.id === actorId) {
    if (nextStatus === 'suspended') {
      return {ok: false, error: 'You cannot suspend your own signed-in administrator account.'};
    }
    if (nextRole !== 'admin') {
      return {ok: false, error: 'You cannot remove your own administrator role while signed in.'};
    }
  }

  const wasActiveAdmin = target.role === 'admin' && target.status === 'active';
  const remainsActiveAdmin = nextRole === 'admin' && nextStatus === 'active';
  if (wasActiveAdmin && !remainsActiveAdmin && activeAdminCount(accounts) <= 1) {
    return {ok: false, error: 'At least one active administrator account must remain.'};
  }

  if (!ASSIGNABLE_ROLES.includes(nextRole)) {
    return {ok: false, error: 'Invalid role selected.'};
  }
  if (!['active', 'suspended'].includes(nextStatus)) {
    return {ok: false, error: 'Invalid account status.'};
  }

  return {ok: true};
}

/**
 * Create a bounded audit log entry (keeps newest 200 entries).
 */
export function appendAuditEntry(log, {actor, action, target = '', detail = ''}) {
  const entry = {
    id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
    actor: String(actor || 'System').slice(0, 80),
    action: String(action || 'event').slice(0, 60),
    target: String(target || '').slice(0, 120),
    detail: String(detail || '').slice(0, 240),
  };
  return [entry, ...(Array.isArray(log) ? log : [])].slice(0, 200);
}

/**
 * Resolve normalized quiz approval/publishing status.
 * Legacy/starter quizzes without an explicit status default to published.
 */
export function quizStatus(quiz) {
  if (QUIZ_STATUSES.includes(quiz?.status)) return quiz.status;
  return 'published';
}

/**
 * Verify whether a user can host a quiz in Multiplayer (Casual or Official).
 * Per the Quiz Arena swimlane workflow, hosts self-review and publish their own
 * quizzes directly without requiring external administrator/moderator approval.
 */
export function canHostQuiz(quiz, user, policy, requestedMode = null) {
  if (!quiz) return {ok: false, reason: 'Select a quiz to host.'};
  if (quiz.practiceOnly) {
    return {ok: false, reason: 'Practice copies cannot be hosted.'};
  }
  if (!hasPermission(user, 'hostGames', policy)) {
    return {
      ok: false,
      reason: user?.role === 'admin'
        ? 'Administrator accounts cannot host multiplayer games.'
        : 'Hosting multiplayer games is not enabled for your role.',
    };
  }
  if (requestedMode === 'official' && !hasPermission(user, 'hostOfficial', policy)) {
    return {
      ok: false,
      reason: 'Official quizzes require Host permission.',
    };
  }
  return {ok: true};
}
