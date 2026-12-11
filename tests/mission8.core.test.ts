/**
 * Mission Master 8 — Pure Operational Core Unit Tests (P0-1, P0-2, P0-3)
 *
 * Covers:
 * - P0-1: Team Lead authenticated UID validation, permanent Team <-> Worker bidirectional sync,
 *         permanent transfer without double-assignment, temporary team preservation (BOTH model).
 * - P0-2: Atomic Order -> Project conversion rules (manual_pm_only vs deposit_required_manual),
 *         motivated derogation, idempotence, exchangeHistory preservation, and zero PII/financial leaks.
 * - P0-3: Project stage membership validation, active worker validation, mission reassignment trace,
 *         and Decision D1 isolated Constat workflow (propose CM -> assign PM -> technician report).
 *
 * Run locally:
 *   npx tsx tests/mission8.core.test.ts
 */

import assert from 'node:assert/strict';
import {
  buildAtomicOrderToProjectConversion,
  buildConstatProposalPayload,
  buildConstatTechnicianAssignmentPatch,
  canAuthorizeD2Derogation,
  computeMissionReassignment,
  computeOrderPaymentSummary,
  computeTeamMembersBidirectionalSync,
  computeWorkerPermanentTeamSync,
  defaultProjectStages,
  evaluateOrderConversionReadiness,
  validateTaskStageMembership,
  validateTeamLeadCandidate,
  validateWorkerAssignable,
} from '../src/utils/musalaCoreLogic.ts';
import type {
  MusalaAssignment,
  MusalaConstat,
  MusalaOrder,
  MusalaProject,
  MusalaTeam,
  MusalaWorker,
} from '../src/types/musala.ts';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error(err);
  }
}

function makeWorker(overrides: Partial<MusalaWorker> = {}): MusalaWorker {
  return {
    id: 'w_1',
    professionalId: 'ICDD-W-0001',
    fullName: 'Jean Kabila',
    photoUrl: 'https://example.com/a.jpg',
    functionTitle: 'Peintre Décorateur',
    specialty: 'Enduit & Stucco',
    skills: ['Stucco', 'Peinture'],
    verifiedSkills: [],
    skillLevel: 'confirme',
    phone: '+243810000001',
    status: 'active',
    userId: 'uid_worker_1',
    teamHistory: [],
    ...overrides,
  };
}

function makeTeam(overrides: Partial<MusalaTeam> = {}): MusalaTeam {
  return {
    id: 'team_perm_1',
    teamCode: 'ICDD-T-001',
    name: 'Équipe Finitions A',
    type: 'permanent',
    status: 'active',
    leadId: 'uid_lead_1',
    leadUid: 'uid_lead_1',
    leadName: 'Chef Équipe Alpha',
    memberIds: [],
    ...overrides,
  };
}

function makeOrder(overrides: Partial<MusalaOrder> = {}): MusalaOrder {
  return {
    id: 'ord_100',
    orderCode: 'ICDD-C-2026-100',
    clientName: 'Client Confidentiel',
    clientPhone: '+243999111222',
    clientEmail: 'secret.client@example.com',
    clientAddress: '14 Avenue Gombe, Kinshasa',
    siteLocation: 'Gombe, Kinshasa',
    preferredContact: 'whatsapp',
    serviceType: 'Rénovation & Staff',
    category: 'Villa',
    description: 'Faux plafond et peinture salon principal',
    receivedDate: '2026-11-10',
    ownerUid: 'uid_cm_1',
    ownerName: 'Responsable Client',
    quoteReference: 'DEV-2026-099',
    estimatedAmount: 12000,
    acceptedAmount: 11500,
    depositAmount: 4600,
    depositPaid: true,
    quoteAccepted: true,
    constatValidated: true,
    currency: 'USD',
    status: 'ready_for_project',
    paymentHistory: [
      { id: 'pay_1', date: '2026-11-12', amount: 4600, currency: 'USD', method: 'cash' },
    ],
    constatAppointments: [],
    exchangeHistory: [{ date: '2026-11-10', author: 'CM', note: 'Premier contact WhatsApp.' }],
    ...overrides,
  };
}

async function main() {
  console.log('=== MISSION MASTER 8 — CORE OPERATIONAL UNIT TESTS ===\n');

  await test('1. P0-1: validateTeamLeadCandidate enforces active status and authorized lead role', () => {
    const missing = validateTeamLeadCandidate(null);
    assert.equal(missing.ok, false);

    const inactive = validateTeamLeadCandidate({
      uid: 'u1',
      displayName: 'Inactif',
      role: 'team_lead',
      status: 'suspended',
    });
    assert.equal(inactive.ok, false);

    const client = validateTeamLeadCandidate({
      uid: 'u2',
      displayName: 'Client',
      role: 'client',
      status: 'active',
    });
    assert.equal(client.ok, false);

    const worker = validateTeamLeadCandidate({
      uid: 'u3',
      displayName: 'Simple Worker',
      role: 'worker',
      status: 'active',
    });
    assert.equal(worker.ok, false);

    const validLead = validateTeamLeadCandidate({
      uid: 'uid_lead_1',
      displayName: 'Chef Équipe Alpha',
      role: 'team_lead',
      status: 'active',
    });
    assert.equal(validLead.ok, true);
    if (validLead.ok) {
      assert.equal(validLead.leadUid, 'uid_lead_1');
      assert.equal(validLead.leadName, 'Chef Équipe Alpha');
    }
  });

  await test('2. P0-1: computeWorkerPermanentTeamSync synchronizes worker & transfers cleanly without double-assignment', () => {
    const teamA = makeTeam({ id: 'team_a', teamCode: 'ICDD-T-001', name: 'Équipe A', memberIds: ['w_1'] });
    const teamB = makeTeam({ id: 'team_b', teamCode: 'ICDD-T-002', name: 'Équipe B', leadName: 'Chef B', memberIds: ['w_2'] });
    const tempTeam = makeTeam({ id: 'team_tmp', type: 'temporary', name: 'Chantier Temp' });

    // Transfer w_1 from team_a to team_b
    const plan = computeWorkerPermanentTeamSync({
      workerId: 'w_1',
      workerStatus: 'active',
      previousTeamId: 'team_a',
      existingHistory: [
        { teamId: 'team_a', teamCode: 'ICDD-T-001', teamName: 'Équipe A', type: 'permanent', startDate: '2026-01-10' },
      ],
      nextTeamId: 'team_b',
      allTeams: [teamA, teamB, tempTeam],
      todayIso: '2026-12-09',
    });

    assert.equal(plan.workerTeamFields.teamId, 'team_b');
    assert.equal(plan.workerTeamFields.primaryTeamName, 'Équipe B');
    assert.equal(plan.workerTeamFields.primaryTeamLeadName, 'Chef B');
    assert.deepEqual(plan.teamMemberPatches.team_a, []);
    assert.deepEqual(plan.teamMemberPatches.team_b, ['w_2', 'w_1']);
    assert.equal(plan.workerTeamFields.teamHistory.length, 2);
    assert.equal(plan.workerTeamFields.teamHistory[0].endDate, '2026-12-09');
    assert.equal(plan.workerTeamFields.teamHistory[1].teamId, 'team_b');

    // Reject assigning to temporary team as permanent teamId
    assert.throws(
      () =>
        computeWorkerPermanentTeamSync({
          workerId: 'w_1',
          workerStatus: 'active',
          nextTeamId: 'team_tmp',
          allTeams: [teamA, teamB, tempTeam],
          todayIso: '2026-12-09',
        }),
      /temporaire/
    );

    // Reject assigning inactive worker to active team
    assert.throws(
      () =>
        computeWorkerPermanentTeamSync({
          workerId: 'w_1',
          workerStatus: 'inactive',
          nextTeamId: 'team_b',
          allTeams: [teamA, teamB],
          todayIso: '2026-12-09',
        }),
      /statut "inactive"/
    );
  });

  await test('3. P0-1: computeTeamMembersBidirectionalSync updates workers on permanent team & preserves permanent team on temporary team (BOTH)', () => {
    const w1 = makeWorker({ id: 'w_1', teamId: 'team_a' });
    const w2 = makeWorker({ id: 'w_2', professionalId: 'ICDD-W-0002', fullName: 'Paul M', teamId: undefined });
    const wInactive = makeWorker({ id: 'w_3', status: 'on_leave' });
    const teamA = makeTeam({ id: 'team_a', memberIds: ['w_1'] });
    const teamB = makeTeam({ id: 'team_b', teamCode: 'ICDD-T-002', name: 'Équipe B', leadName: 'Chef B', memberIds: [] });

    // Permanent team edit pulls w_1 from team_a, adds w_2
    const permPlan = computeTeamMembersBidirectionalSync({
      team: teamB,
      previousMemberIds: [],
      nextMemberIds: ['w_1', 'w_2', 'w_1'],
      allWorkers: [w1, w2, wInactive],
      allTeams: [teamA, teamB],
      todayIso: '2026-12-09',
    });
    assert.deepEqual(permPlan.dedupedMemberIds, ['w_1', 'w_2']);
    assert.equal(permPlan.workerPatches.w_1.teamId, 'team_b');
    assert.equal(permPlan.workerPatches.w_2.teamId, 'team_b');
    assert.deepEqual(permPlan.otherPermanentTeamPatches.team_a, []);

    // Temporary team does NOT overwrite permanent teamId
    const tempPlan = computeTeamMembersBidirectionalSync({
      team: { ...teamB, id: 'team_tmp', type: 'temporary', name: 'Brigade Gombe' },
      previousMemberIds: [],
      nextMemberIds: ['w_1'],
      allWorkers: [w1, w2],
      allTeams: [teamA, teamB],
      todayIso: '2026-12-09',
    });
    assert.deepEqual(tempPlan.workerPatches, {});
    assert.deepEqual(tempPlan.otherPermanentTeamPatches, {});

    // Adding non-active worker fails
    assert.throws(
      () =>
        computeTeamMembersBidirectionalSync({
          team: teamB,
          previousMemberIds: [],
          nextMemberIds: ['w_3'],
          allWorkers: [w1, w2, wInactive],
          allTeams: [teamA, teamB],
          todayIso: '2026-12-09',
        }),
      /statut/
    );
  });

  await test('4. P0-2: Order -> Project conversion enforces deposit rule, supports traced derogation, ensures idempotence, and strips ALL PII/financials', () => {
    const unpaidOrder = makeOrder({
      depositPaid: false,
      depositAmount: 0,
      paymentHistory: [],
      status: 'quote_accepted',
    });

    // manual_pm_only allows conversion
    const rManual = evaluateOrderConversionReadiness(unpaidOrder, { orderToProjectRule: 'manual_pm_only' });
    assert.equal(rManual.eligibleWithoutDerogation, true);

    // deposit_required_manual blocks without deposit
    const rStrict = evaluateOrderConversionReadiness(unpaidOrder, { orderToProjectRule: 'deposit_required_manual' });
    assert.equal(rStrict.eligibleWithoutDerogation, false);
    assert.throws(
      () =>
        buildAtomicOrderToProjectConversion({
          order: unpaidOrder,
          projectId: 'proj_ord_100',
          projectCode: 'ICDD-P-2026-001',
          actorUid: 'pm_1',
          actorName: 'PM 1',
          reason: 'Urgence client',
          settings: { orderToProjectRule: 'deposit_required_manual' },
          allowDerogation: false,
          canUseDerogation: true,
          nowIso: '2026-12-09T10:00:00Z',
        }),
      /acompte/i
    );

    // Derogation with too short reason is rejected
    assert.throws(
      () =>
        buildAtomicOrderToProjectConversion({
          order: unpaidOrder,
          projectId: 'proj_ord_100',
          projectCode: 'ICDD-P-2026-001',
          actorUid: 'pm_1',
          actorName: 'PM 1',
          reason: 'Court',
          settings: { orderToProjectRule: 'deposit_required_manual' },
          allowDerogation: true,
          canUseDerogation: true,
          nowIso: '2026-12-09T10:00:00Z',
        }),
      /10 caractères/
    );

    // Valid traced derogation succeeds
    const built = buildAtomicOrderToProjectConversion({
      order: unpaidOrder,
      projectId: 'proj_ord_100',
      projectCode: 'ICDD-P-2026-001',
      actorUid: 'pm_1',
      actorName: 'PM 1',
      reason: 'Autorisation direction : paiement échelonné à la livraison matériaux',
      settings: { orderToProjectRule: 'deposit_required_manual' },
      allowDerogation: true,
      canUseDerogation: true,
      nowIso: '2026-12-09T10:00:00Z',
    });

    assert.equal(built.derogationUsed, true);
    assert.equal(built.orderPatch.status, 'project_created');
    assert.equal(built.orderPatch.conversionDerogation, true);
    assert.equal(built.orderPatch.exchangeHistory.length, 2); // Preserves previous history!
    assert.equal(built.projectPayload.stages.length, 4);
    assert.equal(built.projectPayload.sourceOrderCode, 'ICDD-C-2026-100');

    // CRITICAL PRIVACY/SECURITY ASSERTION: zero PII or financial totals on projectPayload
    const projRecord = built.projectPayload as unknown as Record<string, unknown>;
    for (const forbiddenKey of [
      'clientPhone',
      'clientEmail',
      'clientAddress',
      'estimatedAmount',
      'acceptedAmount',
      'depositAmount',
      'paymentHistory',
    ]) {
      assert.equal(forbiddenKey in projRecord, false, `Forbidden field leaked to project: ${forbiddenKey}`);
    }

    // Idempotence: already converted order throws
    assert.throws(
      () =>
        buildAtomicOrderToProjectConversion({
          order: makeOrder({ status: 'project_created', convertedProjectId: 'proj_ord_100' }),
          projectId: 'proj_ord_100',
          projectCode: 'ICDD-P-2026-002',
          actorUid: 'pm_1',
          actorName: 'PM 1',
          reason: 'Double conversion',
          settings: { orderToProjectRule: 'manual_pm_only' },
          nowIso: '2026-12-09T10:00:00Z',
        }),
      /déjà/
    );
  });

  await test('5. P0-3: validateTaskStageMembership, validateWorkerAssignable & computeMissionReassignment', () => {
    const project: MusalaProject = {
      id: 'proj_1',
      projectCode: 'ICDD-P-2026-001',
      name: 'Villa Gombe',
      description: 'Test',
      clientId: 'ord_1',
      clientName: 'Client A',
      location: 'Gombe',
      serviceType: 'Peinture',
      status: 'in_progress',
      priority: 'normal',
      startDate: '2026-12-01',
      targetEndDate: '2026-12-30',
      managerId: 'pm_1',
      managerName: 'PM 1',
      teamIds: [],
      assignedUids: ['pm_1'],
      stages: defaultProjectStages('2026-12-01'),
      progressPercentage: 25,
    };

    const st2 = validateTaskStageMembership(project, 'st_2');
    assert.equal(st2.id, 'st_2');
    assert.throws(() => validateTaskStageMembership(project, 'st_wrong'), /n’appartient pas/);
    assert.throws(() => validateTaskStageMembership({ ...project, stages: [] }, 'st_1'), /aucune étape/);

    const activeWorker = makeWorker({ id: 'w_2', userId: 'uid_w2', teamId: 'team_perm_2' });
    const inactiveWorker = makeWorker({ id: 'w_3', status: 'suspended' });
    const noUidWorker = makeWorker({ id: 'w_4', userId: undefined });

    assert.throws(() => validateWorkerAssignable(inactiveWorker), /statut "suspended"/);
    assert.throws(() => validateWorkerAssignable(noUidWorker, { requireLinkedUid: true }), /Firebase Auth/);

    const assignment: MusalaAssignment = {
      id: 'asg_1',
      missionCode: 'ICDD-M-2026-001',
      title: 'Pose staff salon',
      description: 'Salon',
      projectId: 'proj_1',
      workerId: 'w_1',
      workerProfessionalId: 'ICDD-W-0001',
      workerName: 'Jean Kabila',
      userId: 'uid_worker_1',
      role: 'worker',
      startDate: '2026-12-02',
      dueDate: '2026-12-15',
      status: 'in_progress',
      eligibleForClientReview: false,
      assignedBy: 'pm_1',
      assignedByName: 'PM 1',
    };

    const tempTeam = makeTeam({ id: 'team_tmp_1', type: 'temporary', leadUid: 'uid_lead_tmp', leadName: 'Lead Tmp' });
    const reas = computeMissionReassignment({
      assignment,
      nextWorker: activeWorker,
      nextTempTeam: tempTeam,
      project,
      actorUid: 'pm_1',
      actorName: 'PM 1',
      reason: 'Renfort finition',
      todayIso: '2026-12-09',
    });

    assert.equal(reas.assignmentPatch.workerId, 'w_2');
    assert.equal(reas.assignmentPatch.userId, 'uid_w2');
    assert.equal(reas.assignmentPatch.assignmentHistory?.length, 2);
    assert.equal(reas.assignmentPatch.assignmentHistory?.[1].reason, 'Renfort finition');
    assert.ok(reas.projectMembershipPatch?.assignedUids.includes('uid_w2'));
    assert.ok(reas.projectMembershipPatch?.assignedUids.includes('uid_lead_tmp'));
    assert.ok(reas.projectMembershipPatch?.teamIds.includes('team_tmp_1'));
    assert.ok(reas.projectMembershipPatch?.teamIds.includes('team_perm_2'));
  });

  await test('6. P0-3 Decision D1: Constat proposal strips PII/finances, rejects invalid weekdays, and PM assigns active UID-linked technician', () => {
    const order = makeOrder();

    // Lundi 2026-12-07 rejected
    assert.throws(
      () =>
        buildConstatProposalPayload({
          id: 'cst_bad',
          constatCode: 'ICDD-V-2026-001',
          order,
          proposedDate: '2026-12-07',
          timeSlot: '10:00',
          technicalBrief: 'Mesures murs',
          proposerUid: 'cm_1',
          proposerName: 'CM 1',
        }),
      /Mardi, Jeudi et Samedi/
    );

    // Mardi 2026-12-08 accepted, strictly isolated from PII/finances
    const constat = buildConstatProposalPayload({
      id: 'cst_ok',
      constatCode: 'ICDD-V-2026-001',
      order,
      proposedDate: '2026-12-08',
      timeSlot: '10:00',
      technicalBrief: 'Relever dimensions et état humidité murs',
      proposerUid: 'cm_1',
      proposerName: 'CM 1',
    });

    assert.equal(constat.dayLabel, 'Mardi');
    assert.equal(constat.status, 'proposed');
    const rawConstat = constat as unknown as Record<string, unknown>;
    for (const forbidden of [
      'clientName',
      'clientPhone',
      'clientEmail',
      'clientAddress',
      'estimatedAmount',
      'acceptedAmount',
      'depositAmount',
    ]) {
      assert.equal(forbidden in rawConstat, false, `Constat D1 leaked forbidden field: ${forbidden}`);
    }

    // PM assigns active worker with UID
    const tech1 = makeWorker({ id: 'w_tech_1', userId: 'uid_tech_1', fullName: 'Tech Un' });
    const tech2 = makeWorker({ id: 'w_tech_2', userId: 'uid_tech_2', fullName: 'Tech Deux' });

    const assign1 = buildConstatTechnicianAssignmentPatch({
      constat: constat as MusalaConstat,
      worker: tech1,
      actorUid: 'pm_1',
      actorName: 'PM 1',
      nowIso: '2026-12-08T08:00:00Z',
    });
    assert.equal(assign1.status, 'assigned');
    assert.equal(assign1.assignedWorkerUid, 'uid_tech_1');
    assert.equal(assign1.assignmentHistory?.length, 1);

    // PM reassigns to tech2 -> status becomes 'rescheduled' and history has 2 entries
    const assign2 = buildConstatTechnicianAssignmentPatch({
      constat: { ...(constat as MusalaConstat), ...assign1 },
      worker: tech2,
      actorUid: 'pm_1',
      actorName: 'PM 1',
      reason: 'Indisponibilité Tech Un',
      nowIso: '2026-12-08T09:00:00Z',
    });
    assert.equal(assign2.status, 'rescheduled');
    assert.equal(assign2.assignedWorkerUid, 'uid_tech_2');
    assert.equal(assign2.assignmentHistory?.length, 2);
    assert.equal(assign2.assignmentHistory?.[1].reason, 'Indisponibilité Tech Un');
  });

  await test('7. Decision D2: Enforces configurable 50% initial deposit threshold, paymentHistory sum, constat validation, and quote acceptance', () => {
    // makeOrder() has acceptedAmount: 11500, paymentHistory: [{ amount: 4600 }] (40%)
    const partialOrder = makeOrder();
    const summaryDefault = computeOrderPaymentSummary(partialOrder, 50);
    assert.equal(summaryDefault.requiredDepositPercent, 50);
    assert.equal(summaryDefault.requiredDepositAmount, 5750);
    assert.equal(summaryDefault.recordedPaymentTotal, 4600);
    assert.equal(summaryDefault.depositThresholdMet, false);

    // Under default 50% rule, 4600/11500 (40%) is blocked without derogation
    const r50 = evaluateOrderConversionReadiness(partialOrder, {
      orderToProjectRule: 'deposit_required_manual',
      defaultDepositPercent: 50,
    });
    assert.equal(r50.depositPaid, false);
    assert.equal(r50.eligibleWithoutDerogation, false);
    assert.match(r50.blockingReasons[0], /4600 \/ 5750/);

    // When Admin configures threshold to 40%, 4600/11500 satisfies D2
    const r40 = evaluateOrderConversionReadiness(partialOrder, {
      orderToProjectRule: 'deposit_required_manual',
      defaultDepositPercent: 40,
    });
    assert.equal(r40.depositPaid, true);
    assert.equal(r40.eligibleWithoutDerogation, true);

    // Multi-installment paymentHistory reaching 5750 (50%) passes under default 50%
    const paidOrder = makeOrder({
      depositAmount: 5750,
      paymentHistory: [
        { id: 'pay_1', date: '2026-11-12', amount: 4600, currency: 'USD', method: 'cash' },
        { id: 'pay_2', date: '2026-11-15', amount: 1150, currency: 'USD', method: 'mobile_money' },
      ],
    });
    const rPaid = evaluateOrderConversionReadiness(paidOrder, {
      orderToProjectRule: 'deposit_required_manual',
      defaultDepositPercent: 50,
    });
    assert.equal(rPaid.depositPaid, true);
    assert.equal(rPaid.eligibleWithoutDerogation, true);

    // Pending (completed, not yet validated) constat in musala_constats blocks under strict rule
    const unvalidatedConstat: MusalaConstat = {
      id: 'cst_pending_val',
      constatCode: 'ICDD-V-2026-002',
      orderId: paidOrder.id,
      orderCode: paidOrder.orderCode,
      siteLocation: paidOrder.siteLocation,
      serviceType: paidOrder.serviceType,
      technicalBrief: 'Visite salon',
      proposedDate: '2026-12-08',
      dayLabel: 'Mardi',
      timeSlot: '10:00',
      proposedByUid: 'uid_cm_1',
      proposedByName: 'CM',
      status: 'completed',
      assignmentHistory: [],
    };
    const rUnvalConstat = evaluateOrderConversionReadiness(
      makeOrder({ ...paidOrder, constatValidated: false }),
      { orderToProjectRule: 'deposit_required_manual', defaultDepositPercent: 50 },
      [unvalidatedConstat]
    );
    assert.equal(rUnvalConstat.constatCompleted, false);
    assert.equal(rUnvalConstat.eligibleWithoutDerogation, false);

    // Validated constat + unaccepted quote still blocks
    const unacceptedQuoteOrder = makeOrder({
      ...paidOrder,
      status: 'constat_completed',
      quoteAccepted: false,
      acceptedAmount: 0,
    });
    const rNoQuote = evaluateOrderConversionReadiness(
      unacceptedQuoteOrder,
      { orderToProjectRule: 'deposit_required_manual', defaultDepositPercent: 50 },
      [{ ...unvalidatedConstat, status: 'validated' }]
    );
    assert.equal(rNoQuote.constatCompleted, true);
    assert.equal(rNoQuote.quoteAccepted, false);
    assert.equal(rNoQuote.eligibleWithoutDerogation, false);

    // Conversion without derogation succeeds once 50% + constat + quote met & preserves commercial trace
    const builtOk = buildAtomicOrderToProjectConversion({
      order: paidOrder,
      projectId: 'proj_paid_50',
      projectCode: 'ICDD-P-2026-050',
      actorUid: 'pm_1',
      actorName: 'PM 1',
      reason: 'D2 complet : constat validé, devis signé et 50% encaissés',
      settings: { orderToProjectRule: 'deposit_required_manual', defaultDepositPercent: 50 },
      constatRecords: [{ ...unvalidatedConstat, status: 'validated' }],
      nowIso: '2026-12-10T10:00:00Z',
    });
    assert.equal(builtOk.derogationUsed, false);
    assert.equal(builtOk.projectPayload.sourceOrderId, 'ord_100');
    assert.equal(builtOk.projectPayload.sourceOrderCode, 'ICDD-C-2026-100');
    assert.equal(builtOk.projectPayload.quoteReference, 'DEV-2026-099');
    assert.equal(builtOk.orderPatch.exchangeHistory.length, 2);
  });

  await test('8. Master 8.2 Decision D2: Strict authority separation (OWNER, DG, PM allowed; technical Admin, CM, Team Lead, Worker denied) & complete trace', () => {
    // Pure authority checks across every role category
    assert.equal(canAuthorizeD2Derogation({ isPrimaryOwner: true }), true);
    assert.equal(canAuthorizeD2Derogation({ isDg: true, sessionStatus: 'active' }), true);
    assert.equal(canAuthorizeD2Derogation({ userRole: 'dg', sessionStatus: 'active' }), true);
    assert.equal(canAuthorizeD2Derogation({ userRole: 'project_manager', sessionStatus: 'active' }), true);

    // Technical admin, CM, Team Lead, Worker, Client, and suspended sessions MUST be denied
    assert.equal(
      canAuthorizeD2Derogation({ isPrimaryOwner: false, isDg: false, userRole: 'admin', sessionStatus: 'active' }),
      false
    );
    assert.equal(
      canAuthorizeD2Derogation({ isPrimaryOwner: false, isDg: false, userRole: null, sessionStatus: 'active' }),
      false
    );
    assert.equal(
      canAuthorizeD2Derogation({ userRole: 'customer_manager', sessionStatus: 'active' }),
      false
    );
    assert.equal(
      canAuthorizeD2Derogation({ userRole: 'team_lead', sessionStatus: 'active' }),
      false
    );
    assert.equal(
      canAuthorizeD2Derogation({ userRole: 'worker', sessionStatus: 'active' }),
      false
    );
    assert.equal(
      canAuthorizeD2Derogation({ userRole: 'client', sessionStatus: 'active' }),
      false
    );
    assert.equal(
      canAuthorizeD2Derogation({ isDg: true, userRole: 'dg', sessionStatus: 'suspended' }),
      false
    );
    assert.equal(
      canAuthorizeD2Derogation({ userRole: 'project_manager', sessionStatus: 'inactive' }),
      false
    );

    const underThresholdOrder = makeOrder({
      acceptedAmount: 10000,
      depositAmount: 2000,
      depositPaid: false,
      paymentHistory: [{ id: 'p_1', date: '2026-12-01', amount: 2000, currency: 'USD', method: 'cash' }],
    });

    // Authorized roles (OWNER, DG, PM) succeed and record threshold + actual recorded payment + reason + author + date
    for (const [label, auth] of [
      ['OWNER', { isPrimaryOwner: true }],
      ['DG', { isDg: true, userRole: 'dg', sessionStatus: 'active' }],
      ['PM', { userRole: 'project_manager', sessionStatus: 'active' }],
    ] as const) {
      const built = buildAtomicOrderToProjectConversion({
        order: underThresholdOrder,
        projectId: `proj_${label.toLowerCase()}`,
        projectCode: `ICDD-P-2026-${label}`,
        actorUid: `uid_${label.toLowerCase()}`,
        actorName: `Acteur ${label}`,
        reason: `Dérogation exceptionnelle validée par ${label} pour client institutionnel`,
        settings: { orderToProjectRule: 'deposit_required_manual', defaultDepositPercent: 50 },
        allowDerogation: true,
        actorAuthority: auth,
        nowIso: '2026-12-10T12:00:00.000Z',
      });

      assert.equal(built.derogationUsed, true);
      assert.equal(built.orderPatch.conversionDerogation, true);
      assert.equal(built.orderPatch.convertedByUid, `uid_${label.toLowerCase()}`);
      assert.equal(built.orderPatch.convertedByName, `Acteur ${label}`);
      assert.equal(built.orderPatch.convertedAt, '2026-12-10T12:00:00.000Z');
      assert.equal(built.orderPatch.conversionRequiredDepositPercent, 50);
      assert.equal(built.orderPatch.conversionRequiredDepositAmount, 5000);
      assert.equal(built.orderPatch.conversionRecordedPaymentTotal, 2000);
      assert.ok(built.derogationTrace);
      assert.equal(built.derogationTrace.requiredDepositPercent, 50);
      assert.equal(built.derogationTrace.requiredDepositAmount, 5000);
      assert.equal(built.derogationTrace.recordedPaymentTotal, 2000);
      assert.match(
        built.orderPatch.exchangeHistory[built.orderPatch.exchangeHistory.length - 1].note,
        /Seuil: 50% \/ 5000 USD \| Encaissé: 2000 USD/
      );

      // Financial amounts must NEVER leak onto worker-visible musala_projects
      const rawProj = built.projectPayload as unknown as Record<string, unknown>;
      assert.equal('conversionRequiredDepositAmount' in rawProj, false);
      assert.equal('conversionRecordedPaymentTotal' in rawProj, false);
      assert.equal('depositAmount' in rawProj, false);
    }

    // Unauthorized roles (Secondary technical Admin, CM, Team Lead, Worker) MUST throw when attempting D2 derogation
    for (const [label, auth] of [
      ['Technical Admin', { isPrimaryOwner: false, isDg: false, userRole: 'admin', sessionStatus: 'active' }],
      ['Customer Manager', { isPrimaryOwner: false, isDg: false, userRole: 'customer_manager', sessionStatus: 'active' }],
      ['Team Lead', { isPrimaryOwner: false, isDg: false, userRole: 'team_lead', sessionStatus: 'active' }],
      ['Worker', { isPrimaryOwner: false, isDg: false, userRole: 'worker', sessionStatus: 'active' }],
    ] as const) {
      assert.throws(
        () =>
          buildAtomicOrderToProjectConversion({
            order: underThresholdOrder,
            projectId: `proj_denied_${label}`,
            projectCode: 'ICDD-P-2026-DENY',
            actorUid: 'uid_denied',
            actorName: label,
            reason: 'Tentative de dérogation financière non autorisée',
            settings: { orderToProjectRule: 'deposit_required_manual', defaultDepositPercent: 50 },
            allowDerogation: true,
            actorAuthority: auth,
            nowIso: '2026-12-10T12:00:00.000Z',
          }),
        /DG, le Propriétaire principal ou le Project Manager/
      );
    }
  });

  console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
