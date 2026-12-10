/**
 * Firestore Security Rules — Automated Emulator Test Suite (20 Scenarios / 8 Roles)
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
const WORKER_B_UID = 'worker_b_uid';
const WORKER_B_ID = 'w_2';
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
    await seedUser(WORKER_B_UID, 'worker', 'active', WORKER_B_ID);
    await seedUser(SUSPENDED_STAFF_UID, 'project_manager', 'suspended');
    await seedUser(PUBLIC_CLIENT_UID, 'client');

    await setDoc(doc(db, 'musala_workers', WORKER_A_ID), {
      id: WORKER_A_ID,
      userId: WORKER_A_UID,
      professionalId: 'ICDD-W-0001',
      fullName: 'Worker A',
      functionTitle: 'Peintre',
      phone: '+243800000001',
      status: 'active',
    });
    await setDoc(doc(db, 'musala_workers', WORKER_B_ID), {
      id: WORKER_B_ID,
      userId: WORKER_B_UID,
      professionalId: 'ICDD-W-0002',
      fullName: 'Worker B',
      functionTitle: 'Maçon',
      phone: '+243800000002',
      status: 'active',
    });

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
      id: 'ord_1',
      orderCode: 'ICDD-C-2026-001',
      status: 'ready_for_project',
      clientName: 'Client Secret',
      clientPhone: '+243999000111',
      siteLocation: 'Gombe',
      serviceType: 'Rénovation',
      ownerUid: CM_UID,
      receivedDate: '2026-12-01',
      exchangeHistory: [{ date: '2026-12-01', author: 'CM', note: 'Créée' }],
    });

    await setDoc(doc(db, 'musala_projects', 'proj_1'), {
      id: 'proj_1',
      projectCode: 'ICDD-P-2026-001',
      name: 'Projet Gombe 1',
      clientId: 'ord_1',
      status: 'in_progress',
      managerId: PM_UID,
      assignedUids: [PM_UID, LEAD_A_UID, WORKER_A_UID],
      teamIds: ['team_a'],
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

  it('4. Project Manager can ONLY perform one-time conversion on musala_orders (cannot tamper financials or double-convert)', async () => {
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    await assertFails(updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), { clientPhone: '+000', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), { estimatedAmount: 999999, updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), {
        status: 'project_created',
        convertedProjectId: 'proj_1',
        convertedProjectCode: 'ICDD-P-2026-001',
        convertedByUid: PM_UID,
        convertedByName: 'PM 1',
        convertedAt: new Date().toISOString(),
        conversionReason: 'Validé',
        conversionDerogation: false,
        conversionRuleApplied: 'manual_pm_only',
        exchangeHistory: [
          { date: '2026-12-01', author: 'CM', note: 'Créée' },
          { date: '2026-12-09', author: 'PM 1', note: 'Convertie' },
        ],
        updatedAt: serverTimestamp(),
      })
    );
    // Concurrent / duplicate second conversion must be rejected
    await assertFails(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), {
        status: 'project_created',
        convertedProjectId: 'proj_2',
        convertedProjectCode: 'ICDD-P-2026-002',
        convertedByUid: PM_UID,
        convertedByName: 'PM 1',
        conversionReason: 'Double conversion',
        updatedAt: serverTimestamp(),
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

  it('13. Worker can self-update ONLY authorized profile fields on own musala_workers doc', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    await assertSucceeds(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        phone: '+243897000111',
        declaredSpecialty: 'Climatisation split',
        bio: 'Spécialiste froid et électricité résidentielle.',
        skills: ['Froid', 'Électricité'],
        photoStoragePath: `avatars/${WORKER_A_UID}/avatar_1.jpg`,
        updatedAt: serverTimestamp(),
      })
    );
    // Reject cross-user avatar path in photoStoragePath
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        photoStoragePath: `avatars/${WORKER_B_UID}/stolen.jpg`,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('14. Worker CANNOT modify official functionTitle, status, salary, userId, or another worker profile', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        functionTitle: 'Chef d’équipe',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        salary: 5000,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        status: 'inactive',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        userId: WORKER_B_UID,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_B_ID), {
        phone: '+243999999999',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('15. Position change request: Worker submits pending, CANNOT self-approve; Admin approves', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();

    // Worker cannot create an already-approved request
    await assertFails(
      setDoc(doc(workerADb, 'musala_position_requests', 'preq_spoof'), {
        id: 'preq_spoof',
        workerId: WORKER_A_ID,
        workerUid: WORKER_A_UID,
        workerName: 'Worker A',
        workerProfessionalId: 'ICDD-W-0001',
        currentFunctionTitle: 'Peintre',
        requestedFunctionTitle: 'Chef d’équipe',
        reason: 'Tentative d auto-approbation directe.',
        status: 'approved',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Worker submits valid pending request
    await assertSucceeds(
      setDoc(doc(workerADb, 'musala_position_requests', 'preq_valid'), {
        id: 'preq_valid',
        workerId: WORKER_A_ID,
        workerUid: WORKER_A_UID,
        workerName: 'Worker A',
        workerProfessionalId: 'ICDD-W-0001',
        currentFunctionTitle: 'Peintre',
        requestedFunctionTitle: 'Décorateur',
        reason: 'Expérience validée sur 10 chantiers de décoration intérieure.',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Worker CANNOT self-approve
    await assertFails(
      updateDoc(doc(workerADb, 'musala_position_requests', 'preq_valid'), {
        status: 'approved',
        reviewedByUid: WORKER_A_UID,
        updatedAt: serverTimestamp(),
      })
    );

    // Another worker CANNOT read Worker A request
    const workerBDb = testEnv.authenticatedContext(WORKER_B_UID).firestore();
    await assertFails(getDoc(doc(workerBDb, 'musala_position_requests', 'preq_valid')));

    // Primary owner / admin approves
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'musala_position_requests', 'preq_valid'), {
        status: 'approved',
        reviewedByUid: OWNER_UID,
        reviewedByName: 'Propriétaire',
        reviewNote: 'Approuvé suite aux évaluations.',
        reviewedAt: '2026-12-08T10:00:00Z',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('16. Universal users/{uid} profile allows authorized personal updates but blocks role/status escalation', async () => {
    const clientDb = testEnv.authenticatedContext(PUBLIC_CLIENT_UID).firestore();
    await assertSucceeds(
      updateDoc(doc(clientDb, 'users', PUBLIC_CLIENT_UID), {
        displayName: 'Client Nom Mis à Jour',
        phone: '+243897123456',
        preferredContact: 'whatsapp',
        emailNotifications: false,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(clientDb, 'users', PUBLIC_CLIENT_UID), {
        role: 'worker',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(clientDb, 'users', PUBLIC_CLIENT_UID), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(clientDb, 'users', PUBLIC_CLIENT_UID), {
        workerId: WORKER_A_ID,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('17. Suspended user CANNOT self-update profile or re-activate account', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'uid_suspended'), {
        uid: 'uid_suspended',
        email: 'suspended@icdd.company',
        displayName: 'Compte Suspendu',
        role: 'worker',
        status: 'suspended',
        workerId: null,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    });
    const suspDb = testEnv.authenticatedContext('uid_suspended').firestore();
    await assertFails(
      updateDoc(doc(suspDb, 'users', 'uid_suspended'), {
        displayName: 'Tentative modif',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(suspDb, 'users', 'uid_suspended'), {
        status: 'active',
        updatedAt: serverTimestamp(),
      })
    );
  });
  it('18. Demoted former worker (role=client) CANNOT self-update old musala_workers doc', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'uid_demoted_worker'), {
        uid: 'uid_demoted_worker',
        email: 'demoted@icdd.company',
        displayName: 'Ancien Travailleur',
        role: 'client',
        status: 'active',
        workerId: 'w_demoted',
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
      await setDoc(doc(ctx.firestore(), 'musala_workers', 'w_demoted'), {
        id: 'w_demoted',
        userId: 'uid_demoted_worker',
        fullName: 'Ancien Travailleur',
        phone: '+243800000001',
        functionTitle: 'Peintre',
        status: 'active',
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    });
    const demotedDb = testEnv.authenticatedContext('uid_demoted_worker').firestore();
    await assertFails(
      updateDoc(doc(demotedDb, 'musala_workers', 'w_demoted'), {
        phone: '+243899999999',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('19. Secondary admin with users/{uid}.status == suspended loses isAdmin() privileges', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', SECONDARY_ADMIN_UID), {
        uid: SECONDARY_ADMIN_UID,
        email: 'sec@icdd.company',
        displayName: 'Admin Secondaire Suspendu',
        role: 'admin',
        status: 'suspended',
        workerId: null,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    });
    const suspSecAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    await assertFails(getDoc(doc(suspSecAdminDb, 'musala_orders', 'ord_1')));
  });

  it('20. Secondary admin CANNOT self-approve own musala_position_requests document', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', SECONDARY_ADMIN_UID), {
        uid: SECONDARY_ADMIN_UID,
        email: 'sec@icdd.company',
        displayName: 'Admin Secondaire Actif',
        role: 'admin',
        status: 'active',
        workerId: 'w_sec_admin',
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
      await setDoc(doc(ctx.firestore(), 'musala_position_requests', 'preq_sec_self'), {
        id: 'preq_sec_self',
        workerId: 'w_sec_admin',
        workerUid: SECONDARY_ADMIN_UID,
        workerName: 'Admin Secondaire Actif',
        workerProfessionalId: 'ICDD-W-0099',
        currentFunctionTitle: 'Coordinateur',
        requestedFunctionTitle: 'Directeur Technique',
        reason: 'Tentative d auto-approbation par un administrateur secondaire.',
        status: 'pending',
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    });
    const secAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();

    await assertFails(
      updateDoc(doc(secAdminDb, 'musala_position_requests', 'preq_sec_self'), {
        status: 'approved',
        reviewedByUid: SECONDARY_ADMIN_UID,
        reviewedByName: 'Admin Secondaire Actif',
        reviewNote: 'Auto-validé',
        reviewedAt: '2026-12-08T12:00:00Z',
        updatedAt: serverTimestamp(),
      })
    );

    // Primary Owner can still process it
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'musala_position_requests', 'preq_sec_self'), {
        status: 'rejected',
        reviewedByUid: OWNER_UID,
        reviewedByName: 'Propriétaire',
        reviewNote: 'Refusé par la direction.',
        reviewedAt: '2026-12-08T12:05:00Z',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('21. Hardened musala_orders rejects arbitrary shadow fields and unauthorized financial tampering', async () => {
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    // Reject create with unallowlisted shadow field
    await assertFails(
      setDoc(doc(cmDb, 'musala_orders', 'ord_shadow'), {
        id: 'ord_shadow',
        orderCode: 'ICDD-C-2026-099',
        clientName: 'Client Test',
        clientPhone: '+243800000100',
        siteLocation: 'Ngaliema',
        serviceType: 'Peinture',
        status: 'new_request',
        ownerUid: CM_UID,
        receivedDate: '2026-12-09',
        evilBypassField: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    // Valid CM order create succeeds
    await assertSucceeds(
      setDoc(doc(cmDb, 'musala_orders', 'ord_valid'), {
        id: 'ord_valid',
        orderCode: 'ICDD-C-2026-101',
        clientName: 'Client Valide',
        clientPhone: '+243800000101',
        siteLocation: 'Ngaliema',
        serviceType: 'Peinture',
        status: 'new_request',
        ownerUid: CM_UID,
        receivedDate: '2026-12-09',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('22. Progress report create enforces valid existing projectId, assigned membership, and blocks forged UIDs', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const workerBDb = testEnv.authenticatedContext(WORKER_B_UID).firestore();

    // Nonexistent projectId rejected
    await assertFails(
      setDoc(doc(workerADb, 'musala_progress_reports', 'rep_bad_proj'), {
        id: 'rep_bad_proj',
        projectId: 'proj_nonexistent',
        workerUid: WORKER_A_UID,
        text: 'Rapport fictif',
        progressPercentage: 20,
        status: 'pending',
        submittedAt: serverTimestamp(),
      })
    );

    // Unassigned worker B rejected on proj_1
    await assertFails(
      setDoc(doc(workerBDb, 'musala_progress_reports', 'rep_unassigned'), {
        id: 'rep_unassigned',
        projectId: 'proj_1',
        workerUid: WORKER_B_UID,
        text: 'Tentative intrusion',
        progressPercentage: 10,
        status: 'pending',
        submittedAt: serverTimestamp(),
      })
    );

    // Assigned worker A succeeds on proj_1 + mission asg_in_progress
    await assertSucceeds(
      setDoc(doc(workerADb, 'musala_progress_reports', 'rep_valid_a'), {
        id: 'rep_valid_a',
        projectId: 'proj_1',
        missionId: 'asg_in_progress',
        workerUid: WORKER_A_UID,
        teamLeadUid: LEAD_A_UID,
        text: 'Enduit murs terminé à 60%',
        progressPercentage: 60,
        status: 'pending',
        submittedAt: serverTimestamp(),
      })
    );
  });

  it('23. Decision D1 musala_constats isolates visits per assigned technician and blocks musala_orders access', async () => {
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const workerBDb = testEnv.authenticatedContext(WORKER_B_UID).firestore();

    // CM proposes constat (valid Mardi)
    await assertSucceeds(
      setDoc(doc(cmDb, 'musala_constats', 'cst_1'), {
        id: 'cst_1',
        constatCode: 'ICDD-V-2026-001',
        orderId: 'ord_1',
        orderCode: 'ICDD-C-2026-001',
        siteLocation: 'Gombe',
        serviceType: 'Rénovation',
        category: 'Salon',
        technicalBrief: 'Mesures murs salon',
        proposedDate: '2026-12-08',
        dayLabel: 'Mardi',
        timeSlot: '10:00',
        proposedByUid: CM_UID,
        proposedByName: 'CM 1',
        status: 'proposed',
        assignmentHistory: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // PM assigns Worker A
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_constats', 'cst_1'), {
        assignedWorkerId: WORKER_A_ID,
        assignedWorkerProfessionalId: 'ICDD-W-0001',
        assignedWorkerUid: WORKER_A_UID,
        assignedWorkerName: 'Worker A',
        assignedByUid: PM_UID,
        assignedByName: 'PM 1',
        assignedAt: '2026-12-08T08:00:00Z',
        status: 'assigned',
        updatedAt: serverTimestamp(),
      })
    );

    // Worker A reads own constat & submits report, CANNOT read musala_orders
    await assertSucceeds(getDoc(doc(workerADb, 'musala_constats', 'cst_1')));
    await assertFails(getDoc(doc(workerADb, 'musala_orders', 'ord_1')));
    await assertFails(getDoc(doc(workerBDb, 'musala_constats', 'cst_1')));

    await assertSucceeds(
      updateDoc(doc(workerADb, 'musala_constats', 'cst_1'), {
        measurements: '12m x 4m',
        observations: 'Mur sain',
        status: 'completed',
        completedAt: '2026-12-08T11:00:00Z',
        completedByUid: WORKER_A_UID,
        updatedAt: serverTimestamp(),
      })
    );

    // PM validates completed constat
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_constats', 'cst_1'), {
        status: 'validated',
        validatedByUid: PM_UID,
        validatedByName: 'PM 1',
        validatedAt: '2026-12-08T14:00:00Z',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('24. musala_staff_directory is readable by Admin/PM ONLY and strictly rejects PII fields', async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();

    // Admin cannot store PII email inside musala_staff_directory
    await assertFails(
      setDoc(doc(ownerDb, 'musala_staff_directory', LEAD_A_UID), {
        uid: LEAD_A_UID,
        displayName: 'Lead A',
        role: 'team_lead',
        status: 'active',
        workerId: null,
        email: 'pii@leak.com',
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(ownerDb, 'musala_staff_directory', LEAD_A_UID), {
        uid: LEAD_A_UID,
        displayName: 'Lead A',
        role: 'team_lead',
        status: 'active',
        workerId: null,
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(getDoc(doc(pmDb, 'musala_staff_directory', LEAD_A_UID)));
    await assertFails(getDoc(doc(workerADb, 'musala_staff_directory', LEAD_A_UID)));
  });
});
