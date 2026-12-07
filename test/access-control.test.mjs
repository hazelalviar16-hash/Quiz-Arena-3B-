import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ACCESS_POLICY,
  activeAdminCount,
  appendAuditEntry,
  canHostQuiz,
  guestSessionUser,
  hasActiveAdmin,
  hasPermission,
  normalizeAccount,
  normalizeAccounts,
  normalizePolicy,
  quizStatus,
  resolvePermissions,
  sessionUserFromAccount,
  validateAccountMutation,
} from '../web/app/AccessControl.mjs';

test('normalizeAccount preserves legacy accounts and deduplicates emails', () => {
  const list = normalizeAccounts([
    {name: 'Legacy Host', email: 'HOST@Example.com', salt: [1, 2], hash: 'abc'},
    {name: 'Duplicate', email: 'host@example.com', salt: [3, 4], hash: 'def'},
    {name: '', email: 'invalid@example.com'},
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].email, 'host@example.com');
  assert.equal(list[0].role, 'host');
  assert.equal(list[0].status, 'active');
});

test('hasActiveAdmin and activeAdminCount ignore suspended admins', () => {
  const accounts = normalizeAccounts([
    {id: 'a1', name: 'Admin 1', email: 'a1@test.local', role: 'admin', status: 'suspended'},
    {id: 'p1', name: 'Player 1', email: 'p1@test.local', role: 'player', status: 'active'},
  ]);
  assert.equal(activeAdminCount(accounts), 0);
  assert.equal(hasActiveAdmin(accounts), false);

  accounts.push(normalizeAccount({id: 'a2', name: 'Admin 2', email: 'a2@test.local', role: 'admin', status: 'active'}));
  assert.equal(activeAdminCount(accounts), 1);
  assert.equal(hasActiveAdmin(accounts), true);
});

test('role permissions, per-user overrides, and suspended user blocking', () => {
  const policy = normalizePolicy(DEFAULT_ACCESS_POLICY);
  const player = sessionUserFromAccount({
    id: 'u1',
    name: 'Student',
    email: 'student@test.local',
    role: 'player',
    status: 'active',
    permissions: {hostOfficial: false, manageAccounts: true},
  });

  // Override can restrict hostOfficial, but never escalates admin-only permissions
  assert.equal(hasPermission(player, 'createQuizzes', policy), true);
  assert.equal(hasPermission(player, 'hostGames', policy), true);
  assert.equal(hasPermission(player, 'hostOfficial', policy), false);
  assert.equal(hasPermission(player, 'manageAccounts', policy), false);
  assert.equal(hasPermission(player, 'viewAuditLog', policy), false);

  const suspended = {...player, status: 'suspended'};
  assert.equal(hasPermission(suspended, 'createQuizzes', policy), false);
  assert.equal(hasPermission(suspended, 'hostGames', policy), false);

  const guest = guestSessionUser('Guest');
  assert.equal(hasPermission(guest, 'createQuizzes', policy), true);
  assert.equal(hasPermission(guest, 'hostGames', policy), true);

  const admin = sessionUserFromAccount({
    id: 'adm',
    name: 'Admin',
    email: 'admin@test.local',
    role: 'admin',
    status: 'active',
  });
  const adminPerms = resolvePermissions(admin, policy);
  assert.equal(adminPerms.manageAccounts, true);
  assert.equal(adminPerms.approveQuizzes, true);
  assert.equal(adminPerms.hostGames, false);
  assert.equal(adminPerms.hostOfficial, false);
});

test('policy enforceRolePermissions=false unlocks non-admin gameplay permissions except guest and admin', () => {
  const policy = normalizePolicy({enforceRolePermissions: false});
  const player = sessionUserFromAccount({
    id: 'p1',
    name: 'Player',
    email: 'p1@test.local',
    role: 'player',
    status: 'active',
  });
  assert.equal(hasPermission(player, 'hostGames', policy), true);
  assert.equal(hasPermission(player, 'hostOfficial', policy), true);
  assert.equal(hasPermission(player, 'manageAccounts', policy), false);
});

test('validateAccountMutation prevents self-lockout and losing the last active admin', () => {
  const oneAdmin = normalizeAccounts([
    {id: 'a1', name: 'Primary Admin', email: 'a1@test.local', role: 'admin', status: 'active'},
    {id: 'u1', name: 'Player', email: 'u1@test.local', role: 'player', status: 'active'},
  ]);

  assert.equal(validateAccountMutation(oneAdmin, 'a1', {role: 'host'}, 'u1').ok, false);
  assert.equal(validateAccountMutation(oneAdmin, 'a1', {status: 'suspended'}, 'u1').ok, false);
  assert.equal(validateAccountMutation(oneAdmin, 'a1', {action: 'delete'}, 'u1').ok, false);
  assert.equal(validateAccountMutation(oneAdmin, 'a1', {role: 'host'}, 'a1').ok, false);

  const twoAdmins = normalizeAccounts([
    ...oneAdmin,
    {id: 'a2', name: 'Backup Admin', email: 'a2@test.local', role: 'admin', status: 'active'},
  ]);

  // Self-demotion or self-suspension still blocked
  assert.equal(validateAccountMutation(twoAdmins, 'a1', {role: 'host'}, 'a1').ok, false);
  assert.equal(validateAccountMutation(twoAdmins, 'a1', {status: 'suspended'}, 'a1').ok, false);
  // Demoting or suspending the other admin is allowed when a backup exists
  assert.equal(validateAccountMutation(twoAdmins, 'a2', {role: 'host'}, 'a1').ok, true);
  assert.equal(validateAccountMutation(twoAdmins, 'a2', {status: 'suspended'}, 'a1').ok, true);
  assert.equal(validateAccountMutation(twoAdmins, 'a2', {action: 'delete'}, 'a1').ok, true);
});

test('appendAuditEntry prepends newest entries and caps length at 200', () => {
  let log = [];
  for (let i = 0; i < 205; i++) {
    log = appendAuditEntry(log, {actor: 'admin@test.local', action: 'test_event', target: `u${i}`});
  }
  assert.equal(log.length, 200);
  assert.equal(log[0].target, 'u204');
  assert.equal(log[199].target, 'u5');
});

test('approval, publishing, practice copy permissions, and canHostQuiz lifecycle gating', () => {
  const policy = normalizePolicy(DEFAULT_ACCESS_POLICY);
  const host = sessionUserFromAccount({
    id: 'h1', name: 'Host', email: 'host@test.local', role: 'host', status: 'active',
  });
  const moderator = sessionUserFromAccount({
    id: 'm1', name: 'Moderator', email: 'mod@test.local', role: 'moderator', status: 'active',
  });
  const player = sessionUserFromAccount({
    id: 'p1', name: 'Player', email: 'player@test.local', role: 'player', status: 'active',
  });
  const guest = guestSessionUser('Guest');

  assert.equal(hasPermission(moderator, 'approveQuizzes', policy), true);
  assert.equal(hasPermission(moderator, 'publishQuizzes', policy), false);
  assert.equal(hasPermission(host, 'publishQuizzes', policy), true);
  assert.equal(hasPermission(host, 'approveQuizzes', policy), true);
  assert.equal(hasPermission(player, 'copyForPractice', policy), true);
  assert.equal(hasPermission(guest, 'copyForPractice', policy), true);

  const admin = sessionUserFromAccount({
    id: 'a1', name: 'Admin', email: 'admin@test.local', role: 'admin', status: 'active',
  });

  assert.equal(quizStatus({id: 'starter'}), 'published');
  assert.equal(quizStatus({id: 'q1', status: 'pending_approval'}), 'pending_approval');

  // Per swimlane workflow, hosts/players self-review and host both Casual and Official without external approval
  assert.equal(canHostQuiz({id: 'q1', title: 'Draft Quiz', status: 'draft'}, host, policy, 'casual').ok, true);
  assert.equal(canHostQuiz({id: 'q1', title: 'Draft Quiz', status: 'draft'}, host, policy, 'official').ok, true);
  assert.equal(canHostQuiz({id: 'q1', title: 'Published Quiz', status: 'published'}, host, policy).ok, true);
  assert.equal(canHostQuiz({id: 'q1', title: 'Draft Quiz', status: 'draft'}, player, policy, 'casual').ok, true);
  assert.equal(canHostQuiz({id: 'q1', title: 'Draft Quiz', status: 'draft'}, player, policy, 'official').ok, true);
  assert.equal(canHostQuiz({id: 'q1', title: 'Published Quiz', status: 'published'}, guest, policy).ok, true);
  assert.equal(canHostQuiz({id: 'q1', title: 'Practice Copy', practiceOnly: true}, host, policy).ok, false);
  assert.equal(canHostQuiz({id: 'q1', title: 'Published Quiz', status: 'published'}, admin, policy).ok, false);
});
