/**
 * Firestore Security Rules — Automated Emulator Test Suite (28 Scenarios / 8 Roles)
 *
 * IMPORTANT:
 * - Aligned strictly with exact collection & field names in `firestore.rules`.
 * - Requires Java 21+ and `firebase-tools` (`firebase emulators:exec`).
 *
 * Run locally:
 *   npx firebase emulators:exec --only firestore --project icdd-musala-rules-test "npx vitest run tests/firestore.rules.test.ts"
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
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'icdd-musala-rules-test';
const OWNER_UID = 'YBucWrahPPeh39nqcEaBd1ipVic2';
const DG_ADMIN_UID = 'dg_admin_1';
const DG_USER_UID = 'dg_user_1';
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
    await setDoc(doc(db, 'admins', DG_ADMIN_UID), {
      uid: DG_ADMIN_UID,
      email: 'dg@icdd.company',
      role: 'dg',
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

    await seedUser(DG_USER_UID, 'dg');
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

    for (const extraOrdId of ['ord_d2_owner', 'ord_d2_dg1', 'ord_d2_dg2', 'ord_d2_pm', 'ord_d2_sec']) {
      await setDoc(doc(db, 'musala_orders', extraOrdId), {
        id: extraOrdId,
        orderCode: `ICDD-C-2026-${extraOrdId.toUpperCase()}`,
        status: 'quote_accepted',
        clientName: 'Client D2 Test',
        clientPhone: '+243999000222',
        siteLocation: 'Ngaliema',
        serviceType: 'Finitions',
        ownerUid: CM_UID,
        receivedDate: '2026-12-05',
        acceptedAmount: 10000,
        depositAmount: 2000,
        depositPaid: false,
        quoteAccepted: true,
        constatValidated: true,
        exchangeHistory: [{ date: '2026-12-05', author: 'CM', note: 'Devis accepté' }],
      });
    }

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

describe('ICDD + Musala Firestore Security Rules (32 Scenarios)', () => {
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

  it('25. Decision D3: CM can record payments on musala_orders, while PM CANNOT alter financial fields', async () => {
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();

    // PM has read visibility on orders for execution planning, but CANNOT modify payment/quote financials
    await assertSucceeds(getDoc(doc(pmDb, 'musala_orders', 'ord_1')));
    await assertFails(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), {
        depositAmount: 5000,
        depositPaid: true,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), {
        paymentHistory: [{ id: 'p_spoof', date: '2026-12-10', amount: 5000, currency: 'USD', method: 'cash' }],
        updatedAt: serverTimestamp(),
      })
    );
    // PM CANNOT smuggle financial fields inside a conversion payload
    await assertFails(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_1'), {
        status: 'project_created',
        convertedProjectId: 'proj_smuggle',
        convertedProjectCode: 'ICDD-P-2026-999',
        convertedByUid: PM_UID,
        depositAmount: 999999,
        updatedAt: serverTimestamp(),
      })
    );

    // CM can record payments, acceptedAmount, depositRequiredPercent, and exchangeHistory
    await assertSucceeds(
      updateDoc(doc(cmDb, 'musala_orders', 'ord_1'), {
        acceptedAmount: 10000,
        depositRequiredPercent: 50,
        depositAmount: 5000,
        depositPaid: true,
        paymentHistory: [{ id: 'pay_cm_1', date: '2026-12-10', amount: 5000, currency: 'USD', method: 'bank' }],
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('26. Financial & order protection: Worker, Team Lead, and Client CANNOT read or write musala_orders', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const leadADb = testEnv.authenticatedContext(LEAD_A_UID).firestore();
    const clientDb = testEnv.authenticatedContext(PUBLIC_CLIENT_UID).firestore();

    await assertFails(getDoc(doc(workerADb, 'musala_orders', 'ord_1')));
    await assertFails(getDocs(collection(workerADb, 'musala_orders')));
    await assertFails(getDoc(doc(leadADb, 'musala_orders', 'ord_1')));
    await assertFails(getDocs(collection(leadADb, 'musala_orders')));
    await assertFails(getDoc(doc(clientDb, 'musala_orders', 'ord_1')));
    await assertFails(
      setDoc(doc(workerADb, 'musala_orders', 'ord_worker_forged'), {
        id: 'ord_worker_forged',
        orderCode: 'ICDD-C-2026-999',
        clientName: 'Forged',
        clientPhone: '+243000000000',
        siteLocation: 'Gombe',
        serviceType: 'Peinture',
        status: 'new_request',
        ownerUid: WORKER_A_UID,
        receivedDate: '2026-12-10',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('27. Projects & missions isolation: assigned Worker A reads own project/mission, unassigned Worker B denied, Worker A cannot self-assign', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const workerBDb = testEnv.authenticatedContext(WORKER_B_UID).firestore();

    await assertSucceeds(getDoc(doc(workerADb, 'musala_projects', 'proj_1')));
    await assertFails(getDoc(doc(workerBDb, 'musala_projects', 'proj_1')));

    await assertSucceeds(getDoc(doc(workerADb, 'musala_assignments', 'asg_in_progress')));
    await assertFails(getDoc(doc(workerBDb, 'musala_assignments', 'asg_in_progress')));

    // Worker cannot self-create an assignment
    await assertFails(
      setDoc(doc(workerADb, 'musala_assignments', 'asg_self'), {
        orderId: 'ord_1',
        projectId: 'proj_1',
        workerId: WORKER_A_ID,
        userId: WORKER_A_UID,
        teamLeadUid: LEAD_A_UID,
        status: 'in_progress',
      })
    );
  });

  it('28. Decision D2 threshold configuration in app_settings/musala_config is Owner-write only and staff-readable', async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
    const secAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();

    await assertSucceeds(
      updateDoc(doc(ownerDb, 'app_settings', 'musala_config'), {
        orderToProjectRule: 'deposit_required_manual',
        defaultDepositPercent: 50,
      })
    );
    await assertFails(
      updateDoc(doc(secAdminDb, 'app_settings', 'musala_config'), {
        defaultDepositPercent: 10,
      })
    );
    await assertFails(
      updateDoc(doc(pmDb, 'app_settings', 'musala_config'), {
        defaultDepositPercent: 0,
      })
    );
    await assertFails(
      updateDoc(doc(cmDb, 'app_settings', 'musala_config'), {
        defaultDepositPercent: 0,
      })
    );
    await assertSucceeds(getDoc(doc(pmDb, 'app_settings', 'musala_config')));
    await assertSucceeds(getDoc(doc(cmDb, 'app_settings', 'musala_config')));
    await assertSucceeds(getDoc(doc(workerADb, 'app_settings', 'musala_config')));
  });

  it('29. Master 8.2 Decision D2 (Positive): OWNER, DG (/admins & /users), and PM CAN authorize traced D2 derogation', async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
    const dgAdminDb = testEnv.authenticatedContext(DG_ADMIN_UID).firestore();
    const dgUserDb = testEnv.authenticatedContext(DG_USER_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();

    const makeD2Patch = (uid: string, name: string, projId: string) => ({
      status: 'project_created',
      convertedProjectId: projId,
      convertedProjectCode: `ICDD-P-${projId.toUpperCase()}`,
      convertedByUid: uid,
      convertedByName: name,
      convertedAt: '2026-12-10T12:00:00.000Z',
      conversionReason: 'Dérogation officielle direction avec engagement écrit client.',
      conversionDerogation: true,
      conversionRuleApplied: 'deposit_required_manual',
      conversionRequiredDepositPercent: 50,
      conversionRequiredDepositAmount: 5000,
      conversionRecordedPaymentTotal: 2000,
      exchangeHistory: [
        { date: '2026-12-05', author: 'CM', note: 'Devis accepté' },
        { date: '2026-12-10', author: name, note: 'Dérogation D2 validée' },
      ],
      updatedAt: serverTimestamp(),
    });

    await assertSucceeds(updateDoc(doc(ownerDb, 'musala_orders', 'ord_d2_owner'), makeD2Patch(OWNER_UID, 'Propriétaire', 'proj_d2_owner')));
    await assertSucceeds(updateDoc(doc(dgAdminDb, 'musala_orders', 'ord_d2_dg1'), makeD2Patch(DG_ADMIN_UID, 'DG Admin', 'proj_d2_dg1')));
    await assertSucceeds(updateDoc(doc(dgUserDb, 'musala_orders', 'ord_d2_dg2'), makeD2Patch(DG_USER_UID, 'DG User', 'proj_d2_dg2')));
    await assertSucceeds(updateDoc(doc(pmDb, 'musala_orders', 'ord_d2_pm'), makeD2Patch(PM_UID, 'Project Manager', 'proj_d2_pm')));
  });

  it('30. Master 8.2 Decision D2 (Negative): Secondary technical Admin, CM (even with projects.create), Team Lead & Worker CANNOT authorize D2 derogation or escalate to DG', async () => {
    const secAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    const leadADb = testEnv.authenticatedContext(LEAD_A_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();

    // Seed technical admin user profile and CM granular override (projects.create + orders.financials) to prove neither grants D2!
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, 'users', SECONDARY_ADMIN_UID), {
        uid: SECONDARY_ADMIN_UID,
        email: 'admin2@icdd.company',
        displayName: 'Admin Technique',
        role: 'admin',
        status: 'active',
        workerId: null,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'musala_user_permissions', CM_UID), {
        uid: CM_UID,
        granted: ['projects.create', 'orders.update', 'orders.financials'],
        revoked: [],
        updatedBy: OWNER_UID,
        updatedAt: now,
      });
    });

    for (const [uid, label, db] of [
      [SECONDARY_ADMIN_UID, 'Admin Technique', secAdminDb],
      [CM_UID, 'Responsable Client', cmDb],
      [LEAD_A_UID, 'Chef Equipe', leadADb],
      [WORKER_A_UID, 'Travailleur', workerADb],
    ] as const) {
      await assertFails(
        updateDoc(doc(db, 'musala_orders', 'ord_d2_sec'), {
          status: 'project_created',
          convertedProjectId: 'proj_d2_blocked',
          convertedProjectCode: 'ICDD-P-BLOCKED',
          convertedByUid: uid,
          convertedByName: label,
          convertedAt: '2026-12-10T12:00:00.000Z',
          conversionReason: 'Tentative de dérogation financière non autorisée par rôle.',
          conversionDerogation: true,
          conversionRuleApplied: 'deposit_required_manual',
          conversionRequiredDepositPercent: 50,
          conversionRequiredDepositAmount: 5000,
          conversionRecordedPaymentTotal: 2000,
          exchangeHistory: [
            { date: '2026-12-05', author: 'CM', note: 'Devis accepté' },
            { date: '2026-12-10', author: label, note: 'Tentative D2' },
          ],
          updatedAt: serverTimestamp(),
        })
      );
    }

    // Secondary technical admin CANNOT escalate another user (or self-create user) to 'dg'
    await assertFails(
      updateDoc(doc(secAdminDb, 'users', PM_UID), {
        displayName: 'Promu DG',
        role: 'dg',
        status: 'active',
        workerId: null,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('31. Master 8.2 Decision D2 (Traceability & Immutability): Rejects short reason, spoofed author, missing threshold/payment, and post-conversion tampering', async () => {
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();

    // Short reason (< 10 chars) rejected
    await assertFails(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_d2_pm'), {
        status: 'project_created',
        convertedProjectId: 'proj_d2_bad1',
        convertedProjectCode: 'ICDD-P-BAD1',
        convertedByUid: PM_UID,
        convertedByName: 'PM 1',
        convertedAt: '2026-12-10T12:00:00.000Z',
        conversionReason: 'Urgent',
        conversionDerogation: true,
        conversionRuleApplied: 'deposit_required_manual',
        conversionRequiredDepositPercent: 50,
        conversionRequiredDepositAmount: 5000,
        conversionRecordedPaymentTotal: 2000,
        updatedAt: serverTimestamp(),
      })
    );

    // Missing threshold / recorded payment snapshot rejected
    await assertFails(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_d2_pm'), {
        status: 'project_created',
        convertedProjectId: 'proj_d2_bad2',
        convertedProjectCode: 'ICDD-P-BAD2',
        convertedByUid: PM_UID,
        convertedByName: 'PM 1',
        convertedAt: '2026-12-10T12:00:00.000Z',
        conversionReason: 'Motif valide de plus de dix caractères',
        conversionDerogation: true,
        conversionRuleApplied: 'deposit_required_manual',
        updatedAt: serverTimestamp(),
      })
    );

    // Spoofed convertedByUid rejected even for OWNER
    await assertFails(
      updateDoc(doc(ownerDb, 'musala_orders', 'ord_d2_owner'), {
        status: 'project_created',
        convertedProjectId: 'proj_d2_bad3',
        convertedProjectCode: 'ICDD-P-BAD3',
        convertedByUid: PM_UID,
        convertedByName: 'PM Spoof',
        convertedAt: '2026-12-10T12:00:00.000Z',
        conversionReason: 'Motif valide de plus de dix caractères',
        conversionDerogation: true,
        conversionRuleApplied: 'deposit_required_manual',
        conversionRequiredDepositPercent: 50,
        conversionRequiredDepositAmount: 5000,
        conversionRecordedPaymentTotal: 2000,
        updatedAt: serverTimestamp(),
      })
    );

    // Valid PM derogation succeeds, then subsequent tampering with D2 trace or clearing flag is rejected
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_d2_pm'), {
        status: 'project_created',
        convertedProjectId: 'proj_d2_ok',
        convertedProjectCode: 'ICDD-P-D2OK',
        convertedByUid: PM_UID,
        convertedByName: 'PM 1',
        convertedAt: '2026-12-10T12:00:00.000Z',
        conversionReason: 'Autorisation écrite exceptionnelle du client VIP',
        conversionDerogation: true,
        conversionRuleApplied: 'deposit_required_manual',
        conversionRequiredDepositPercent: 50,
        conversionRequiredDepositAmount: 5000,
        conversionRecordedPaymentTotal: 2000,
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(cmDb, 'musala_orders', 'ord_d2_pm'), {
        conversionDerogation: false,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'musala_orders', 'ord_d2_pm'), {
        conversionRecordedPaymentTotal: 5000,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('32. Master 8.2: Technical Admin CAN perform standard non-derogated conversion, and double-conversion fails cleanly', async () => {
    const secAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    await assertSucceeds(
      updateDoc(doc(secAdminDb, 'musala_orders', 'ord_d2_sec'), {
        status: 'project_created',
        convertedProjectId: 'proj_sec_std',
        convertedProjectCode: 'ICDD-P-STD',
        convertedByUid: SECONDARY_ADMIN_UID,
        convertedByName: 'Admin Technique',
        convertedAt: '2026-12-10T12:30:00.000Z',
        conversionReason: 'Conversion standard sans dérogation',
        conversionDerogation: false,
        conversionRuleApplied: 'manual_pm_only',
        conversionRequiredDepositPercent: 50,
        conversionRequiredDepositAmount: 5000,
        conversionRecordedPaymentTotal: 5000,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(secAdminDb, 'musala_orders', 'ord_d2_sec'), {
        convertedProjectId: 'proj_sec_dup',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('33. Master 9 (M9-01/D1): musala_trades CRUD is OWNER-only, DG can approve/archive ONLY, staff can read, non-owners blocked', async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
    const dgUserDb = testEnv.authenticatedContext(DG_USER_UID).firestore();
    const secAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const clientDb = testEnv.authenticatedContext(PUBLIC_CLIENT_UID).firestore();

    const tradePayload = {
      id: 'trade_test',
      code: 'TEST-MET',
      name: 'Métier Test',
      category: 'Technique',
      description: 'Test référentiel',
      associatedSkills: ['Skill 1'],
      status: 'active',
      approvalStatus: 'draft',
      createdByUid: OWNER_UID,
      createdByName: 'Propriétaire',
      updatedByUid: OWNER_UID,
      updatedByName: 'Propriétaire',
      history: [{ date: '2026-12-10', authorUid: OWNER_UID, authorName: 'Owner', authorRole: 'owner', action: 'created' }],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Non-owners (DG, Technical Admin, PM) CANNOT create trades
    await assertFails(setDoc(doc(dgUserDb, 'musala_trades', 'trade_dg_bad'), { ...tradePayload, id: 'trade_dg_bad', createdByUid: DG_USER_UID }));
    await assertFails(setDoc(doc(secAdminDb, 'musala_trades', 'trade_adm_bad'), { ...tradePayload, id: 'trade_adm_bad', createdByUid: SECONDARY_ADMIN_UID }));
    await assertFails(setDoc(doc(pmDb, 'musala_trades', 'trade_pm_bad'), { ...tradePayload, id: 'trade_pm_bad', createdByUid: PM_UID }));

    // OWNER creates trade successfully
    await assertSucceeds(setDoc(doc(ownerDb, 'musala_trades', 'trade_test'), tradePayload));

    // Active staff can read; client cannot read
    await assertSucceeds(getDoc(doc(workerADb, 'musala_trades', 'trade_test')));
    await assertFails(getDoc(doc(clientDb, 'musala_trades', 'trade_test')));

    // DG CANNOT alter trade name/code, but CAN approve approvalStatus -> 'approved'
    await assertFails(
      updateDoc(doc(dgUserDb, 'musala_trades', 'trade_test'), {
        name: 'Renommé par DG',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(dgUserDb, 'musala_trades', 'trade_test'), {
        approvalStatus: 'approved',
        approvedByDgUid: DG_USER_UID,
        approvedByDgName: 'DG User',
        approvedAt: '2026-12-10T12:00:00Z',
        history: [
          { date: '2026-12-10', authorUid: OWNER_UID, authorName: 'Owner', authorRole: 'owner', action: 'created' },
          { date: '2026-12-10', authorUid: DG_USER_UID, authorName: 'DG User', authorRole: 'dg', action: 'approved' },
        ],
        updatedAt: serverTimestamp(),
      })
    );

    // Physical deletion is strictly denied even for OWNER (safe deactivation only)
    await assertFails(deleteDoc(doc(ownerDb, 'musala_trades', 'trade_test')));
  });

  it('34. Master 9 (M9-03): Worker CANNOT forge verifiedSkills, primaryTradeId, or availability on musala_workers; PM/DG CAN validate', async () => {
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();

    // Worker can declare structured skillRecords + skills
    await assertSucceeds(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        skills: ['Peinture', 'Enduit décoratif'],
        skillRecords: [
          {
            skillId: 'sk_enduit',
            skillName: 'Enduit décoratif',
            status: 'documented',
            evidenceNote: 'Attestation chantier',
            declaredAt: '2026-12-10',
          },
        ],
        updatedAt: serverTimestamp(),
      })
    );

    // Worker CANNOT self-validate into verifiedSkills, alter primaryTradeId, or edit availability
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        verifiedSkills: ['Enduit décoratif'],
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        primaryTradeId: 'trade_electricite',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(workerADb, 'musala_workers', WORKER_A_ID), {
        availability: 'available',
        updatedAt: serverTimestamp(),
      })
    );

    // PM CAN validate skillRecords + verifiedSkills + availability
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_workers', WORKER_A_ID), {
        verifiedSkills: ['Enduit décoratif'],
        availability: 'busy',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('35. Master 9 (M9-D2): Secondary Technical Admin can ONLY link userId on musala_workers and CANNOT mutate HR/skills/teams/constats/missions/position_requests', async () => {
    const secAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const dgUserDb = testEnv.authenticatedContext(DG_USER_UID).firestore();

    // Seed pending position request & constat
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, 'musala_position_requests', 'preq_m9_d2'), {
        id: 'preq_m9_d2',
        workerId: WORKER_A_ID,
        workerUid: WORKER_A_UID,
        workerName: 'Worker A',
        workerProfessionalId: 'ICDD-W-0001',
        currentFunctionTitle: 'Peintre',
        requestedFunctionTitle: 'Chef d’équipe',
        reason: 'Vérification séparation admin technique vs DG.',
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'musala_constats', 'cst_m9_d2'), {
        id: 'cst_m9_d2',
        constatCode: 'ICDD-V-2026-099',
        orderId: 'ord_1',
        orderCode: 'ICDD-C-2026-001',
        siteLocation: 'Gombe',
        serviceType: 'Peinture',
        technicalBrief: 'Mesures salon',
        proposedDate: '2026-12-12',
        dayLabel: 'Samedi',
        timeSlot: '09:00',
        proposedByUid: CM_UID,
        proposedByName: 'CM 1',
        status: 'proposed',
        createdAt: now,
        updatedAt: now,
      });
    });

    // Technical admin CAN link/unlink userId on musala_workers
    await assertSucceeds(
      updateDoc(doc(secAdminDb, 'musala_workers', WORKER_B_ID), {
        userId: WORKER_B_UID,
        updatedAt: serverTimestamp(),
      })
    );

    // Technical admin CANNOT alter official functionTitle, verifiedSkills, salary, or create workers
    await assertFails(
      updateDoc(doc(secAdminDb, 'musala_workers', WORKER_A_ID), {
        functionTitle: 'Directeur Technique',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(secAdminDb, 'musala_workers', WORKER_A_ID), {
        verifiedSkills: ['Falsifiée'],
        updatedAt: serverTimestamp(),
      })
    );

    // Technical admin CANNOT manage musala_teams, musala_assignments, or musala_constats
    await assertFails(
      updateDoc(doc(secAdminDb, 'musala_teams', 'team_a'), {
        id: 'team_a',
        teamCode: 'ICDD-T-001',
        name: 'Hijack Team',
        type: 'permanent',
        status: 'active',
        leadUid: LEAD_A_UID,
        leadName: 'Lead A',
        memberIds: [WORKER_A_ID],
      })
    );
    await assertFails(
      setDoc(doc(secAdminDb, 'musala_assignments', 'asg_adm_bad'), {
        orderId: 'ord_1',
        projectId: 'proj_1',
        workerId: WORKER_A_ID,
        userId: WORKER_A_UID,
        status: 'assigned',
      })
    );
    await assertFails(
      updateDoc(doc(secAdminDb, 'musala_constats', 'cst_m9_d2'), {
        assignedWorkerId: WORKER_A_ID,
        assignedWorkerUid: WORKER_A_UID,
        status: 'assigned',
        updatedAt: serverTimestamp(),
      })
    );

    // Technical admin CANNOT review position requests; DG CAN approve another worker's position request
    await assertFails(
      updateDoc(doc(secAdminDb, 'musala_position_requests', 'preq_m9_d2'), {
        status: 'approved',
        reviewedByUid: SECONDARY_ADMIN_UID,
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(dgUserDb, 'musala_position_requests', 'preq_m9_d2'), {
        status: 'approved',
        reviewedByUid: DG_USER_UID,
        reviewedByName: 'Directeur Général',
        reviewNote: 'Approuvé par le DG.',
        reviewedAt: '2026-12-10T12:00:00Z',
        updatedAt: serverTimestamp(),
      })
    );
    // Sanity: Worker A cannot tamper with request either
    await assertFails(deleteDoc(doc(workerADb, 'musala_position_requests', 'preq_m9_d2')));
  });

  it('36. Master 9 (M9-08/M9-10): musala_teams rejects suspended/missing leadUid & musala_assignments rejects inactive worker', async () => {
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'musala_workers', 'w_inactive_m9'), {
        id: 'w_inactive_m9',
        userId: 'uid_inactive_m9',
        professionalId: 'ICDD-W-0099',
        fullName: 'Travailleur Suspendu',
        functionTitle: 'Peintre',
        status: 'suspended',
      });
    });

    // Team with non-existent or suspended leadUid is rejected
    await assertFails(
      setDoc(doc(pmDb, 'musala_teams', 'team_bad_lead'), {
        id: 'team_bad_lead',
        teamCode: 'ICDD-T-098',
        name: 'Équipe Sans Lead',
        type: 'permanent',
        status: 'active',
        leadUid: SUSPENDED_STAFF_UID,
        leadName: 'Suspendu',
        memberIds: [],
      })
    );

    // Team with active leadUid succeeds
    await assertSucceeds(
      setDoc(doc(pmDb, 'musala_teams', 'team_good_lead'), {
        id: 'team_good_lead',
        teamCode: 'ICDD-T-099',
        name: 'Équipe Valide M9',
        type: 'temporary',
        status: 'active',
        leadUid: LEAD_A_UID,
        leadName: 'Lead A',
        memberIds: [WORKER_A_ID],
      })
    );

    // Mission assignment to suspended worker is rejected server-side by Rules
    await assertFails(
      setDoc(doc(pmDb, 'musala_assignments', 'asg_inactive_bad'), {
        orderId: 'ord_1',
        projectId: 'proj_1',
        workerId: 'w_inactive_m9',
        userId: 'uid_inactive_m9',
        status: 'assigned',
      })
    );
  });

  it('37. Master 9 (M9-02/M9-03): musala_skills catalog writable by OWNER/DG/PM only, readable by active staff', async () => {
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const secAdminDb = testEnv.authenticatedContext(SECONDARY_ADMIN_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();

    await assertFails(
      setDoc(doc(secAdminDb, 'musala_skills', 'sk_admin_bad'), {
        id: 'sk_admin_bad',
        code: 'SK-01',
        name: 'Habilitation',
        category: 'Électricité',
        status: 'active',
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(pmDb, 'musala_skills', 'sk_pm_ok'), {
        id: 'sk_pm_ok',
        code: 'SK-01',
        name: 'Habilitation B2V',
        category: 'Électricité',
        status: 'active',
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(getDoc(doc(workerADb, 'musala_skills', 'sk_pm_ok')));
    await assertFails(deleteDoc(doc(pmDb, 'musala_skills', 'sk_pm_ok')));
  });

  it('38. Team Lead CAN submit musala_team_requests & internal musala_worker_reviews on assigned project; Worker rejected; PM approves request', async () => {
    const leadADb = testEnv.authenticatedContext(LEAD_A_UID).firestore();
    const leadBDb = testEnv.authenticatedContext(LEAD_B_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();

    // Assigned Lead A submits a team help/replacement request on proj_1
    await assertSucceeds(
      setDoc(doc(leadADb, 'musala_team_requests', 'treq_lead_a'), {
        id: 'treq_lead_a',
        type: 'replace_worker',
        projectId: 'proj_1',
        projectName: 'Projet 1',
        requestedByUid: LEAD_A_UID,
        requestedByName: 'Lead A',
        targetWorkerId: WORKER_A_ID,
        targetWorkerName: 'Worker A',
        suggestedWorkerId: WORKER_B_ID,
        suggestedWorkerName: 'Worker B',
        reason: 'Remplacement temporaire pour indisponibilité',
        urgency: 'high',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Unassigned Lead B and Worker A CANNOT submit team requests
    await assertFails(
      setDoc(doc(leadBDb, 'musala_team_requests', 'treq_lead_b'), {
        id: 'treq_lead_b',
        type: 'help_resource',
        projectId: 'proj_1',
        projectName: 'Projet 1',
        requestedByUid: LEAD_B_UID,
        requestedByName: 'Lead B',
        reason: 'Demande non autorisée sur projet non affecté',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(workerADb, 'musala_team_requests', 'treq_worker'), {
        id: 'treq_worker',
        type: 'help_resource',
        projectId: 'proj_1',
        projectName: 'Projet 1',
        requestedByUid: WORKER_A_UID,
        requestedByName: 'Worker A',
        reason: 'Un travailleur ne peut pas créer une demande équipe',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // PM approves the pending request
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_team_requests', 'treq_lead_a'), {
        status: 'approved',
        pmNote: 'Remplacement validé pour la semaine',
        reviewedByUid: PM_UID,
        reviewedByName: 'PM 1',
        reviewedAt: '2026-12-12T10:00:00Z',
        updatedAt: serverTimestamp(),
      })
    );

    // Assigned Lead A submits internal evaluation for Worker A on proj_1
    await assertSucceeds(
      setDoc(doc(leadADb, 'musala_worker_reviews', 'rev_lead_a'), {
        id: 'rev_lead_a',
        reviewType: 'internal',
        reviewerUid: LEAD_A_UID,
        reviewerName: 'Lead A',
        workerId: WORKER_A_ID,
        workerName: 'Worker A',
        projectId: 'proj_1',
        missionCode: 'M-01',
        ratings: {
          quality: 5,
          professionalism: 4,
          punctuality: 5,
          communication: 4,
          compliance: 5,
          overall: 5,
        },
        comment: 'Très bon travail sur site.',
        moderationStatus: 'visible',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('39. PM CAN manage quotes and publish musala_client_views, while Worker and Team Lead CANNOT', async () => {
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const leadADb = testEnv.authenticatedContext(LEAD_A_UID).firestore();
    const workerADb = testEnv.authenticatedContext(WORKER_A_UID).firestore();

    await assertSucceeds(
      setDoc(doc(pmDb, 'quotes', 'quote_pm_1'), {
        id: 'quote_pm_1',
        clientName: 'Client 1',
        serviceType: 'Peinture',
        totalAmount: 12000,
        status: 'sent',
        createdAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(leadADb, 'quotes', 'quote_lead_bad'), {
        id: 'quote_lead_bad',
        clientName: 'Client X',
        totalAmount: 1000,
      })
    );

    await assertSucceeds(
      setDoc(doc(pmDb, 'musala_client_views', VALID_TOKEN_HASH), {
        projectCode: 'ICDD-P-2026-001',
        title: 'Projet 1',
        status: 'in_progress',
        progressPercentage: 45,
        active: true,
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(workerADb, 'musala_client_views', VALID_TOKEN_HASH), {
        projectCode: 'ICDD-P-2026-001',
        title: 'Hijack',
        active: true,
      })
    );
  });

  it('40. PM CAN provision musala_workers and link workerId on active worker-role users, but CANNOT alter role/status or link non-workers', async () => {
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const NEW_WORKER_UID = 'worker_unlinked_1';
    const NEW_WORKER_ID = `w_${NEW_WORKER_UID}`;

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, 'users', NEW_WORKER_UID), {
        uid: NEW_WORKER_UID,
        email: 'unlinked@icdd.company',
        displayName: 'Travailleur Nouveau',
        role: 'worker',
        status: 'active',
        workerId: null,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'musala_staff_directory', NEW_WORKER_UID), {
        uid: NEW_WORKER_UID,
        displayName: 'Travailleur Nouveau',
        role: 'worker',
        status: 'active',
        workerId: null,
        updatedAt: now,
      });
    });

    // PM atomically provisions worker profile + links users/{uid}.workerId + staff_directory/{uid}.workerId
    const validBatch = writeBatch(pmDb);
    validBatch.set(doc(pmDb, 'musala_workers', NEW_WORKER_ID), {
      id: NEW_WORKER_ID,
      professionalId: 'ICDD-W-050',
      userId: NEW_WORKER_UID,
      fullName: 'Travailleur Nouveau',
      functionTitle: 'Peintre',
      specialty: 'Finition',
      skills: [],
      status: 'active',
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
    validBatch.update(doc(pmDb, 'users', NEW_WORKER_UID), {
      workerId: NEW_WORKER_ID,
      updatedAt: serverTimestamp(),
    });
    validBatch.update(doc(pmDb, 'musala_staff_directory', NEW_WORKER_UID), {
      workerId: NEW_WORKER_ID,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(validBatch.commit());

    // PM CANNOT escalate or alter user's role or status
    await assertFails(
      updateDoc(doc(pmDb, 'users', NEW_WORKER_UID), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      })
    );

    // PM CANNOT link a workerId onto a client or team_lead account
    await assertFails(
      updateDoc(doc(pmDb, 'users', PUBLIC_CLIENT_UID), {
        workerId: NEW_WORKER_ID,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('41. app_settings/homepage_config: public get allowed, active Admin write validated, non-admin & invalid fields rejected', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
    const secAdminDb = testEnv.authenticatedContext(SEC_ADMIN_UID).firestore();
    const workerDb = testEnv.authenticatedContext(WORKER_A_UID).firestore();
    const clientDb = testEnv.authenticatedContext(PUBLIC_CLIENT_UID).firestore();

    // Non-admin CANNOT write homepage_config
    await assertFails(
      setDoc(doc(workerDb, 'app_settings', 'homepage_config'), {
        accueilBackgroundImage: 'https://example.com/hack.jpg',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(clientDb, 'app_settings', 'homepage_config'), {
        mobileHeroMainImage: 'https://example.com/hack.jpg',
        updatedAt: serverTimestamp(),
      })
    );

    // Admin CANNOT write disallowed keys or omit serverTimestamp()
    await assertFails(
      setDoc(doc(secAdminDb, 'app_settings', 'homepage_config'), {
        injectedSecretKey: true,
        updatedAt: serverTimestamp(),
      })
    );

    // Secondary Admin & Primary Owner CAN write valid homepage_config
    await assertSucceeds(
      setDoc(doc(secAdminDb, 'app_settings', 'homepage_config'), {
        accueilBackgroundImage: 'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/homepage/bg.jpg',
        mobileHeroMainImage: 'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/homepage/hero.jpg',
        universeOverrides: {
          Décoration: {
            title: 'Salons Prestige',
            startingLabel: 'Dès 450 $',
            image: 'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/homepage/salon.jpg',
          },
        },
        updatedBy: SEC_ADMIN_UID,
        updatedAt: serverTimestamp(),
      })
    );

    // Unauthenticated public visitor CAN get homepage_config, CANNOT list app_settings
    await assertSucceeds(getDoc(doc(anonDb, 'app_settings', 'homepage_config')));
    await assertFails(getDocs(collection(anonDb, 'app_settings')));

    // Primary owner CAN update savoirFaireImages
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'app_settings', 'homepage_config'),
        {
          savoirFaireImages: {
            salon: 'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/homepage/sf-salon.jpg',
          },
          updatedBy: OWNER_UID,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
    );
  });

  it('42. Commercial can delete own musala_orders doc ONLY after PM authorization, and CANNOT self-authorize', async () => {
    const cmDb = testEnv.authenticatedContext(CM_UID).firestore();
    const pmDb = testEnv.authenticatedContext(PM_UID).firestore();
    const otherCmUid = 'cm_other_uid';

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = Timestamp.now();
      await setDoc(doc(db, 'users', otherCmUid), {
        uid: otherCmUid,
        email: 'cm2@icdd.company',
        displayName: 'Autre Commercial',
        role: 'customer_manager',
        status: 'active',
        workerId: null,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'musala_orders', 'ord_cm_del_test'), {
        id: 'ord_cm_del_test',
        orderCode: 'ICDD-C-2026-420',
        clientName: 'Client Suppression',
        clientPhone: '+243897504570',
        siteLocation: 'Gombe',
        serviceType: 'Décoration',
        status: 'new_request',
        ownerUid: CM_UID,
        receivedDate: '2026-12-16',
        createdAt: now,
        updatedAt: now,
      });
    });

    const otherCmDb = testEnv.authenticatedContext(otherCmUid).firestore();

    // CM cannot delete directly before PM authorization
    await assertFails(deleteDoc(doc(cmDb, 'musala_orders', 'ord_cm_del_test')));

    // CM cannot self-authorize deletion
    await assertFails(
      updateDoc(doc(cmDb, 'musala_orders', 'ord_cm_del_test'), {
        deletionAuthorizedByPm: true,
        deletionAuthorizedByUid: CM_UID,
        updatedAt: serverTimestamp(),
      })
    );

    // Other CM (non-creator) cannot request deletion on someone else's order
    await assertFails(
      updateDoc(doc(otherCmDb, 'musala_orders', 'ord_cm_del_test'), {
        deletionRequested: true,
        deletionRequestedByUid: otherCmUid,
        deletionReason: 'Tentative par un autre commercial',
        updatedAt: serverTimestamp(),
      })
    );

    // Creator CM validly requests deletion
    await assertSucceeds(
      updateDoc(doc(cmDb, 'musala_orders', 'ord_cm_del_test'), {
        deletionRequested: true,
        deletionRequestedAt: '2026-12-16T10:00:00Z',
        deletionRequestedByUid: CM_UID,
        deletionRequestedByName: 'CM 1',
        deletionReason: 'Commande annulée par le client avant constat.',
        deletionAuthorizedByPm: false,
        deletionRejectionNote: '',
        updatedAt: serverTimestamp(),
      })
    );

    // PM authorizes deletion
    await assertSucceeds(
      updateDoc(doc(pmDb, 'musala_orders', 'ord_cm_del_test'), {
        deletionRequested: true,
        deletionAuthorizedByPm: true,
        deletionAuthorizedByUid: PM_UID,
        deletionAuthorizedByName: 'PM 1',
        deletionAuthorizedAt: '2026-12-16T10:05:00Z',
        deletionRejectionNote: 'Accord PM',
        updatedAt: serverTimestamp(),
      })
    );

    // Other CM still cannot delete creator's order
    await assertFails(deleteDoc(doc(otherCmDb, 'musala_orders', 'ord_cm_del_test')));

    // Creator CM now deletes the authorized order
    await assertSucceeds(deleteDoc(doc(cmDb, 'musala_orders', 'ord_cm_del_test')));
  });
});

