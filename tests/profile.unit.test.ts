/**
 * Automated unit tests for:
 * - Worker Professional Profile allowlist & validation (Sections 4–7)
 * - Universal Profile & "Mon Musala" access resolution (Section 12)
 * - Scoped Cloud Function avatar deletion guard (`validateOwnAvatarDeleteParams`)
 *
 * Run with: npx tsx tests/profile.unit.test.ts
 */

import assert from 'node:assert/strict';
import {
  buildRoutePath,
  buildUserSelfUpdatePayload,
  buildWorkerSelfUpdatePayload,
  canApproveSpecificPositionRequest,
  canReviewPositionRequests,
  isOwnAvatarObjectPath,
  MAX_AVATAR_BYTES,
  parseAppRoute,
  resolveAuthorizedMusalaSpaces,
  validateAvatarFile,
  validatePositionRequestInput,
} from '../src/utils/profileAccess';
import { validateOwnAvatarDeleteParams } from '../functions/src/security';
import {
  buildDeterministicWorkerId,
  buildProvisionedWorkerFromUser,
  computeWorkerPermanentTeamSync,
  isTestUserAccount,
  isTestWorkerRecord,
  resolveTeamWorkerCandidates,
  resolveWorkerWorkspaceProfile,
} from '../src/utils/musalaCoreLogic';
import type { MusalaStaffDirectoryEntry, MusalaTeam, MusalaWorker } from '../src/types/musala';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
    failed++;
  }
}

console.log('\n[Profile & Mon Musala Unit Suite]');

// --- Worker Profile Tests ---
test('WP-1: buildWorkerSelfUpdatePayload keeps authorized fields and normalizes skills', () => {
  const res = buildWorkerSelfUpdatePayload({
    firstName: '  Jean ',
    lastName: ' Mukendi ',
    phone: '+243 897 504 570',
    address: 'Gombe, Kinshasa',
    declaredSpecialty: 'Climatisation split & VRV',
    bio: '  8 ans sur chantiers résidentiels.  ',
    skills: [' Froid ', 'Électricité', 'Froid', '', 'Soudure cuivre'],
    photoUrl: 'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/avatars/avatars/u1/p.jpg',
    photoStoragePath: 'avatars/u1/p.jpg',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.payload.firstName, 'Jean');
    assert.equal(res.payload.lastName, 'Mukendi');
    assert.equal(res.payload.fullName, 'Jean Mukendi');
    assert.deepEqual(res.payload.skills, ['Froid', 'Électricité', 'Soudure cuivre']);
    assert.equal(res.payload.declaredSpecialty, 'Climatisation split & VRV');
    assert.equal(res.payload.bio, '8 ans sur chantiers résidentiels.');
  }
});

test('WP-2: buildWorkerSelfUpdatePayload strictly strips forbidden/sensitive fields', () => {
  const res = buildWorkerSelfUpdatePayload({
    phone: '+243811111111',
    userId: 'attacker_uid',
    professionalId: 'ICDD-W-9999',
    functionTitle: 'Directeur Général',
    status: 'suspended',
    teamId: 'team_other',
    primaryTeamName: 'VIP',
    teamHistory: [],
    verifiedSkills: ['Fake'],
    salary: 99999,
    hourlyRate: 500,
    role: 'admin',
    permissions: ['users.manage'],
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(Object.keys(res.payload), ['phone']);
    assert.equal('functionTitle' in res.payload, false);
    assert.equal('salary' in res.payload, false);
    assert.equal('role' in res.payload, false);
    assert.equal('userId' in res.payload, false);
    assert.equal('status' in res.payload, false);
    assert.equal('verifiedSkills' in res.payload, false);
  }
});

test('WP-3: buildWorkerSelfUpdatePayload rejects invalid phone, >30 skills, and traversal photo path', () => {
  assert.equal(buildWorkerSelfUpdatePayload({ phone: 'abc!!invalid' }).ok, false);
  assert.equal(
    buildWorkerSelfUpdatePayload({
      skills: Array.from({ length: 31 }, (_, i) => `Skill ${i}`),
    }).ok,
    false
  );
  assert.equal(
    buildWorkerSelfUpdatePayload({ photoStoragePath: 'avatars/u1/../u2/hack.jpg' }).ok,
    false
  );
  assert.equal(
    buildWorkerSelfUpdatePayload({ photoUrl: 'javascript:alert(1)' }).ok,
    false
  );
});

test('WP-4: validateAvatarFile enforces MIME (JPG/PNG/WEBP) and 2 Mo max size', () => {
  assert.equal(validateAvatarFile({ type: 'image/jpeg', size: 120_000 }).ok, true);
  assert.equal(validateAvatarFile({ type: 'image/png', size: 500_000 }).ok, true);
  assert.equal(validateAvatarFile({ type: 'image/webp', size: MAX_AVATAR_BYTES }).ok, true);
  assert.equal(validateAvatarFile({ type: 'image/svg+xml', size: 1024 }).ok, false);
  assert.equal(validateAvatarFile({ type: 'application/pdf', size: 1024 }).ok, false);
  assert.equal(validateAvatarFile({ type: 'image/gif', size: 1024 }).ok, false);
  assert.equal(validateAvatarFile({ type: 'image/jpeg', size: 0 }).ok, false);
  assert.equal(validateAvatarFile({ type: 'image/jpeg', size: MAX_AVATAR_BYTES + 1 }).ok, false);
});

test('WP-5: isOwnAvatarObjectPath & Cloud Function validateOwnAvatarDeleteParams isolate avatars/{uid}/...', () => {
  assert.equal(isOwnAvatarObjectPath('uid_worker_1', 'avatars/uid_worker_1/1700_photo.jpg'), true);
  assert.equal(isOwnAvatarObjectPath('uid_worker_1', 'avatars/uid_worker_2/1700_photo.jpg'), false);
  assert.equal(isOwnAvatarObjectPath('uid_worker_1', 'avatars/uid_worker_1/../uid_worker_2/p.jpg'), false);
  assert.equal(isOwnAvatarObjectPath('uid_worker_1', 'avatars/uid_worker_1/'), false);
  assert.equal(isOwnAvatarObjectPath('uid_worker_1', '/avatars/uid_worker_1/p.jpg'), false);

  assert.equal(
    validateOwnAvatarDeleteParams('uid_worker_1', {
      bucket: 'avatars',
      objectPath: 'avatars/uid_worker_1/1700_me.webp',
    }).ok,
    true
  );
  assert.equal(
    validateOwnAvatarDeleteParams('uid_worker_1', {
      bucket: 'avatars',
      objectPath: 'avatars/uid_worker_2/1700_other.webp',
    }).ok,
    false
  );
  assert.equal(
    validateOwnAvatarDeleteParams('uid_worker_1', {
      bucket: 'unknown-bucket',
      objectPath: 'avatars/uid_worker_1/1700_me.webp',
    }).ok,
    false
  );
  assert.equal(
    validateOwnAvatarDeleteParams('uid_worker_1', {
      bucket: 'avatars',
      objectPath: 'avatars/uid_worker_1/a\\..\\b.jpg',
    }).ok,
    false
  );
});

test('WP-6: validatePositionRequestInput enforces distinct official title and >=10 char reason', () => {
  const ok = validatePositionRequestInput({
    currentFunctionTitle: 'Peintre',
    requestedFunctionTitle: 'Décorateur',
    requestedSpecialty: 'Staff & enduits luxe',
    reason: 'Certification interne et 12 chantiers validés en décoration.',
  });
  assert.equal(ok.ok, true);

  assert.equal(
    validatePositionRequestInput({
      currentFunctionTitle: 'Peintre',
      requestedFunctionTitle: 'peintre',
      reason: 'Même poste sans spécialité ajoutée.',
    }).ok,
    false
  );

  assert.equal(
    validatePositionRequestInput({
      currentFunctionTitle: 'Peintre',
      requestedFunctionTitle: 'Décorateur',
      reason: 'Court',
    }).ok,
    false
  );
});

// --- Universal Profile & "Mon Musala" Tests (Section 12: 10 scenarios) ---
test('UP-1: Worker sees only Worker space in Mon Musala', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'worker', status: 'active', workerId: 'w_1' },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: [],
  });
  assert.equal(res.canAccessMusala, true);
  assert.equal(res.defaultSpace, 'worker');
  assert.deepEqual(res.spaces.map((s) => s.id), ['worker']);
});

test('UP-2: Team Lead sees Team Lead space (plus Worker space only if workerId linked)', () => {
  const leadOnly = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'team_lead', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['reports.verify'],
  });
  assert.deepEqual(leadOnly.spaces.map((s) => s.id), ['team_lead']);

  const leadWithWorker = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'team_lead', status: 'active', workerId: 'w_lead' },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['reports.verify'],
  });
  assert.deepEqual(leadWithWorker.spaces.map((s) => s.id), ['team_lead', 'worker']);
});

test('UP-3: Project Manager sees Project Manager space', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'project_manager', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['projects.create', 'projects.validate'],
  });
  assert.equal(res.canAccessMusala, true);
  assert.equal(res.defaultSpace, 'project_manager');
  assert.deepEqual(res.spaces.map((s) => s.id), ['project_manager']);
});

test('UP-4: Commercial (customer_manager) sees Customer Manager space only', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'customer_manager', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['orders.create', 'orders.financials'],
  });
  assert.equal(res.canAccessMusala, true);
  assert.equal(res.defaultSpace, 'customer_manager');
  assert.deepEqual(res.spaces.map((s) => s.id), ['customer_manager']);
});

test('UP-5: Admin / Primary Owner sees all 5 spaces with admin as default', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'admin', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: true,
    isPrimaryOwner: true,
    permissions: [],
  });
  assert.equal(res.canAccessMusala, true);
  assert.equal(res.defaultSpace, 'admin');
  assert.deepEqual(res.spaces.map((s) => s.id), [
    'admin',
    'project_manager',
    'customer_manager',
    'team_lead',
    'worker',
  ]);
});

test('UP-6: Client (no internal Musala role) gets blockedReason=no_musala_role and zero spaces', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'client', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: false,
    // Even if rogue permission strings were passed in memory, client role stays blocked
    permissions: ['projects.create', 'orders.create'],
  });
  assert.equal(res.canAccessMusala, false);
  assert.equal(res.defaultSpace, null);
  assert.equal(res.spaces.length, 0);
  assert.equal(res.blockedReason, 'no_musala_role');
});

test('UP-7: Suspended account is strictly blocked even if role was project_manager', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'project_manager', status: 'suspended', workerId: null },
    sessionStatus: 'suspended',
    isAdmin: false,
    permissions: ['projects.create'],
  });
  assert.equal(res.canAccessMusala, false);
  assert.equal(res.blockedReason, 'suspended');
  assert.equal(res.spaces.length, 0);
});

test('UP-8: Inactive account is strictly blocked', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'worker', status: 'inactive', workerId: 'w_1' },
    sessionStatus: 'inactive',
    isAdmin: false,
    permissions: [],
  });
  assert.equal(res.canAccessMusala, false);
  assert.equal(res.blockedReason, 'inactive');
  assert.equal(res.spaces.length, 0);
});

test('UP-9: Multi-responsibility staff sees ONLY granted additional spaces (never admin)', () => {
  const res = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'customer_manager', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['orders.create', 'projects.create'],
  });
  assert.deepEqual(res.spaces.map((s) => s.id), ['customer_manager', 'project_manager']);
  assert.equal(res.spaces.some((s) => s.id === 'admin'), false);
});

test('UP-10: Editing universal profile strictly strips role, status, workerId, uid, email', () => {
  const res = buildUserSelfUpdatePayload({
    displayName: 'Charly Test',
    phone: '+243897504570',
    preferredContact: 'whatsapp',
    emailNotifications: true,
    role: 'admin',
    status: 'active',
    workerId: 'w_stolen',
    uid: 'other_uid',
    email: 'spoof@icdd.company',
    isAdmin: true,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal('role' in res.payload, false);
    assert.equal('status' in res.payload, false);
    assert.equal('workerId' in res.payload, false);
    assert.equal('uid' in res.payload, false);
    assert.equal('email' in res.payload, false);
    assert.equal('isAdmin' in res.payload, false);
    assert.equal(res.payload.displayName, 'Charly Test');
    assert.equal(res.payload.preferredContact, 'whatsapp');
  }
});

test('MM4-1: parseAppRoute & buildRoutePath support direct deep-links and reject unknown spaces', () => {
  assert.deepEqual(parseAppRoute('/'), { tab: 'accueil', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/profil'), { tab: 'profil', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/profile/'), { tab: 'profil', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/connexion'), { tab: 'connexion', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/login'), { tab: 'connexion', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/admin'), { tab: 'admin', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/musala'), { tab: 'musala', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/musala/client'), { tab: 'musala_client', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/musala/worker'), { tab: 'musala', requestedSpace: 'worker' });
  assert.deepEqual(parseAppRoute('/musala/admin/'), { tab: 'musala', requestedSpace: 'admin' });
  assert.deepEqual(parseAppRoute('/musala/project_manager'), { tab: 'musala', requestedSpace: 'project_manager' });
  assert.deepEqual(parseAppRoute('/musala/hack'), { tab: 'musala', requestedSpace: null });

  assert.equal(buildRoutePath('accueil'), '/');
  assert.equal(buildRoutePath('profil'), '/profil');
  assert.equal(buildRoutePath('admin'), '/admin');
  assert.equal(buildRoutePath('connexion'), '/connexion');
  assert.equal(buildRoutePath('musala_client'), '/musala/client');
  assert.equal(buildRoutePath('musala'), '/musala');
  assert.equal(buildRoutePath('musala', 'worker'), '/musala/worker');
});

test('MM4-2: canReviewPositionRequests mirrors firestore.rules (M9-D2: excludes technical admin & PM without grant, allows Owner & DG)', () => {
  // Project Manager WITHOUT explicit musala_user_permissions grant -> denied (prevents Firestore permission-denied)
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: false,
      isPrimaryOwner: false,
      isDg: false,
      explicitGrantedPermissions: [],
      revokedPermissions: [],
    }),
    false
  );
  // Staff WITH explicit workers.update grant -> allowed
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: false,
      explicitGrantedPermissions: ['workers.update'],
      revokedPermissions: [],
    }),
    true
  );
  // Revoked workers.update overrides grant -> denied
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: false,
      explicitGrantedPermissions: ['workers.update'],
      revokedPermissions: ['workers.update'],
    }),
    false
  );
  // Suspended secondary admin / DG -> denied
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'suspended',
      isAdmin: true,
      isDg: true,
      isPrimaryOwner: false,
    }),
    false
  );
  // Active technical secondary admin WITHOUT DG and WITHOUT workers.update -> DENIED (M9-D2)
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: true,
      isDg: false,
      isPrimaryOwner: false,
    }),
    false
  );
  // Active DG -> ALLOWED (M9-D2 business governance)
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: false,
      isDg: true,
      isPrimaryOwner: false,
    }),
    true
  );
  // Primary Owner remains unconditionally authorized
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: true,
      isPrimaryOwner: true,
    }),
    true
  );
});

test('MM4-3: canApproveSpecificPositionRequest blocks self-approval, technical admin bypass, and double processing', () => {
  // Already approved request cannot be re-processed
  const alreadyApproved = canApproveSpecificPositionRequest({
    callerUid: 'owner_uid',
    sessionStatus: 'active',
    isAdmin: true,
    isPrimaryOwner: true,
    requestWorkerUid: 'worker_1',
    requestStatus: 'approved',
  });
  assert.equal(alreadyApproved.ok, false);

  // Already rejected request cannot be re-processed
  const alreadyRejected = canApproveSpecificPositionRequest({
    callerUid: 'dg_uid',
    sessionStatus: 'active',
    isAdmin: false,
    isDg: true,
    isPrimaryOwner: false,
    requestWorkerUid: 'worker_1',
    requestStatus: 'rejected',
  });
  assert.equal(alreadyRejected.ok, false);

  // DG CANNOT self-approve own position request
  const selfApproveDg = canApproveSpecificPositionRequest({
    callerUid: 'dg_uid',
    sessionStatus: 'active',
    isAdmin: false,
    isDg: true,
    isPrimaryOwner: false,
    requestWorkerUid: 'dg_uid',
    requestStatus: 'pending',
  });
  assert.equal(selfApproveDg.ok, false);

  // Technical secondary admin CANNOT approve another worker's request without explicit grant
  const otherApproveTechAdmin = canApproveSpecificPositionRequest({
    callerUid: 'sec_admin',
    sessionStatus: 'active',
    isAdmin: true,
    isDg: false,
    isPrimaryOwner: false,
    requestWorkerUid: 'worker_1',
    requestStatus: 'pending',
  });
  assert.equal(otherApproveTechAdmin.ok, false);

  // Delegated staff with workers.update CANNOT self-approve own request
  const selfApproveStaff = canApproveSpecificPositionRequest({
    callerUid: 'pm_1',
    sessionStatus: 'active',
    isAdmin: false,
    isPrimaryOwner: false,
    explicitGrantedPermissions: ['workers.update'],
    requestWorkerUid: 'pm_1',
    requestStatus: 'pending',
  });
  assert.equal(selfApproveStaff.ok, false);

  // Active DG CAN approve another worker's pending request
  const otherApproveDg = canApproveSpecificPositionRequest({
    callerUid: 'dg_uid',
    sessionStatus: 'active',
    isAdmin: false,
    isDg: true,
    isPrimaryOwner: false,
    requestWorkerUid: 'worker_1',
    requestStatus: 'pending',
  });
  assert.equal(otherApproveDg.ok, true);

  // Primary owner CAN approve any pending request
  const ownerApprove = canApproveSpecificPositionRequest({
    callerUid: 'YBucWrahPPeh39nqcEaBd1ipVic2',
    sessionStatus: 'active',
    isAdmin: true,
    isPrimaryOwner: true,
    requestWorkerUid: 'YBucWrahPPeh39nqcEaBd1ipVic2',
    requestStatus: 'pending',
  });
  assert.equal(ownerApprove.ok, true);
});

test('WP-7: isTestWorkerRecord & isTestUserAccount detect test fixtures without false positives on real names', () => {
  assert.equal(isTestWorkerRecord({ fullName: 'Compte Test' }), true);
  assert.equal(isTestWorkerRecord({ fullName: 'Travailleur Test', id: 'w_1' }), true);
  assert.equal(isTestWorkerRecord({ fullName: 'Jean Mbemba', email: 'test@icdd.company' }), true);
  assert.equal(isTestWorkerRecord({ id: 'w_test_1', fullName: 'Paul' }), true);
  assert.equal(isTestWorkerRecord({ fullName: 'Jean-Baptiste Kabila', email: 'jb.kabila@icdd.company' }), false);
  assert.equal(isTestWorkerRecord({ fullName: 'Estelle Modeste', email: 'estelle@icdd.company' }), false);

  assert.equal(isTestUserAccount({ displayName: 'Compte Test', email: 'charly@icdd.company' }), true);
  assert.equal(isTestUserAccount({ displayName: 'Charly Salamau', email: 'charlysalamau@gmail.com' }), false);
});

test('WP-8: resolveWorkerWorkspaceProfile never defaults Owner/DG supervision to a test worker', () => {
  const testWorker = {
    id: 'w_test_1',
    professionalId: 'ICDD-W-0001',
    fullName: 'Compte Test',
    functionTitle: 'Peintre',
    specialty: 'Test',
    skills: [],
    phone: '',
    status: 'active',
    hireDate: '2026-01-01',
  } as MusalaWorker;

  const realWorker = {
    id: 'w_real_1',
    userId: 'uid_real_1',
    professionalId: 'ICDD-W-0002',
    fullName: 'Patrick Mukendi',
    functionTitle: 'Maçon',
    specialty: 'Gros œuvre',
    skills: [],
    phone: '+243810000001',
    status: 'active',
    hireDate: '2026-02-01',
  } as MusalaWorker;

  // Owner supervision excludes testWorker and picks realWorker automatically
  const ownerView = resolveWorkerWorkspaceProfile({
    workers: [testWorker, realWorker],
    currentUid: 'owner_uid',
    isSupervisionReader: true,
  });
  assert.equal(ownerView.mode, 'supervision');
  assert.equal(ownerView.activeWorker?.id, 'w_real_1');
  assert.equal(ownerView.detectedTestWorkers.length, 1);
  assert.equal(ownerView.realWorkers.length, 1);

  // If ONLY a test worker exists in Firestore, supervision returns null instead of showing test info
  const onlyTestView = resolveWorkerWorkspaceProfile({
    workers: [testWorker],
    currentUid: 'owner_uid',
    isSupervisionReader: true,
  });
  assert.equal(onlyTestView.mode, 'supervision');
  assert.equal(onlyTestView.activeWorker, null);
  assert.equal(onlyTestView.detectedTestWorkers.length, 1);

  // Real worker strictly binds to own UID
  const realWorkerView = resolveWorkerWorkspaceProfile({
    workers: [testWorker, realWorker],
    currentUid: 'uid_real_1',
    isSupervisionReader: false,
  });
  assert.equal(realWorkerView.mode, 'own');
  assert.equal(realWorkerView.activeWorker?.id, 'w_real_1');
  assert.equal(realWorkerView.detectedTestWorkers.length, 0);
});

test('WP-9: resolveTeamWorkerCandidates merges existing musala_workers with unlinked active worker-role users', () => {
  const existingWorker: MusalaWorker = {
    id: 'w_existing',
    userId: 'uid_w1',
    professionalId: 'ICDD-W-001',
    fullName: 'Jean Mbemba',
    functionTitle: 'Peintre',
    specialty: 'Finition',
    skills: [],
    phone: '+243810000001',
    status: 'active',
    hireDate: '2026-01-10',
  };
  const testWorker: MusalaWorker = {
    id: 'w_test_1',
    professionalId: 'ICDD-W-999',
    fullName: 'Compte Test',
    functionTitle: 'Peintre',
    specialty: 'Test',
    skills: [],
    phone: '',
    status: 'active',
    hireDate: '2026-01-10',
  };
  const staffDirectory: MusalaStaffDirectoryEntry[] = [
    { uid: 'uid_w1', displayName: 'Jean Mbemba', role: 'worker', status: 'active', workerId: 'w_existing' },
    { uid: 'uid_w2', displayName: 'Serge Kabongo', role: 'worker', status: 'active', workerId: null },
    { uid: 'uid_w3', displayName: 'Travailleur Inactif', role: 'worker', status: 'inactive', workerId: null },
    { uid: 'uid_lead', displayName: 'Patrick Lead', role: 'team_lead', status: 'active', workerId: null },
    { uid: 'uid_test', displayName: 'Compte Test', role: 'worker', status: 'active', workerId: null },
  ];

  const candidates = resolveTeamWorkerCandidates({
    workers: [existingWorker, testWorker],
    staffDirectory,
    currentMemberIds: [],
  });

  // Excludes testWorker (not in currentMemberIds), includes existingWorker, includes uid_w2 (unlinked active worker), excludes uid_w3 (inactive), uid_lead (not worker), uid_test (test account)
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].kind, 'worker_doc');
  assert.equal(candidates[0].selectionKey, 'w_existing');
  assert.equal(candidates[0].needsProvisioning, false);
  assert.equal(candidates[1].kind, 'worker_user');
  assert.equal(candidates[1].selectionKey, 'user:uid_w2');
  assert.equal(candidates[1].uid, 'uid_w2');
  assert.equal(candidates[1].needsProvisioning, true);
});

test('WP-10: buildProvisionedWorkerFromUser builds real worker profile without fake stock photo', () => {
  const wid = buildDeterministicWorkerId('uid_serge_123');
  assert.equal(wid, 'w_uid_serge_123');

  const worker = buildProvisionedWorkerFromUser({
    uid: 'uid_serge_123',
    professionalId: 'ICDD-W-012',
    displayName: 'Serge Kabongo',
    email: 'serge@icdd.company',
    phone: '+243820001122',
    photoUrl: '',
  });
  assert.equal(worker.id, 'w_uid_serge_123');
  assert.equal(worker.userId, 'uid_serge_123');
  assert.equal(worker.fullName, 'Serge Kabongo');
  assert.equal(worker.photoUrl, '');
  assert.equal(worker.status, 'active');
  assert.equal(worker.availability, 'available');
});

test('WP-11: computeWorkerPermanentTeamSync syncs newly provisioned worker into active permanent team without double assignment', () => {
  const permTeamA: MusalaTeam = {
    id: 'team_a',
    teamCode: 'ICDD-EQ-01',
    name: 'Équipe Staff A',
    trade: 'staff',
    type: 'permanent',
    leadUid: 'w_lead_1',
    leadName: 'Lead 1',
    memberIds: ['w_other'],
    status: 'active',
  };
  const tempTeam: MusalaTeam = {
    id: 'team_temp',
    teamCode: 'ICDD-EQ-02',
    name: 'Mission Chantier B',
    trade: 'decoration',
    type: 'temporary',
    leadUid: 'w_lead_2',
    leadName: 'Lead 2',
    memberIds: [],
    status: 'active',
  };

  const sync = computeWorkerPermanentTeamSync({
    workerId: 'w_uid_serge_123',
    workerStatus: 'active',
    previousTeamId: null,
    existingHistory: [],
    nextTeamId: 'team_a',
    allTeams: [permTeamA, tempTeam],
    todayIso: '2026-06-15',
  });

  assert.equal(sync.workerTeamFields.teamId, 'team_a');
  assert.equal(sync.workerTeamFields.primaryTeamName, 'Équipe Staff A');
  assert.deepEqual(sync.teamMemberPatches['team_a'], ['w_other', 'w_uid_serge_123']);
  assert.equal(sync.workerTeamFields.teamHistory.length, 1);

  assert.throws(() =>
    computeWorkerPermanentTeamSync({
      workerId: 'w_uid_serge_123',
      workerStatus: 'active',
      previousTeamId: null,
      existingHistory: [],
      nextTeamId: 'team_temp',
      allTeams: [permTeamA, tempTeam],
      todayIso: '2026-06-15',
    })
  );
});

test('WP-12: resolveTeamWorkerCandidates merges users fallback map when directory lacks display name and preserves already attached memberIds', () => {
  const attachedWorker: MusalaWorker = {
    id: 'w_attached',
    userId: 'uid_attached',
    professionalId: 'ICDD-W-050',
    fullName: 'Alain Kiala',
    functionTitle: 'Peintre',
    specialty: 'Enduit',
    skills: [],
    phone: '+243811112233',
    status: 'active',
    hireDate: '2026-01-15',
  };

  const candidates = resolveTeamWorkerCandidates({
    workers: [attachedWorker],
    staffDirectory: [
      { uid: 'uid_unlinked_worker', displayName: '', role: 'worker', status: 'active', workerId: null },
      { uid: 'uid_attached', displayName: 'Alain Kiala', role: 'worker', status: 'active', workerId: 'w_attached' },
    ],
    users: [
      {
        uid: 'uid_unlinked_worker',
        email: 'marc.nzuzi@icdd.company',
        displayName: 'Marc Nzuzi',
        role: 'worker',
        status: 'active',
        phone: '+243899001122',
      },
    ],
    currentMemberIds: ['w_attached'],
  });

  assert.equal(candidates.length, 2);
  const attachedCandidate = candidates.find((c) => c.workerId === 'w_attached');
  const unlinkedCandidate = candidates.find((c) => c.uid === 'uid_unlinked_worker');
  assert.ok(attachedCandidate);
  assert.equal(attachedCandidate?.needsProvisioning, false);
  assert.ok(unlinkedCandidate);
  assert.equal(unlinkedCandidate?.displayName, 'Marc Nzuzi');
  assert.equal(unlinkedCandidate?.needsProvisioning, true);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
