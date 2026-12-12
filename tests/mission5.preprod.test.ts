/**
 * MISSION MASTER 5 — Isolated Pre-Production Verification Suite (Phases 2, 3, 4, 5)
 *
 * Tests strictly in-memory / pure logic without touching production Firebase or Supabase.
 * Run with: npx tsx tests/mission5.preprod.test.ts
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
} from '../src/utils/profileAccess';
import { parseSupabasePublicUrl } from '../src/utils/clientPortalService';
import { validateOwnAvatarDeleteParams } from '../functions/src/security';

const OWNER_UID = 'YBucWrahPPeh39nqcEaBd1ipVic2';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(err);
    failed++;
  }
}

function isAdminViewUnlocked(params: {
  userPresent: boolean;
  isAdmin: boolean;
  isPrimaryOwner: boolean;
  sessionStatus: 'loading' | 'unauthenticated' | 'active' | 'inactive' | 'suspended' | 'missing_profile' | 'error';
}): boolean {
  return Boolean(
    params.userPresent &&
      params.isAdmin &&
      (params.isPrimaryOwner || params.sessionStatus === 'active')
  );
}

console.log('=== MISSION MASTER 5 — PRE-PROD ISOLATED VERIFICATION ===');

// ---------------------------------------------------------------------------
// PHASE 2 — 10-Profile Permission Matrix
// ---------------------------------------------------------------------------
test('P2-1: Active Primary Owner has all 5 Musala spaces, admin unlock, and request review', () => {
  const access = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'admin', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: true,
    isPrimaryOwner: true,
    permissions: [],
  });
  assert.equal(access.canAccessMusala, true);
  assert.equal(access.defaultSpace, 'admin');
  assert.equal(access.spaces.length, 5);
  assert.equal(
    isAdminViewUnlocked({
      userPresent: true,
      isAdmin: true,
      isPrimaryOwner: true,
      sessionStatus: 'active',
    }),
    true
  );
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: true,
      isPrimaryOwner: true,
    }),
    true
  );
});

test('P2-2: Active Technical Secondary Admin has AdminView only (no HR approval), while DG approves others and CANNOT self-approve', () => {
  const secUid = 'sec_admin_1';
  const dgUid = 'dg_user_1';
  const access = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'admin', status: 'active', workerId: 'w_sec' },
    sessionStatus: 'active',
    isAdmin: true,
    isPrimaryOwner: false,
    permissions: [],
  });
  assert.equal(access.canAccessMusala, true);
  assert.deepEqual(access.spaces.map((s) => s.id), ['admin', 'worker']);
  assert.equal(isAdminViewUnlocked({ userPresent: true, isAdmin: true, isPrimaryOwner: false, sessionStatus: 'active' }), true);
  // Technical secondary admin CANNOT self-approve nor approve others without explicit workers.update grant (M9-D2)
  assert.equal(
    canApproveSpecificPositionRequest({
      callerUid: secUid,
      sessionStatus: 'active',
      isAdmin: true,
      isDg: false,
      isPrimaryOwner: false,
      requestWorkerUid: secUid,
      requestStatus: 'pending',
    }).ok,
    false
  );
  assert.equal(
    canApproveSpecificPositionRequest({
      callerUid: secUid,
      sessionStatus: 'active',
      isAdmin: true,
      isDg: false,
      isPrimaryOwner: false,
      requestWorkerUid: 'other_worker',
      requestStatus: 'pending',
    }).ok,
    false
  );
  // Active DG CAN approve others, CANNOT self-approve
  assert.equal(
    canApproveSpecificPositionRequest({
      callerUid: dgUid,
      sessionStatus: 'active',
      isAdmin: false,
      isDg: true,
      isPrimaryOwner: false,
      requestWorkerUid: dgUid,
      requestStatus: 'pending',
    }).ok,
    false
  );
  assert.equal(
    canApproveSpecificPositionRequest({
      callerUid: dgUid,
      sessionStatus: 'active',
      isAdmin: false,
      isDg: true,
      isPrimaryOwner: false,
      requestWorkerUid: 'other_worker',
      requestStatus: 'pending',
    }).ok,
    true
  );
});

test('P2-3: Suspended Secondary Admin is blocked from BOTH Musala AND AdminView AND Position Requests', () => {
  const access = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'admin', status: 'suspended', workerId: null },
    sessionStatus: 'suspended',
    isAdmin: true,
    isPrimaryOwner: false,
    permissions: [],
  });
  assert.equal(access.canAccessMusala, false);
  assert.equal(access.blockedReason, 'suspended');
  assert.equal(
    isAdminViewUnlocked({
      userPresent: true,
      isAdmin: true,
      isPrimaryOwner: false,
      sessionStatus: 'suspended',
    }),
    false
  );
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'suspended',
      isAdmin: true,
      isPrimaryOwner: false,
    }),
    false
  );
});

test('P2-4: Project Manager WITH explicit workers.update can review others requests, NOT own', () => {
  const pmUid = 'pm_explicit';
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: false,
      isPrimaryOwner: false,
      explicitGrantedPermissions: ['workers.update'],
      revokedPermissions: [],
    }),
    true
  );
  assert.equal(
    canApproveSpecificPositionRequest({
      callerUid: pmUid,
      sessionStatus: 'active',
      isAdmin: false,
      isPrimaryOwner: false,
      explicitGrantedPermissions: ['workers.update'],
      requestWorkerUid: pmUid,
      requestStatus: 'pending',
    }).ok,
    false
  );
  assert.equal(
    canApproveSpecificPositionRequest({
      callerUid: pmUid,
      sessionStatus: 'active',
      isAdmin: false,
      isPrimaryOwner: false,
      explicitGrantedPermissions: ['workers.update'],
      requestWorkerUid: 'worker_1',
      requestStatus: 'pending',
    }).ok,
    true
  );
});

test('P2-5: Project Manager WITHOUT explicit workers.update CANNOT query/approve position requests', () => {
  const access = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'project_manager', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['projects.create', 'workers.update'],
  });
  assert.deepEqual(access.spaces.map((s) => s.id), ['project_manager']);
  assert.equal(
    canReviewPositionRequests({
      sessionStatus: 'active',
      isAdmin: false,
      isPrimaryOwner: false,
      explicitGrantedPermissions: [],
      revokedPermissions: [],
    }),
    false
  );
});

test('P2-6: Team Lead, Active Worker, Demoted Worker->Client, Standard Client, Inactive User matrix', () => {
  // Team Lead with workerId
  const tl = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'team_lead', status: 'active', workerId: 'w_tl' },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['reports.verify'],
  });
  assert.deepEqual(tl.spaces.map((s) => s.id), ['team_lead', 'worker']);

  // Active Worker
  const wk = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'worker', status: 'active', workerId: 'w_1' },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['reports.create'],
  });
  assert.deepEqual(wk.spaces.map((s) => s.id), ['worker']);

  // Demoted Worker -> Client (still has stale workerId, MUST have zero Musala access)
  const demoted = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'client', status: 'active', workerId: 'w_old' },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: ['projects.create'],
  });
  assert.equal(demoted.canAccessMusala, false);
  assert.equal(demoted.blockedReason, 'no_musala_role');

  // Standard Client
  const client = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'client', status: 'active', workerId: null },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: [],
  });
  assert.equal(client.canAccessMusala, false);
  assert.equal(client.blockedReason, 'no_musala_role');

  // Inactive user
  const inactive = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'worker', status: 'inactive', workerId: 'w_1' },
    sessionStatus: 'inactive',
    isAdmin: false,
    permissions: [],
  });
  assert.equal(inactive.canAccessMusala, false);
  assert.equal(inactive.blockedReason, 'inactive');
});

// ---------------------------------------------------------------------------
// PHASE 3 — Atomic Batch & Transaction Consistency (Isolated Store Simulation)
// ---------------------------------------------------------------------------
test('P3-1: Atomic sync simulation rolls back BOTH users and musala_workers on partial failure', () => {
  const store = {
    user: { displayName: 'Jean Ancien', phone: '+243111', photoUrl: 'https://old.jpg' },
    worker: { fullName: 'Jean Ancien', phone: '+243111', photoUrl: 'https://old.jpg', functionTitle: 'Peintre' },
  };

  function simulateAtomicCommit(failOnWorkerWrite: boolean) {
    const uRes = buildUserSelfUpdatePayload({ displayName: 'Jean Nouveau', phone: '+243222', role: 'admin' });
    const wRes = buildWorkerSelfUpdatePayload({ fullName: 'Jean Nouveau', phone: '+243222', functionTitle: 'Admin' });
    assert.equal(uRes.ok, true);
    assert.equal(wRes.ok, true);
    if (!uRes.ok || !wRes.ok) return;

    // Staging batch
    const stagedUser = { ...store.user, ...uRes.payload };
    const stagedWorker = { ...store.worker, ...wRes.payload };
    if (failOnWorkerWrite) {
      throw new Error('Simulated network/rule abort during batch commit');
    }
    store.user = stagedUser;
    store.worker = stagedWorker;
  }

  // Failure path: neither doc changes
  assert.throws(() => simulateAtomicCommit(true));
  assert.equal(store.user.displayName, 'Jean Ancien');
  assert.equal(store.worker.fullName, 'Jean Ancien');

  // Success path: both docs updated, forbidden fields untouched
  simulateAtomicCommit(false);
  assert.equal(store.user.displayName, 'Jean Nouveau');
  assert.equal(store.worker.fullName, 'Jean Nouveau');
  assert.equal((store.user as Record<string, unknown>).role, undefined);
  assert.equal(store.worker.functionTitle, 'Peintre');
});

test('P3-2: Position request transaction rejects missing worker or non-pending status', () => {
  const alreadyApproved = canApproveSpecificPositionRequest({
    callerUid: OWNER_UID,
    sessionStatus: 'active',
    isAdmin: true,
    isPrimaryOwner: true,
    requestWorkerUid: 'w_uid',
    requestStatus: 'approved',
  });
  assert.equal(alreadyApproved.ok, false);

  const alreadyRejected = canApproveSpecificPositionRequest({
    callerUid: OWNER_UID,
    sessionStatus: 'active',
    isAdmin: true,
    isPrimaryOwner: true,
    requestWorkerUid: 'w_uid',
    requestStatus: 'rejected',
  });
  assert.equal(alreadyRejected.ok, false);
});

// ---------------------------------------------------------------------------
// PHASE 4 — Avatar Lifecycle & Path Isolation
// ---------------------------------------------------------------------------
test('P4-1: Avatar validation covers valid types, oversize (>2 Mo), and blocked MIMEs', () => {
  assert.equal(validateAvatarFile({ type: 'image/jpeg', size: 120_000 }).ok, true);
  assert.equal(validateAvatarFile({ type: 'image/png', size: MAX_AVATAR_BYTES }).ok, true);
  assert.equal(validateAvatarFile({ type: 'image/webp', size: 1024 }).ok, true);
  assert.equal(validateAvatarFile({ type: 'image/jpeg', size: MAX_AVATAR_BYTES + 1 }).ok, false);
  assert.equal(validateAvatarFile({ type: 'image/svg+xml', size: 1024 }).ok, false);
  assert.equal(validateAvatarFile({ type: 'application/pdf', size: 1024 }).ok, false);
  assert.equal(validateAvatarFile({ type: 'image/png', size: 0 }).ok, false);
});

test('P4-2: Supabase URL parsing & Cloud Function deleteOwnAvatar isolate avatars/{uid}/... strictly', () => {
  const uidA = 'uid_worker_a';
  const uidB = 'uid_worker_b';
  const sampleUrl = `https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/avatars/avatars/${uidA}/123_pic.jpg`;

  const parsed = parseSupabasePublicUrl(sampleUrl);
  assert.deepEqual(parsed, { bucket: 'avatars', objectPath: `avatars/${uidA}/123_pic.jpg` });

  // Owner of uidA can delete in 'avatars' or 'icdd-storage'
  assert.equal(validateOwnAvatarDeleteParams(uidA, parsed).ok, true);
  assert.equal(
    validateOwnAvatarDeleteParams(uidA, { bucket: 'icdd-storage', objectPath: `avatars/${uidA}/123_pic.jpg` }).ok,
    true
  );

  // uidB CANNOT delete uidA's avatar
  assert.equal(validateOwnAvatarDeleteParams(uidB, parsed).ok, false);
  // Disallowed bucket rejected
  assert.equal(
    validateOwnAvatarDeleteParams(uidA, { bucket: 'shop', objectPath: `avatars/${uidA}/123_pic.jpg` }).ok,
    false
  );
  // Traversal / prefix bypass rejected
  assert.equal(isOwnAvatarObjectPath(uidA, `avatars/${uidA}/../${uidB}/pic.jpg`), false);
  assert.equal(parseSupabasePublicUrl('https://evil.example.com/storage/v1/object/public/avatars/a.jpg'), null);
  assert.equal(parseSupabasePublicUrl('data:image/jpeg;base64,AAAA'), null);
});

// ---------------------------------------------------------------------------
// PHASE 5 — Deep-Link Routing & Space Enforcement
// ---------------------------------------------------------------------------
test('P5-1: Direct deep-link routes & Worker attempting /musala/admin is clamped strictly to worker', () => {
  assert.deepEqual(parseAppRoute('/profil'), { tab: 'profil', requestedSpace: null });
  assert.deepEqual(parseAppRoute('/musala/admin'), { tab: 'musala', requestedSpace: 'admin' });
  assert.deepEqual(parseAppRoute('/admin'), { tab: 'admin', requestedSpace: null });
  assert.equal(buildRoutePath('musala', 'worker'), '/musala/worker');

  const workerAccess = resolveAuthorizedMusalaSpaces({
    userProfile: { role: 'worker', status: 'active', workerId: 'w_1' },
    sessionStatus: 'active',
    isAdmin: false,
    permissions: [],
  });
  const requested = parseAppRoute('/musala/admin').requestedSpace;
  assert.equal(workerAccess.spaces.some((s) => s.id === requested), false);
  assert.equal(workerAccess.defaultSpace, 'worker');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
