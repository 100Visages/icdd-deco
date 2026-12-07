/**
 * Firestore Security Rules — Automated Emulator Test Suite (12 Scenarios / 8 Roles)
 *
 * IMPORTANT:
 * - Aligned strictly with exact collection & field names in `firestore.rules`.
 * - Requires Java 11+ and `firebase-tools` (`firebase emulators:exec`).
 * - NOT executed inside the AI Studio container because no Java runtime is installed.
 *
 * Run locally:
 *   npm i -D @firebase/rules-unit-testing vitest
 *   firebase emulators:exec --only firestore "npx vitest run tests/firestore.rules.test.ts"
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'icdd-musala-rules-test';
const OWNER_UID = 'YBucWrahPPeh39nqcEaBd1ipVic2';
const SECONDARY_ADMIN_UID = 'sec_admin_1';
const SUSPENDED_ADMIN_UID = 'sec_admin_suspended';
const SUSPENDED_STAFF_UID = 'staff_suspended_1';
const PM_UID = 'pm_user_1';
const CM_UID = 'cm_user_1';
const LEAD_A_UID = 'lead_a_uid';
const LEAD_B_UID = 'lead_b_uid';
const WORKER_A_UID = 'worker_a_uid';
const WORKER_A_ID = 'w_1';
const PUBLIC_CLIENT_UID = 'client_user_1';

const VALID_TOKEN_HASH = 'a'.repeat(64);
const EXPIRED_TOKEN_HASH = 'b'.repeat(64);

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();

    await setDoc(doc(db, 'admins', OWNER_UID), {
      uid: OWNER_UID,
      email: 'charlysalamau@gmail.com',
      role: 'owner',
      active: true,
      updatedAt: now,
    });
    await setDoc(doc(db, 'admins', SECONDARY_ADMIN_UID), {
      uid: SECONDARY_ADMIN_UID,
      email: 'admin2@icdd.company',
      role: 'admin',
      active: true,
      updatedAt: now,
    });
    await setDoc(doc(db, 'admins', SUSPENDED_ADMIN_UID), {
      uid: SUSPENDED_ADMIN_UID,
      email: 'old@icdd.company',
      role: 'admin',
      active: false,
      updatedAt: now,
    });

    const seedUser = (uid: string, role: string, status = 'active', workerId: string | null = null) =>
      setDoc(doc(db, 'users', uid), {
        uid,
        email: `${uid}@icdd.company`,
        displayName: uid,
        role,
        status,
        workerId,
        createdAt: now,
        updatedAt: now,
      });

    await seedUser(PM_UID, 'project_manager');
    await seedUser(CM_UID, 'customer_manager');
    await seedUser(LEAD_A_UID, 'team_lead');
    await seedUser(LEAD_B_UID, 'team_lead');
    await seedUser(WORKER_A_UID, 'worker', 'active', WORKER_A_ID);
    await seedUser(SUSPENDED_STAFF_UID, 'project_manager', 'suspended');
    await seedUser(PUBLIC_CLIENT_UID, 'client');

    await setDoc(doc(db, 'musala_teams', 'team_a'), {
      id: 'team_a',
      teamCode: 'ICDD-T-001',
      name: 'Équipe A',
      type: 'permanent',
      status: 'active',
      leadId: LEAD_A_UID,
      leadUid: LEAD_A_UID,
      leadName: 'Lead A',
      memberIds: [WORKER_A_ID],
    });
    await setDoc(doc(db, 'musala_teams', 'team_b'), {
      id: 'team_b',
      teamCode: 'ICDD-T-002',
      name: 'Équipe B',
      type: 'temporary',
      status: 'active',
      leadId: LEAD_B_UID,
      leadUid: LEAD_B_UID,
      leadName: 'Lead B',
      memberIds: ['w_other'],
    });

    await setDoc(doc(db, 'musala_orders', 'ord_1'), {
      orderCode: 'ICDD-C-2026-001',
      status: 'ready_for_project',
      clientName: 'Client Secret',
      clientPhone: '+243999000111',
    });

    await setDoc(doc(db, 'musala_assignments', 'asg_validated'), {
      orderId: 'ord_1',
      projectId: 'proj_1',
      workerId: WORKER_A_ID,
      userId: WORKER_A_UID,
      teamLeadUid: LEAD_A_UID,
      status: 'validated',
    });
    await setDoc(doc(db, 'musala_assignments', 'asg_in_progress'), {
      orderId: 'ord_1',
      projectId: 'proj_1',
      workerId: WORKER_A_ID,
      userId: WORKER_A_UID,
      teamLeadUid: LEAD_A_UID,
      status: 'in_progress',
    });

    await setDoc(doc(db, 'musala_tasks', 'task_a'), {
      projectId: 'proj_1',
      title: 'Peinture salon',
      teamLeadUid: LEAD_A_UID,
      assigneeUid: WORKER_A_UID,
      status: 'in_progress',
    });

    await setDoc(doc(db, 'musala_progress_reports', 'rep_a'), {
      projectId: 'proj_1',
      missionId: 'asg_in_progress',
      workerUid: WORKER_A_UID,
      teamLeadUid: LEAD_A_UID,
      status: 'pending',
      text: 'Avancement 40%',
      progressPercentage: 40,
    });

    await setDoc(doc(db, 'musala_client_access', VALID_TOKEN_HASH), {
      active: true,
      orderId: 'ord_1',
      projectId: 'proj_1',
      expiresAtTs: Timestamp.fromMillis(Date.now() + 86_400_000),
    });
    await setDoc(doc(db, 'musala_client_access', EXPIRED_TOKEN_HASH), {
      active: true,
      orderId: 'ord_1',
      projectId: 'proj_1',
      expiresAtTs: Timestamp.fromMillis(Date.now() - 86_400_000),
    });
    await setDoc(doc(db, 'musala_client_views', VALID_TOKEN_HASH), {
      active: true,
      orderId: 'ord_1',
      projectId: 'proj_1',
      expiresAtTs: Timestamp.fromMillis(Date.now() + 86_400_000),
    });
    await setDoc(doc(db, 'musala_client_views', EXPIRED_TOKEN_HASH), {
      active: true,
      orderId: 'ord_1',
      projectId: 'proj_1',
      expiresAtTs: Timestamp.fromMillis(Date.now() - 86_400_000),
    });

    await setDoc(doc(db, 'app_settings', 'musala_config'), {
      orgName: 'ICDD.company',
    });
  });
});

describe('ICDD + Musala Firestore Security Rules (12 Scenarios)', () => {
  it('1. Primary owner can manage secondary admins & musala_config', async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
    await assertSucceeds(
      setDoc(doc(ownerDb, 'admins', 'new_admin'), {
        uid: 'new_admin',
        email: 'new@icdd.company',
        role: 'admin',
        active: true,
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'app_settings', 'musala_config'), { orgName: 'ICDD SARL' })
    );
  });

  it('2. Secondary admin CANNOT self-promote, demote owner, or edit musala_config / user_permissions', async () => {
    const adminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    await assertFails(
      updateDoc(doc(adminDb, 'admins', SECONDARY_ADMIN_UID), { role: 'owner', updatedAt: serverTimestamp() })
    );
    await assertFails(deleteDoc(doc(adminDb, 'admins', OWNER_UID)));
    await assertFails(updateDoc(doc(adminDb, 'app_settings', 'musala_config'), { orgName: 'Hacked' }));
    await assertFails(
      setDoc(doc(adminDb, 'musala_user_permissions', PM_UID), {
        uid: PM_UID,
        granted: ['orders.update'],
        revoked: [],
        updatedBy: SECONDARY_ADMIN_UID,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('3. Suspended admin and suspended staff lose all privileged access immediately', async () => {
    const suspAdminDb = testEnv.authenticatedContext(SUSPENDED_ADMIN_UID).firestore();
    const suspStaffDb = testEnv.authenticatedContext(SUSPENDED_STAFF_UID).firestore();
    await assertFails(getDoc(doc(suspAdminDb, 'musala_orders', 'ord_1')));
    await assertFails(getDoc(doc(suspStaffDb, 'musala_orders', 'ord_1')));
  });

  it('4. Project Manager can ONLY update the 8 conversion fields on musala_orders', async () => {
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    await assertFails(updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), { clientPhone: '+000' }));
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), {
        status: 'project_created',
        convertedProjectId: 'proj_1',
        convertedProjectCode: 'ICDD-P-2026-001',
        convertedByUid: PM_UID,
        convertedByName: 'PM 1',
        convertedAt: new Date().toISOString(),
        conversionReason: 'Validé',
        updatedAt: new Date().toISOString(),
      })
    );
  });

  it('5. Team Lead isolation on tasks and progress reports (Lead A allowed, Lead B denied)', async () => {
    const leadADb = testEnv.authenticatedContext(LEAD_A_UID).firestore();
    const leadBDb = testEnv.authenticatedContext(LEAD_B_UID).firestore();

    await assertSucceeds(getDoc(doc(leadADb, 'musala_progress_reports', 'rep_a')));
    await assertFails(getDoc(doc(leadBDb, 'musala_progress_reports', 'rep_a')));
    await assertFails(
      getDocs(query(collection(leadBDb, 'musala_progress_reports'), where('teamLeadUid', '==', LEAD_A_UID)))
    );

    await assertSucceeds(
      updateDoc(doc(leadADb, 'musala_tasks', 'task_a'), {
        status: 'pending_validation',
        updatedAt: new Date().toISOString(),
      })
    );
    await assertFails(
      updateDoc(doc(leadBDb, 'musala_tasks', 'task_a'), {
        status: 'pending_validation',
        updatedAt: new Date().toISOString(),
      })
    );
  });

  it('6. Public unauthenticated client cannot list views/access, and expired token is rejected server-side', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(anonDb, 'musala_client_views')));
    await assertFails(getDocs(collection(anonDb, 'musala_client_access')));
    await assertSucceeds(getDoc(doc(anonDb, 'musala_client_views', VALID_TOKEN_HASH)));
    await assertFails(getDoc(doc(anonDb, 'musala_client_views', EXPIRED_TOKEN_HASH)));
    await assertFails(getDoc(doc(anonDb, 'musala_client_access', EXPIRED_TOKEN_HASH)));
  });

  it('7. Strict AFTER_MISSION review creation enforced server-side on musala_worker_reviews', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    const ratings = { overall: 5, quality: 5, professionalism: 5, punctuality: 5, communication: 5, compliance: 5 };

    await assertFails(
      setDoc(doc(anonDb, 'musala_worker_reviews', `asg_in_progress_${WORKER_A_ID}`), {
        id: `asg_in_progress_${WORKER_A_ID}`,
        reviewType: 'client',
        orderId: 'ord_1',
        missionId: 'asg_in_progress',
        workerId: WORKER_A_ID,
        accessTokenHash: VALID_TOKEN_HASH,
        ratings,
        moderationStatus: 'visible',
        createdAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(anonDb, 'musala_worker_reviews', `asg_validated_${WORKER_A_ID}`), {
        id: `asg_validated_${WORKER_A_ID}`,
        reviewType: 'client',
        orderId: 'ord_1',
        missionId: 'asg_validated',
        workerId: WORKER_A_ID,
        accessTokenHash: VALID_TOKEN_HASH,
        ratings,
        comment: 'Travail impeccable',
        moderationStatus: 'visible',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('8. Activity logs reject forged actorRole and cannot be updated or deleted', async () => {
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    await assertFails(
      setDoc(doc(cmDb, 'musala_activity_logs', 'log_forged'), {
        id: 'log_forged',
        actorId: CM_UID,
        actorName: 'CM',
        actorRole: 'owner',
        action: 'FAKE',
        resourceType: 'musala_orders',
        resourceId: 'ord_1',
        details: 'spoof',
        createdAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(cmDb, 'musala_activity_logs', 'log_ok'), {
        id: 'log_ok',
        actorId: CM_UID,
        actorName: 'CM',
        actorRole: 'customer_manager',
        action: 'order.create',
        resourceType: 'musala_orders',
        resourceId: 'ord_1',
        details: 'ok',
        createdAt: serverTimestamp(),
      })
    );
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
    await assertFails(updateDoc(doc(ownerDb, 'musala_activity_logs', 'log_ok'), { details: 'tampered' }));
    await assertFails(deleteDoc(doc(ownerDb, 'musala_activity_logs', 'log_ok')));
  });

  it('9. Regular client account cannot read internal Musala data', async () => {
    const clientDb = testEnv.authenticatedContext(PUBLIC_CLIENT_UID).firestore();
    await assertFails(getDoc(doc(clientDb, 'musala_orders', 'ord_1')));
    await assertFails(getDoc(doc(clientDb, 'musala_tasks', 'task_a')));
  });

  it('10. Team Lead CANNOT inject a task into another Team Lead perimeter or self-approve on create', async () => {
    const leadADb = testEnv.authenticatedContext(LEAD_A_UID).firestore();
    await assertFails(
      setDoc(doc(leadADb, 'musala_tasks', 'task_injected'), {
        title: 'Injected',
        teamLeadUid: LEAD_B_UID,
        status: 'pending',
      })
    );
    await assertFails(
      setDoc(doc(leadADb, 'musala_tasks', 'task_self_approved'), {
        title: 'Auto approved',
        teamLeadUid: LEAD_A_UID,
        status: 'approved',
      })
    );
    await assertSucceeds(
      setDoc(doc(leadADb, 'musala_tasks', 'task_valid'), {
        title: 'Valid',
        teamLeadUid: LEAD_A_UID,
        status: 'pending',
      })
    );
  });

  it('11. Strict musala_teams isolation for Team Lead and Worker', async () => {
    const leadADb = testEnv.authenticatedContext(LEAD_A_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    await assertSucceeds(getDoc(doc(leadADb, 'musala_teams', 'team_a')));
    await assertFails(getDoc(doc(leadADb, 'musala_teams', 'team_b')));
    await assertSucceeds(getDoc(doc(workerADb, 'musala_teams', 'team_a')));
    await assertFails(getDoc(doc(workerADb, 'musala_teams', 'team_b')));
  });

  it('12. Worker report resubmission CANNOT hijack teamLeadUid or tamper with verifier fields', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    await assertFails(
      updateDoc(doc(workerADb, 'musala_progress_reports', 'rep_a'), {
        teamLeadUid: LEAD_B_UID,
        status: 'pending',
      })
    );
    await assertSucceeds(
      updateDoc(doc(workerADb, 'musala_progress_reports', 'rep_a'), {
        text: 'Avancement corrigé 55%',
        progressPercentage: 55,
        status: 'pending',
      })
    );
  });
});
