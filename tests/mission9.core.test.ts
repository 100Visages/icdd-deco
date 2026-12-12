/**
 * Mission Master 9 — Pure Operational Core & Governance Unit Tests (M9-01 .. M9-16)
 *
 * Covers:
 * - M9-01: Trades registry (`musala_trades`) OWNER sole CRUD, duplicate prevention, safe deactivation, DG approval.
 * - M9-03 / M9-05: Structured skills lifecycle (`declared | documented | verified | validated | rejected | expired`),
 *          anti-self-validation, expiration blocking, validation audit trail.
 * - M9-04 / M9-16: Bidirectional 1-to-1 sync (`users.workerId <-> musala_workers.userId`) & demotion cleanup.
 * - M9-08 / M9-09 / M9-16: Team Lead validation, `memberHistory`, temporary team closure (`endDate`) & `assignedUids` recomputation.
 * - M9-10 / M9-11: Matching & Conflict Engine (`evaluateWorkerForOperation`, `rankWorkersForOperation`) across Constats & Missions.
 * - M9-D2 / M9-D6: Technical Admin vs DG / OWNER / PM authority separation.
 *
 * Run locally:
 *   npx tsx tests/mission9.core.test.ts
 */

import assert from 'node:assert/strict';
import {
  buildConstatTechnicianAssignmentPatch,
  buildDgTradeApprovalPatch,
  buildSkillValidationTransition,
  buildTradeStatusChangePatch,
  buildWorkerSkillDeclarationUpdate,
  canValidateWorkerSkills,
  closeTemporaryTeamAssignmentHistory,
  computeDerivedVerifiedSkills,
  computeMissionReassignment,
  computeTeamMembersBidirectionalSync,
  computeUserWorkerBidirectionalLinkPlan,
  evaluateWorkerForOperation,
  getEffectiveSkillStatus,
  rankWorkersForOperation,
  recomputeProjectAssignedUids,
  resolveWorkerTradeSelection,
  validateAndBuildTradePayload,
} from '../src/utils/musalaCoreLogic.ts';
import { DEFAULT_SEED_TRADES } from '../src/types/musala.ts';
import type {
  MusalaAssignment,
  MusalaConstat,
  MusalaProject,
  MusalaTeam,
  MusalaTrade,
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
    functionTitle: 'Peintre Décorateur',
    primaryTradeId: 'trade_peinture',
    primaryTradeCode: 'PEINT-DEC',
    primaryTradeName: 'Peintre Décorateur',
    secondarySpecialties: ['Enduit & Stucco'],
    skills: ['Peinture intérieure', 'Enduit mur'],
    verifiedSkills: ['Peinture intérieure', 'Enduit mur'],
    skillRecords: [
      {
        skillId: 'sk_peinture_int',
        skillName: 'Peinture intérieure',
        status: 'validated',
        declaredAt: '2026-01-10',
        validatedByUid: 'pm_1',
        validatedByName: 'PM 1',
      },
      {
        skillId: 'sk_enduit_mur',
        skillName: 'Enduit mur',
        status: 'validated',
        declaredAt: '2026-01-10',
        validatedByUid: 'pm_1',
        validatedByName: 'PM 1',
      },
    ],
    skillLevel: 'senior',
    experienceYears: 6,
    availability: 'available',
    phone: '+243810000001',
    status: 'active',
    userId: 'uid_w1',
    teamId: 'team_perm_1',
    primaryTeamName: 'Équipe Finitions',
    teamHistory: [],
    ...overrides,
  };
}

function makeTeam(overrides: Partial<MusalaTeam> = {}): MusalaTeam {
  return {
    id: 'team_perm_1',
    teamCode: 'ICDD-T-001',
    name: 'Équipe Finitions',
    type: 'permanent',
    status: 'active',
    leadId: 'uid_lead_1',
    leadUid: 'uid_lead_1',
    leadName: 'Chef Alpha',
    memberIds: ['w_1'],
    ...overrides,
  };
}

async function main() {
  console.log('=== MISSION MASTER 9 — CORE & GOVERNANCE UNIT TESTS ===\n');

  await test('M9-01: Trades registry enforces OWNER-only CRUD, duplicate prevention, DG business approval & safe deactivation', () => {
    const existing = [...DEFAULT_SEED_TRADES];

    // Non-owner (even DG or PM) cannot create a trade
    assert.throws(
      () =>
        validateAndBuildTradePayload({
          input: {
            code: 'DOMO-SYS',
            name: 'Domotique Bâtiment',
            category: 'Électricité & Smart',
            description: 'Installation domotique résidentielle',
            associatedSkills: ['KNX', 'Câblage réseau'],
          },
          allTrades: existing,
          actorUid: 'dg_1',
          actorName: 'DG',
          isPrimaryOwner: false,
          nowIso: '2026-12-10T10:00:00Z',
        }),
      /Propriétaire principal/
    );

    // Duplicate code rejected
    assert.throws(
      () =>
        validateAndBuildTradePayload({
          input: {
            code: 'MET-PEINT',
            name: 'Autre Peintre',
            category: 'Finitions',
            description: 'Duplicata',
            associatedSkills: [],
          },
          allTrades: existing,
          actorUid: 'owner_uid',
          actorName: 'OWNER',
          isPrimaryOwner: true,
          nowIso: '2026-12-10T10:00:00Z',
        }),
      /existe déjà/
    );

    // Owner creates valid new trade in draft approvalStatus
    const created = validateAndBuildTradePayload({
      input: {
        code: 'domo-sys',
        name: 'Domotique Bâtiment',
        category: 'Électricité & Smart',
        description: 'Installation domotique résidentielle',
        associatedSkills: ['KNX', 'KNX', 'Câblage réseau'],
        requiredQualifications: ['Habilitation B1V'],
      },
      allTrades: existing,
      actorUid: 'owner_uid',
      actorName: 'OWNER',
      isPrimaryOwner: true,
      nowIso: '2026-12-10T10:00:00Z',
    });
    assert.equal(created.code, 'DOMO-SYS');
    assert.equal(created.approvalStatus, 'draft');
    assert.deepEqual(created.associatedSkills, ['KNX', 'Câblage réseau']);
    assert.equal(created.history?.length, 1);

    // DG approves trade business governance
    const approvalPatch = buildDgTradeApprovalPatch({
      trade: created as MusalaTrade,
      nextApprovalStatus: 'approved',
      actorUid: 'dg_1',
      actorName: 'Directeur Général',
      isDg: true,
      nowIso: '2026-12-10T11:00:00Z',
    });
    assert.equal(approvalPatch.approvalStatus, 'approved');
    assert.equal(approvalPatch.approvedByDgUid, 'dg_1');
    assert.equal(approvalPatch.history?.length, 2);

    // Safe deactivation preserves history & non-owner denied
    assert.throws(
      () =>
        buildTradeStatusChangePatch({
          trade: created as MusalaTrade,
          nextStatus: 'inactive',
          actorUid: 'pm_1',
          actorName: 'PM',
          isPrimaryOwner: false,
          nowIso: '2026-12-10T12:00:00Z',
        }),
      /OWNER/
    );
    const deact = buildTradeStatusChangePatch({
      trade: created as MusalaTrade,
      nextStatus: 'inactive',
      actorUid: 'owner_uid',
      actorName: 'OWNER',
      isPrimaryOwner: true,
      reason: 'Remplacé par nouveau pôle',
      nowIso: '2026-12-10T12:00:00Z',
    });
    assert.equal(deact.status, 'inactive');
    assert.equal(deact.history?.length, 2);

    // Worker trade resolution keeps backward compatibility with functionTitle
    const resolved = resolveWorkerTradeSelection({
      functionTitle: 'Électricien',
      trades: DEFAULT_SEED_TRADES,
    });
    assert.equal(resolved.primaryTradeId, 'trade_elec');
    assert.equal(resolved.primaryTradeCode, 'MET-ELEC');
  });

  await test('M9-03 / M9-05: Skill declaration & validation lifecycle enforces anti-self-validation, expiration & rejection reasons', () => {
    const baseWorker = makeWorker({ skills: [], verifiedSkills: [], skillRecords: [] });

    // Worker declares skill with proof -> status 'documented' (never 'validated')
    const decl = buildWorkerSkillDeclarationUpdate({
      worker: baseWorker,
      skillName: 'Habilitation Électrique H0/B2',
      tradeId: 'trade_electricite',
      level: 'senior',
      evidenceNote: 'Certificat INPP #441',
      actorUid: 'uid_w1',
      actorName: 'Jean Kabila',
      nowIso: '2026-12-10T09:00:00Z',
    });
    assert.equal(decl.skillRecords[0].status, 'documented');
    assert.deepEqual(decl.verifiedSkills, []);

    // Another user cannot declare on behalf of worker
    assert.throws(
      () =>
        buildWorkerSkillDeclarationUpdate({
          worker: baseWorker,
          skillName: 'Faux titre',
          actorUid: 'attacker_uid',
          actorName: 'Attacker',
          nowIso: '2026-12-10T09:05:00Z',
        }),
      /propriétaire du profil/
    );

    // Authority separation: technical admin, CM, Team Lead, Worker DENIED skill validation; PM / DG / OWNER ALLOWED
    assert.equal(canValidateWorkerSkills({ userRole: 'admin', sessionStatus: 'active' }), false);
    assert.equal(canValidateWorkerSkills({ userRole: 'customer_manager', sessionStatus: 'active' }), false);
    assert.equal(canValidateWorkerSkills({ userRole: 'team_lead', sessionStatus: 'active' }), false);
    assert.equal(canValidateWorkerSkills({ userRole: 'worker', sessionStatus: 'active' }), false);
    assert.equal(canValidateWorkerSkills({ userRole: 'project_manager', sessionStatus: 'active' }), true);
    assert.equal(canValidateWorkerSkills({ isDg: true, sessionStatus: 'active' }), true);
    assert.equal(canValidateWorkerSkills({ isPrimaryOwner: true }), true);

    const documentedWorker = { ...baseWorker, ...decl };

    // Rejection requires >= 5 chars reason
    assert.throws(
      () =>
        buildSkillValidationTransition({
          worker: documentedWorker,
          skillName: 'Habilitation Électrique H0/B2',
          nextStatus: 'rejected',
          actorUid: 'pm_1',
          actorName: 'PM 1',
          actorRole: 'project_manager',
          authority: { userRole: 'project_manager', sessionStatus: 'active' },
          reason: 'Non',
          nowIso: '2026-12-10T10:00:00Z',
        }),
      /5 caractères/
    );

    // PM validates with expiration date -> appears in verifiedSkills while unexpired
    const validated = buildSkillValidationTransition({
      worker: documentedWorker,
      skillName: 'Habilitation Électrique H0/B2',
      nextStatus: 'validated',
      actorUid: 'pm_1',
      actorName: 'PM 1',
      actorRole: 'project_manager',
      authority: { userRole: 'project_manager', sessionStatus: 'active' },
      expiresAt: '2026-12-20',
      nowIso: '2026-12-10T10:00:00Z',
    });
    assert.deepEqual(validated.verifiedSkills, ['Habilitation Électrique H0/B2']);
    assert.equal(getEffectiveSkillStatus(validated.skillRecords[0], '2026-12-15'), 'validated');
    assert.equal(getEffectiveSkillStatus(validated.skillRecords[0], '2026-12-25'), 'expired');
    assert.deepEqual(
      computeDerivedVerifiedSkills(validated.skillRecords, validated.verifiedSkills, '2026-12-25'),
      []
    );
  });

  await test('M9-04 / M9-16: Bidirectional 1-to-1 users.workerId <-> musala_workers.userId link & demotion cleanup', () => {
    const workers = [
      { id: 'w_1', userId: 'u_old', fullName: 'Worker 1', status: 'active' as const },
      { id: 'w_2', userId: 'u_target', fullName: 'Worker 2', status: 'active' as const },
    ];
    const users = [
      { uid: 'u_old', workerId: 'w_1' },
      { uid: 'u_target', workerId: 'w_2' },
    ];

    // Reassigning u_target to w_1 clears w_2.userId and clears u_old.workerId cleanly
    const plan = computeUserWorkerBidirectionalLinkPlan({
      targetUser: { uid: 'u_target', role: 'worker', status: 'active', workerId: 'w_2' },
      nextRole: 'worker',
      nextStatus: 'active',
      requestedWorkerId: 'w_1',
      allWorkers: workers,
      allUsers: users,
    });
    assert.equal(plan.userWorkerId, 'w_1');
    assert.deepEqual(plan.workersToClearUserId, ['w_2']);
    assert.deepEqual(plan.usersToClearWorkerId, ['u_old']);
    assert.deepEqual(plan.workerToAttach, { workerId: 'w_1', userId: 'u_target' });

    // Demoting u_target to 'client' automatically clears user.workerId and detaches worker link
    const demotePlan = computeUserWorkerBidirectionalLinkPlan({
      targetUser: { uid: 'u_target', role: 'worker', status: 'active', workerId: 'w_2' },
      nextRole: 'client',
      nextStatus: 'active',
      requestedWorkerId: undefined,
      allWorkers: workers,
      allUsers: users,
    });
    assert.equal(demotePlan.userWorkerId, null);
    assert.deepEqual(demotePlan.workersToClearUserId, ['w_2']);
    assert.equal(demotePlan.workerToAttach, null);

    // Explicitly passing a workerId while setting role='client' is blocked
    assert.throws(
      () =>
        computeUserWorkerBidirectionalLinkPlan({
          targetUser: { uid: 'u_target', role: 'worker', status: 'active', workerId: 'w_2' },
          nextRole: 'client',
          nextStatus: 'active',
          requestedWorkerId: 'w_2',
          allWorkers: workers,
          allUsers: users,
        }),
      /client/
    );
  });

  await test('M9-08 / M9-09 / M9-16: Team memberHistory audit, temporary team history closure & project assignedUids recomputation', () => {
    const w1 = makeWorker({ id: 'w_1', userId: 'uid_w1', teamId: 'team_perm_1' });
    const w2 = makeWorker({ id: 'w_2', userId: 'uid_w2', fullName: 'Paul M', teamId: undefined });
    const permTeam = makeTeam({ id: 'team_perm_1', memberIds: ['w_1'] });

    const teamPlan = computeTeamMembersBidirectionalSync({
      team: permTeam,
      previousMemberIds: ['w_1'],
      nextMemberIds: ['w_2'],
      allWorkers: [w1, w2],
      allTeams: [permTeam],
      todayIso: '2026-12-10',
      actorUid: 'pm_1',
      actorName: 'PM 1',
      reason: 'Rotation équipe finitions',
    });
    assert.equal(teamPlan.memberHistoryEntries.length, 2);
    assert.equal(teamPlan.memberHistoryEntries[0].action, 'added');
    assert.equal(teamPlan.memberHistoryEntries[1].action, 'removed');

    // Close temporary team history cleanly when mission closes
    const closedTempHistory = closeTemporaryTeamAssignmentHistory(
      [
        {
          teamId: 'team_tmp_1',
          teamCode: 'ICDD-T-099',
          teamName: 'Brigade Éclair',
          type: 'temporary',
          startDate: '2026-12-01',
          missionCode: 'ICDD-M-1001',
          projectId: 'proj_1',
          status: 'active',
        },
      ],
      {
        teamId: 'team_tmp_1',
        missionCode: 'ICDD-M-1001',
        endDate: '2026-12-10',
        status: 'completed',
        reason: 'Mission clôturée',
      }
    );
    assert.equal(closedTempHistory[0].endDate, '2026-12-10');
    assert.equal(closedTempHistory[0].status, 'completed');

    // Reassigning a mission drops the previous worker's UID from project.assignedUids when they have no remaining active mission on the project
    const proj: MusalaProject = {
      id: 'proj_1',
      projectCode: 'ICDD-P-2026-001',
      name: 'Villa Gombe',
      description: 'Travaux',
      clientId: 'ord_1',
      clientName: 'Client',
      location: 'Gombe',
      serviceType: 'Peinture',
      status: 'in_progress',
      priority: 'normal',
      startDate: '2026-12-01',
      targetEndDate: '2026-12-30',
      managerId: 'pm_1',
      managerName: 'PM 1',
      teamIds: ['team_tmp_1'],
      assignedUids: ['pm_1', 'uid_w1', 'uid_lead_tmp'],
      stages: [],
      progressPercentage: 20,
    };
    const asg: MusalaAssignment = {
      id: 'asg_1',
      missionCode: 'ICDD-M-0001',
      title: 'Peinture salon',
      description: 'Salon',
      projectId: 'proj_1',
      workerId: 'w_1',
      workerProfessionalId: 'ICDD-W-0001',
      workerName: 'Jean Kabila',
      userId: 'uid_w1',
      role: 'worker',
      startDate: '2026-12-02',
      dueDate: '2026-12-15',
      status: 'in_progress',
      eligibleForClientReview: false,
      assignedBy: 'pm_1',
      assignedByName: 'PM 1',
    };
    const tmpTeam = makeTeam({
      id: 'team_tmp_1',
      type: 'temporary',
      leadUid: 'uid_lead_tmp',
      leadName: 'Lead Tmp',
    });

    const reas = computeMissionReassignment({
      assignment: asg,
      nextWorker: w2,
      nextTempTeam: tmpTeam,
      project: proj,
      allAssignments: [asg],
      allTeams: [permTeam, tmpTeam],
      actorUid: 'pm_1',
      actorName: 'PM 1',
      reason: 'Remplacement urgent',
      todayIso: '2026-12-10',
    });
    assert.ok(reas.projectMembershipPatch);
    assert.equal(reas.projectMembershipPatch!.assignedUids.includes('uid_w1'), false);
    assert.equal(reas.projectMembershipPatch!.assignedUids.includes('uid_w2'), true);
    assert.equal(reas.projectMembershipPatch!.assignedUids.includes('uid_lead_tmp'), true);

    // Closed mission drops worker UID on recomputeProjectAssignedUids
    const recomputed = recomputeProjectAssignedUids({
      project: proj,
      allAssignments: [{ ...asg, status: 'closed' }],
      allTeams: [tmpTeam],
    });
    assert.deepEqual(recomputed, ['pm_1', 'uid_lead_tmp']);
  });

  await test('M9-10 / M9-11: Matching & Conflict Engine ranks best trade/skill workers, blocks expired/rejected/unavailable, and requires >=10 char override on schedule conflicts', () => {
    const perfectWorker = makeWorker({ id: 'w_perf', fullName: 'Expert Peintre' });
    const expiredSkillWorker = makeWorker({
      id: 'w_exp',
      userId: 'uid_exp',
      fullName: 'Expiré',
      skillRecords: [
        {
          skillId: 'sk_peint',
          skillName: 'Peinture intérieure',
          status: 'validated',
          expiresAt: '2026-11-01',
        },
      ],
      verifiedSkills: ['Peinture intérieure'],
    });
    const unavailableWorker = makeWorker({
      id: 'w_unavail',
      userId: 'uid_unavail',
      fullName: 'Indisponible',
      availability: 'unavailable',
      unavailableUntil: '2026-12-20',
    });
    const busyConstatWorker = makeWorker({
      id: 'w_conflict',
      userId: 'uid_conflict',
      fullName: 'Déjà sur Constat',
    });

    const existingConstat: MusalaConstat = {
      id: 'cst_existing',
      constatCode: 'ICDD-V-2026-001',
      orderId: 'ord_existing',
      orderCode: 'ICDD-C-2026-001',
      siteLocation: 'Gombe',
      serviceType: 'Peinture',
      technicalBrief: 'Mesures',
      proposedDate: '2026-12-12',
      dayLabel: 'Samedi',
      timeSlot: '09:00 - 11:00',
      proposedByUid: 'cm_1',
      proposedByName: 'CM 1',
      assignedWorkerId: 'w_conflict',
      assignedWorkerUid: 'uid_conflict',
      status: 'assigned',
      assignmentHistory: [],
    };

    const ranked = rankWorkersForOperation({
      workers: [unavailableWorker, expiredSkillWorker, busyConstatWorker, perfectWorker],
      criteria: {
        operationType: 'constat',
        requiredTradeId: 'trade_peinture',
        requiredTradeName: 'Peintre Décorateur',
        requiredSkills: ['Peinture intérieure'],
        targetDate: '2026-12-12',
        timeSlot: '09:00 - 11:00',
        requireLinkedUid: true,
        todayIso: '2026-12-10',
      },
      allConstats: [existingConstat],
    });

    // Only perfectWorker is immediately eligible and ranked #1
    assert.equal(ranked[0].workerId, 'w_perf');
    assert.equal(ranked[0].eligible, true);
    assert.ok(ranked[0].score >= 60);

    const expEval = ranked.find((r) => r.workerId === 'w_exp')!;
    assert.equal(expEval.eligible, false);
    assert.equal(expEval.canOverrideWithJustification, false);
    assert.equal(expEval.blockingReasons[0].code, 'expired_required_skill');

    const unavailEval = ranked.find((r) => r.workerId === 'w_unavail')!;
    assert.equal(unavailEval.eligible, false);
    assert.equal(unavailEval.canOverrideWithJustification, false);
    assert.equal(unavailEval.blockingReasons[0].code, 'worker_unavailable');

    const conflictEval = ranked.find((r) => r.workerId === 'w_conflict')!;
    assert.equal(conflictEval.eligible, false);
    assert.equal(conflictEval.canOverrideWithJustification, true);
    assert.equal(conflictEval.blockingReasons[0].code, 'constat_slot_conflict');

    // Assigning busyConstatWorker WITHOUT >=10 char conflictOverrideReason throws
    const targetConstat: MusalaConstat = {
      ...existingConstat,
      id: 'cst_new',
      orderId: 'ord_new',
      assignedWorkerId: undefined,
      assignedWorkerUid: undefined,
      status: 'proposed',
    };
    assert.throws(
      () =>
        buildConstatTechnicianAssignmentPatch({
          constat: targetConstat,
          worker: busyConstatWorker,
          actorUid: 'pm_1',
          actorName: 'PM 1',
          nowIso: '2026-12-10T10:00:00Z',
          evaluation: conflictEval,
          conflictOverrideReason: 'Court',
        }),
      /motif/i
    );

    // Assigning busyConstatWorker WITH >=10 char override succeeds and traces justification + score
    const overridden = buildConstatTechnicianAssignmentPatch({
      constat: targetConstat,
      worker: busyConstatWorker,
      actorUid: 'pm_1',
      actorName: 'PM 1',
      nowIso: '2026-12-10T10:00:00Z',
      evaluation: conflictEval,
      conflictOverrideReason: 'Chantiers voisins sur Gombe — créneau décalé validé avec le technicien.',
    });
    assert.equal(overridden.status, 'assigned');
    assert.ok(typeof overridden.matchingScore === 'number');
    assert.match(overridden.conflictOverrideReason || '', /Gombe/);

    // Hard block (expired skill) cannot be bypassed even with a long override reason
    assert.throws(
      () =>
        buildConstatTechnicianAssignmentPatch({
          constat: targetConstat,
          worker: expiredSkillWorker,
          actorUid: 'pm_1',
          actorName: 'PM 1',
          nowIso: '2026-12-10T10:00:00Z',
          evaluation: expEval,
          conflictOverrideReason: 'Tentative de forçage sur compétence expirée interdite',
        }),
      /expirée/i
    );

    // Mission schedule conflict detection
    const existingMission: MusalaAssignment = {
      id: 'asg_m1',
      missionCode: 'ICDD-M-100',
      title: 'Travaux existants',
      description: 'Desc',
      projectId: 'proj_1',
      workerId: 'w_perf',
      workerProfessionalId: 'ICDD-W-0001',
      workerName: 'Expert Peintre',
      userId: 'uid_w1',
      role: 'worker',
      startDate: '2026-12-10',
      dueDate: '2026-12-18',
      status: 'in_progress',
      eligibleForClientReview: false,
      assignedBy: 'pm_1',
      assignedByName: 'PM 1',
    };
    const missionEval = evaluateWorkerForOperation({
      worker: perfectWorker,
      criteria: {
        operationType: 'mission',
        startDate: '2026-12-14',
        endDate: '2026-12-20',
        todayIso: '2026-12-10',
      },
      allAssignments: [existingMission],
    });
    assert.equal(missionEval.eligible, false);
    assert.equal(missionEval.canOverrideWithJustification, true);
    assert.equal(missionEval.blockingReasons[0].code, 'mission_schedule_conflict');
  });

  console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
