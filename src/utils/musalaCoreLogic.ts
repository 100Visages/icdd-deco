/**
 * Pure Operational Core Logic for ICDD Musala (Mission Master 8)
 *
 * Covers:
 * - P0-1: Bidirectional Team ↔ Worker synchronization (BOTH model), permanent-team transfer
 *         without double-assignment, Team Lead validation.
 * - P0-2: Atomic Order → Project conversion preconditions, configurable rule evaluation,
 *         traced derogation, idempotence, and strict PII/financial isolation onto MusalaProject.
 * - P0-3: Stage membership validation, active worker validation, mission reassignment history,
 *         and Decision D1 isolated Constat workflow (propose CM → assign PM → report Technician).
 *
 * Zero Firebase client imports so all functions are fast, deterministic, and unit-testable.
 */

import type {
  ConstatAssignmentHistoryEntry,
  MatchingRequestCriteria,
  MusalaAssignment,
  MusalaAssignmentHistoryEntry,
  MusalaConstat,
  MusalaOrder,
  MusalaProject,
  MusalaSettings,
  MusalaStaffDirectoryEntry,
  MusalaStage,
  MusalaTeam,
  MusalaTeamHistoryEntry,
  MusalaTrade,
  MusalaTradeHistoryEntry,
  MusalaWorker,
  SkillLevel,
  SkillValidationHistoryEntry,
  TeamMemberHistoryEntry,
  WorkerAvailability,
  WorkerEligibilityBlockingCode,
  WorkerMatchingEvaluation,
  WorkerSkillRecord,
  WorkerSkillStatus,
} from '../types/musala';
import { getConstatDayLabel } from './musalaHelpers';

// ============================================================================
// P0-1 & M9-08: TEAM LEAD SELECTION & BIDIRECTIONAL TEAM <-> WORKER SYNCHRONIZATION
// ============================================================================

export interface TeamLeadCandidate {
  uid: string;
  displayName: string;
  role: string;
  status: string;
  workerId?: string | null;
}

const AUTHORIZED_LEAD_ROLES = new Set(['owner', 'dg', 'project_manager', 'team_lead']);

export function validateTeamLeadCandidate(
  candidate: TeamLeadCandidate | null | undefined,
  linkedWorker?: Pick<MusalaWorker, 'id' | 'status' | 'fullName'> | null
): { ok: true; leadUid: string; leadName: string } | { ok: false; error: string } {
  if (!candidate || !candidate.uid || !candidate.uid.trim()) {
    return { ok: false, error: 'Sélectionnez un chef d’équipe authentifié (UID requis).' };
  }
  if (candidate.status !== 'active') {
    return {
      ok: false,
      error: `Le compte de ${candidate.displayName || candidate.uid} n’est pas actif (${candidate.status}).`,
    };
  }
  if (!AUTHORIZED_LEAD_ROLES.has(candidate.role)) {
    return {
      ok: false,
      error: `${candidate.displayName || candidate.uid} a le rôle "${candidate.role}" et ne peut pas diriger une équipe.`,
    };
  }
  if (linkedWorker && linkedWorker.status !== 'active') {
    return {
      ok: false,
      error: `Le profil travailleur lié à ${candidate.displayName || candidate.uid} a le statut "${linkedWorker.status}".`,
    };
  }
  return {
    ok: true,
    leadUid: candidate.uid.trim(),
    leadName: candidate.displayName.trim() || candidate.uid.trim(),
  };
}

function closeOpenPermanentHistory(
  history: MusalaTeamHistoryEntry[] | undefined,
  endDate: string
): MusalaTeamHistoryEntry[] {
  return (history || []).map((entry) =>
    entry.type === 'permanent' && !entry.endDate ? { ...entry, endDate } : entry
  );
}

export interface WorkerTeamSyncPlan {
  workerTeamFields: {
    teamId: string | null;
    primaryTeamName: string | null;
    primaryTeamLeadName: string | null;
    teamHistory: MusalaTeamHistoryEntry[];
  };
  teamMemberPatches: Record<string, string[]>;
}

/**
 * Computes the exact atomic patches required on both `musala_workers` and all affected
 * permanent `musala_teams` when a worker is created or transferred to `nextTeamId`.
 * Guarantees:
 * - Inactive/suspended workers cannot be assigned to an active permanent team.
 * - Target team must be permanent & active.
 * - Worker is removed from any previous permanent team(s) to prevent double assignment.
 * - Permanent team history closes prior open entry and records the new team cleanly.
 */
export function computeWorkerPermanentTeamSync(params: {
  workerId: string;
  workerStatus: MusalaWorker['status'];
  previousTeamId?: string | null;
  existingHistory?: MusalaTeamHistoryEntry[];
  nextTeamId?: string | null;
  allTeams: MusalaTeam[];
  todayIso: string;
}): WorkerTeamSyncPlan {
  const {
    workerId,
    workerStatus,
    previousTeamId,
    existingHistory,
    nextTeamId,
    allTeams,
    todayIso,
  } = params;

  const cleanNextId = (nextTeamId || '').trim() || null;
  const cleanPrevId = (previousTeamId || '').trim() || null;
  const teamMemberPatches: Record<string, string[]> = {};

  if (cleanNextId) {
    const targetTeam = allTeams.find((t) => t.id === cleanNextId);
    if (!targetTeam) {
      throw new Error(`Équipe permanente introuvable (${cleanNextId}).`);
    }
    if (targetTeam.type !== 'permanent') {
      throw new Error(
        `L’équipe "${targetTeam.name}" est temporaire. Un rattachement principal requiert une équipe permanente.`
      );
    }
    if (targetTeam.status !== 'active') {
      throw new Error(`Impossible d’affecter un travailleur à l’équipe archivée "${targetTeam.name}".`);
    }
    if (workerStatus !== 'active') {
      throw new Error(
        `Impossible d’affecter un travailleur au statut "${workerStatus}" dans une équipe active.`
      );
    }
  }

  // Remove worker from ANY other permanent team that currently lists them (prevents double-assignment)
  for (const team of allTeams) {
    if (team.type !== 'permanent') continue;
    const hasMember = (team.memberIds || []).includes(workerId);
    if (team.id === cleanNextId) {
      if (!hasMember) {
        teamMemberPatches[team.id] = Array.from(new Set([...(team.memberIds || []), workerId]));
      }
    } else if (hasMember || team.id === cleanPrevId) {
      if (hasMember) {
        teamMemberPatches[team.id] = (team.memberIds || []).filter((id) => id !== workerId);
      }
    }
  }

  // History update when team actually changed (or initial permanent assignment)
  const existingHist = existingHistory || [];
  const currentlyOpenPermanent = existingHist.find((h) => h.type === 'permanent' && !h.endDate);
  let nextHistory = existingHist;

  if (cleanNextId !== cleanPrevId || (cleanNextId && currentlyOpenPermanent?.teamId !== cleanNextId)) {
    nextHistory = closeOpenPermanentHistory(existingHist, todayIso);
    if (cleanNextId) {
      const targetTeam = allTeams.find((t) => t.id === cleanNextId)!;
      nextHistory = [
        ...nextHistory,
        {
          teamId: targetTeam.id,
          teamCode: targetTeam.teamCode,
          teamName: targetTeam.name,
          type: 'permanent',
          startDate: todayIso,
        },
      ];
    }
  }

  const nextTeam = cleanNextId ? allTeams.find((t) => t.id === cleanNextId) : undefined;

  return {
    workerTeamFields: {
      teamId: nextTeam ? nextTeam.id : null,
      primaryTeamName: nextTeam ? nextTeam.name : null,
      primaryTeamLeadName: nextTeam ? nextTeam.leadName : null,
      teamHistory: nextHistory,
    },
    teamMemberPatches,
  };
}

export interface TeamMembersSyncPlan {
  dedupedMemberIds: string[];
  workerPatches: Record<
    string,
    {
      teamId: string | null;
      primaryTeamName: string | null;
      primaryTeamLeadName: string | null;
      teamHistory: MusalaTeamHistoryEntry[];
    }
  >;
  otherPermanentTeamPatches: Record<string, string[]>;
  memberHistoryEntries: TeamMemberHistoryEntry[];
}

/**
 * Computes bidirectional atomic patches when creating or editing a `musala_teams` document
 * with `memberIds[]`.
 * - For `permanent` teams: updates each added/retained worker's `teamId`, `primaryTeamName`,
 *   `primaryTeamLeadName`, `teamHistory`; clears removed workers; removes transferred workers
 *   from their old permanent team's `memberIds[]` to avoid double permanent assignment.
 * - For `temporary` teams: preserves every worker's permanent `teamId` unchanged (BOTH model).
 * - Records `memberHistoryEntries` for team auditability.
 */
export function computeTeamMembersBidirectionalSync(params: {
  team: Pick<MusalaTeam, 'id' | 'teamCode' | 'name' | 'type' | 'status' | 'leadName'>;
  previousMemberIds: string[];
  nextMemberIds: string[];
  allWorkers: MusalaWorker[];
  allTeams: MusalaTeam[];
  todayIso: string;
  actorUid?: string;
  actorName?: string;
  reason?: string;
}): TeamMembersSyncPlan {
  const {
    team,
    previousMemberIds,
    nextMemberIds,
    allWorkers,
    allTeams,
    todayIso,
    actorUid = 'system',
    actorName = 'Système Musala',
    reason,
  } = params;
  const dedupedMemberIds = Array.from(
    new Set(nextMemberIds.map((id) => id.trim()).filter(Boolean))
  );

  const workerMap = new Map(allWorkers.map((w) => [w.id, w]));
  const prevSet = new Set(previousMemberIds);
  const nextSet = new Set(dedupedMemberIds);
  const memberHistoryEntries: TeamMemberHistoryEntry[] = [];

  // Validate newly added or retained members against active workers
  for (const wid of dedupedMemberIds) {
    const w = workerMap.get(wid);
    if (!w) {
      throw new Error(`Travailleur introuvable dans le registre (${wid}).`);
    }
    if (team.status === 'active' && w.status !== 'active' && !prevSet.has(wid)) {
      throw new Error(
        `Impossible d’ajouter ${w.fullName} (${w.professionalId}) : statut actuel "${w.status}".`
      );
    }
    if (!prevSet.has(wid)) {
      memberHistoryEntries.push({
        date: todayIso,
        workerId: w.id,
        workerName: w.fullName,
        action: 'added',
        authorUid: actorUid,
        authorName: actorName,
        ...(reason ? { reason } : {}),
      });
    }
  }

  for (const wid of prevSet) {
    if (!nextSet.has(wid)) {
      const w = workerMap.get(wid);
      memberHistoryEntries.push({
        date: todayIso,
        workerId: wid,
        workerName: w?.fullName || wid,
        action: 'removed',
        authorUid: actorUid,
        authorName: actorName,
        ...(reason ? { reason } : {}),
      });
    }
  }

  const workerPatches: TeamMembersSyncPlan['workerPatches'] = {};
  const otherPermanentTeamPatches: Record<string, string[]> = {};

  if (team.type === 'temporary') {
    // Temporary teams NEVER overwrite permanent teamId (Model BOTH)
    return {
      dedupedMemberIds,
      workerPatches,
      otherPermanentTeamPatches,
      memberHistoryEntries,
    };
  }

  // 1. Removed members -> clear their primary team link if it pointed to this team
  for (const wid of prevSet) {
    if (nextSet.has(wid)) continue;
    const w = workerMap.get(wid);
    if (!w) continue;
    if (w.teamId === team.id) {
      workerPatches[wid] = {
        teamId: null,
        primaryTeamName: null,
        primaryTeamLeadName: null,
        teamHistory: closeOpenPermanentHistory(w.teamHistory, todayIso),
      };
    }
  }

  // 2. Added or retained permanent members -> sync teamId, teamName, leadName & remove from any other permanent team
  for (const wid of dedupedMemberIds) {
    const w = workerMap.get(wid)!;
    const wasAlreadyInThisTeam = w.teamId === team.id;

    // Remove from any other permanent team holding this worker
    for (const other of allTeams) {
      if (other.id === team.id || other.type !== 'permanent') continue;
      if ((other.memberIds || []).includes(wid)) {
        const base = otherPermanentTeamPatches[other.id] ?? (other.memberIds || []);
        otherPermanentTeamPatches[other.id] = base.filter((id) => id !== wid);
      }
    }

    let nextHistory = w.teamHistory || [];
    const openPerm = nextHistory.find((h) => h.type === 'permanent' && !h.endDate);
    if (!wasAlreadyInThisTeam || openPerm?.teamId !== team.id) {
      nextHistory = [
        ...closeOpenPermanentHistory(nextHistory, todayIso),
        {
          teamId: team.id,
          teamCode: team.teamCode,
          teamName: team.name,
          type: 'permanent',
          startDate: todayIso,
          status: 'active',
          assignedByUid: actorUid,
          ...(reason ? { reason } : {}),
        },
      ];
    }

    workerPatches[wid] = {
      teamId: team.id,
      primaryTeamName: team.name,
      primaryTeamLeadName: team.leadName,
      teamHistory: nextHistory,
    };
  }

  return {
    dedupedMemberIds,
    workerPatches,
    otherPermanentTeamPatches,
    memberHistoryEntries,
  };
}

// ============================================================================
// P0-2: ATOMIC ORDER -> PROJECT CONVERSION (RULES, DEROGATION, ZERO PII LEAK)
// ============================================================================

export interface OrderPaymentSummary {
  requiredDepositPercent: number;
  referenceAmount: number;
  requiredDepositAmount: number;
  recordedPaymentTotal: number;
  remainingAmount: number;
  depositThresholdMet: boolean;
  currency: string;
}

export function computeOrderPaymentSummary(
  order: MusalaOrder,
  defaultDepositPercent = 50
): OrderPaymentSummary {
  const rawPct =
    typeof order.depositRequiredPercent === 'number' && Number.isFinite(order.depositRequiredPercent)
      ? order.depositRequiredPercent
      : typeof defaultDepositPercent === 'number' && Number.isFinite(defaultDepositPercent)
        ? defaultDepositPercent
        : 50;
  const requiredDepositPercent = Math.min(100, Math.max(0, Math.round(rawPct)));

  const referenceAmount =
    typeof order.acceptedAmount === 'number' &&
    Number.isFinite(order.acceptedAmount) &&
    order.acceptedAmount > 0
      ? order.acceptedAmount
      : typeof order.estimatedAmount === 'number' &&
          Number.isFinite(order.estimatedAmount) &&
          order.estimatedAmount > 0
        ? order.estimatedAmount
        : 0;

  const requiredDepositAmount = Math.round((referenceAmount * requiredDepositPercent) / 100);

  const historyTotal =
    Array.isArray(order.paymentHistory) && order.paymentHistory.length > 0
      ? order.paymentHistory.reduce((sum, entry) => {
          const amt = Number(entry?.amount);
          return Number.isFinite(amt) && amt > 0 ? sum + amt : sum;
        }, 0)
      : 0;

  const recordedPaymentTotal =
    Array.isArray(order.paymentHistory) && order.paymentHistory.length > 0
      ? historyTotal
      : typeof order.depositAmount === 'number' &&
          Number.isFinite(order.depositAmount) &&
          order.depositAmount > 0
        ? order.depositAmount
        : 0;

  const depositThresholdMet =
    requiredDepositPercent === 0
      ? true
      : referenceAmount > 0
        ? recordedPaymentTotal >= requiredDepositAmount && recordedPaymentTotal > 0
        : Boolean(order.depositPaid) && recordedPaymentTotal > 0;

  const remainingAmount =
    referenceAmount > 0 ? Math.max(0, referenceAmount - recordedPaymentTotal) : 0;

  return {
    requiredDepositPercent,
    referenceAmount,
    requiredDepositAmount,
    recordedPaymentTotal,
    remainingAmount,
    depositThresholdMet,
    currency: order.currency || 'USD',
  };
}

export function isValidatedQuoteTermsLocked(
  order: Pick<MusalaOrder, 'quoteAccepted' | 'acceptedAmount'>
): boolean {
  return Boolean(
    order.quoteAccepted &&
      typeof order.acceptedAmount === 'number' &&
      Number.isFinite(order.acceptedAmount) &&
      order.acceptedAmount > 0
  );
}

export function validateCmOrderFinancialUpdate(params: {
  existingOrder: MusalaOrder;
  nextAcceptedAmount?: number;
  nextQuoteAccepted?: boolean;
  nextDepositRequiredPercent?: number;
  canOverrideLockedTerms?: boolean;
}): { ok: true } | { ok: false; error: string } {
  const { existingOrder, nextAcceptedAmount, nextQuoteAccepted, nextDepositRequiredPercent, canOverrideLockedTerms } = params;
  if (canOverrideLockedTerms) return { ok: true };
  if (isValidatedQuoteTermsLocked(existingOrder)) {
    if (
      typeof nextAcceptedAmount === 'number' &&
      nextAcceptedAmount !== existingOrder.acceptedAmount
    ) {
      return {
        ok: false,
        error:
          'Le montant du devis validé et accepté est verrouillé pour le Responsable Client (seule la Direction / Propriétaire peut le réviser).',
      };
    }
    if (nextQuoteAccepted === false) {
      return {
        ok: false,
        error: 'Impossible d’annuler l’acceptation d’un devis déjà validé.',
      };
    }
    if (
      typeof nextDepositRequiredPercent === 'number' &&
      typeof existingOrder.depositRequiredPercent === 'number' &&
      nextDepositRequiredPercent !== existingOrder.depositRequiredPercent
    ) {
      return {
        ok: false,
        error: 'Le pourcentage d’acompte d’un devis accepté ne peut pas être modifié ici.',
      };
    }
  }
  return { ok: true };
}

export function validateTeamRequestInput(params: {
  type: 'help_resource' | 'add_worker' | 'replace_worker';
  projectId: string;
  reason: string;
  suggestedWorkerId?: string;
  targetWorkerId?: string;
}): { ok: true } | { ok: false; error: string } {
  if (!params.projectId.trim()) {
    return { ok: false, error: 'Sélectionnez le projet concerné.' };
  }
  const cleanReason = (params.reason || '').trim();
  if (cleanReason.length < 5 || cleanReason.length > 1500) {
    return {
      ok: false,
      error: 'Expliquez brièvement le besoin ou le motif (entre 5 et 1500 caractères).',
    };
  }
  if (params.type === 'add_worker' && !params.suggestedWorkerId?.trim()) {
    return { ok: false, error: 'Sélectionnez le travailleur à proposer.' };
  }
  if (params.type === 'replace_worker') {
    if (!params.targetWorkerId?.trim() || !params.suggestedWorkerId?.trim()) {
      return {
        ok: false,
        error: 'Sélectionnez le membre à remplacer et le remplaçant proposé.',
      };
    }
    if (params.targetWorkerId.trim() === params.suggestedWorkerId.trim()) {
      return { ok: false, error: 'Le remplaçant doit être différent du membre remplacé.' };
    }
  }
  return { ok: true };
}

export function checkOrderCommercialCompleteness(
  order: MusalaOrder,
  constats: MusalaConstat[] = []
): { complete: boolean; missingItems: string[] } {
  const missingItems: string[] = [];
  if (!order.clientName?.trim()) missingItems.push('Nom du client');
  if (!order.clientPhone?.trim() || order.clientPhone.trim().length < 5) {
    missingItems.push('Téléphone client');
  }
  if (!order.siteLocation?.trim()) missingItems.push('Lieu / commune du chantier');
  if (!order.serviceType?.trim()) missingItems.push('Type de service');
  if (!order.description?.trim() || order.description.trim().length < 5) {
    missingItems.push('Description du besoin');
  }
  const hasConstat =
    Boolean(order.constatValidated) ||
    constats.some((c) => c.orderId === order.id && c.status !== 'cancelled') ||
    (order.constatAppointments || []).length > 0;
  if (!hasConstat) {
    missingItems.push('Visite de constat (D1) non planifiée');
  }
  return { complete: missingItems.length === 0, missingItems };
}

export interface OrderConversionReadiness {
  constatCompleted: boolean;
  quoteAccepted: boolean;
  depositPaid: boolean;
  requiredDepositPercent: number;
  requiredDepositAmount: number;
  recordedPaymentTotal: number;
  referenceAmount: number;
  ruleApplied: MusalaSettings['orderToProjectRule'];
  eligibleWithoutDerogation: boolean;
  blockingReasons: string[];
}

export function evaluateOrderConversionReadiness(
  order: MusalaOrder,
  settings: Pick<MusalaSettings, 'orderToProjectRule' | 'defaultDepositPercent'>,
  constatRecords: MusalaConstat[] = []
): OrderConversionReadiness {
  const blockingReasons: string[] = [];

  if (order.status === 'project_created' || Boolean(order.convertedProjectId)) {
    blockingReasons.push(
      `Commande déjà convertie en projet (${order.convertedProjectCode || order.convertedProjectId}).`
    );
  }
  if (order.status === 'cancelled' || order.archived) {
    blockingReasons.push('Une commande annulée ou archivée ne peut pas être convertie en projet.');
  }

  const matchingConstats = constatRecords.filter((c) => c.orderId === order.id);
  const hasValidatedConstatDoc = matchingConstats.some((c) => c.status === 'validated');
  const hasPendingUnvalidatedConstatDoc = matchingConstats.some(
    (c) => c.status !== 'validated' && c.status !== 'cancelled'
  );
  const hasCompletedLegacyConstat = (order.constatAppointments || []).some(
    (c) => c.status === 'completed'
  );
  const statusPastConstat = new Set([
    'constat_completed',
    'quote_preparing',
    'quote_sent',
    'awaiting_client',
    'quote_accepted',
    'deposit_pending',
    'ready_for_project',
    'project_created',
  ]).has(order.status);

  const constatCompleted = Boolean(
    order.constatValidated ||
      hasValidatedConstatDoc ||
      (!hasPendingUnvalidatedConstatDoc && (hasCompletedLegacyConstat || statusPastConstat))
  );

  const quoteAccepted = Boolean(
    order.quoteAccepted ||
      ['quote_accepted', 'deposit_pending', 'ready_for_project', 'project_created'].includes(
        order.status
      ) ||
      (typeof order.acceptedAmount === 'number' && order.acceptedAmount > 0)
  );

  const paymentSummary = computeOrderPaymentSummary(order, settings.defaultDepositPercent ?? 50);
  const depositPaid = paymentSummary.depositThresholdMet;
  const ruleApplied = settings.orderToProjectRule || 'manual_pm_only';

  if (ruleApplied === 'deposit_required_manual') {
    if (!constatCompleted) {
      blockingReasons.push(
        'Constat terrain non validé (ou dérogation explicite motivée requise).'
      );
    }
    if (!quoteAccepted) {
      blockingReasons.push(
        'Devis non accepté par le client (ou dérogation explicite motivée requise).'
      );
    }
    if (!depositPaid) {
      if (
        paymentSummary.referenceAmount > 0 &&
        paymentSummary.recordedPaymentTotal < paymentSummary.requiredDepositAmount
      ) {
        blockingReasons.push(
          `Acompte insuffisant : ${paymentSummary.recordedPaymentTotal} / ${paymentSummary.requiredDepositAmount} ${paymentSummary.currency} (${paymentSummary.requiredDepositPercent}% requis, ou dérogation explicite motivée).`
        );
      } else {
        blockingReasons.push(
          'Aucun paiement d’acompte enregistré (ou dérogation explicite motivée requise).'
        );
      }
    }
  }

  return {
    constatCompleted,
    quoteAccepted,
    depositPaid,
    requiredDepositPercent: paymentSummary.requiredDepositPercent,
    requiredDepositAmount: paymentSummary.requiredDepositAmount,
    recordedPaymentTotal: paymentSummary.recordedPaymentTotal,
    referenceAmount: paymentSummary.referenceAmount,
    ruleApplied,
    eligibleWithoutDerogation: blockingReasons.length === 0,
    blockingReasons,
  };
}

export interface D2DerogationAuthorityInput {
  isPrimaryOwner?: boolean;
  isDg?: boolean;
  userRole?: string | null;
  sessionStatus?: string | null;
}

/**
 * Official Decision D2 financial derogation authority:
 * Strictly restricted to OWNER, DG, and PM (active session).
 * Technical secondary admins without OWNER/DG/PM role, CM, Team Lead, Worker,
 * and granular `projects.create` overrides are NEVER authorized.
 */
export function canAuthorizeD2Derogation(params: D2DerogationAuthorityInput): boolean {
  if (params.isPrimaryOwner) return true;
  if (params.sessionStatus && params.sessionStatus !== 'active') return false;
  if (params.isDg) return true;
  return params.userRole === 'dg' || params.userRole === 'project_manager';
}

export interface D2DerogationTrace {
  reason: string;
  authorUid: string;
  authorName: string;
  date: string;
  requiredDepositPercent: number;
  requiredDepositAmount: number;
  recordedPaymentTotal: number;
  currency: string;
}

export interface BuiltOrderToProjectConversion {
  projectPayload: Omit<MusalaProject, 'createdAt' | 'updatedAt'>;
  orderPatch: {
    status: 'project_created';
    convertedProjectId: string;
    convertedProjectCode: string;
    convertedByUid: string;
    convertedByName: string;
    convertedAt: string;
    conversionReason: string;
    conversionDerogation: boolean;
    conversionRuleApplied: MusalaSettings['orderToProjectRule'];
    conversionRequiredDepositPercent: number;
    conversionRequiredDepositAmount: number;
    conversionRecordedPaymentTotal: number;
    exchangeHistory: { date: string; author: string; note: string }[];
  };
  readiness: OrderConversionReadiness;
  derogationUsed: boolean;
  derogationTrace: D2DerogationTrace | null;
}

export function defaultProjectStages(todayIso: string): MusalaStage[] {
  return [
    {
      id: 'st_1',
      order: 1,
      name: 'Préparation & Logistique',
      description: 'Approvisionnement matériaux et préparation chantier',
      status: 'in_progress',
      publishedToClient: false,
      dueDate: todayIso,
    },
    {
      id: 'st_2',
      order: 2,
      name: 'Exécution technique',
      description: 'Travaux principaux sur site',
      status: 'pending',
      publishedToClient: false,
      dueDate: todayIso,
    },
    {
      id: 'st_3',
      order: 3,
      name: 'Finitions & Contrôle qualité',
      description: 'Vérification technique ICDD',
      status: 'pending',
      publishedToClient: false,
      dueDate: todayIso,
    },
    {
      id: 'st_4',
      order: 4,
      name: 'Réception & Livraison',
      description: 'Clôture chantier et avis client AFTER_MISSION',
      status: 'pending',
      publishedToClient: false,
      dueDate: todayIso,
    },
  ];
}

/**
 * Pure builder for the atomic Order → Project conversion transaction.
 * Strictly strips client PII (`clientPhone`, `clientEmail`, `clientAddress`) and financial figures
 * (`estimatedAmount`, `acceptedAmount`, `depositAmount`, `paymentHistory`) from `musala_projects`,
 * while preserving `musala_orders.exchangeHistory` and recording rule/derogation traceability.
 */
export function buildAtomicOrderToProjectConversion(params: {
  order: MusalaOrder;
  projectId: string;
  projectCode: string;
  actorUid: string;
  actorName: string;
  reason: string;
  settings: Pick<MusalaSettings, 'orderToProjectRule' | 'defaultDepositPercent'>;
  allowDerogation?: boolean;
  canUseDerogation?: boolean;
  actorAuthority?: D2DerogationAuthorityInput;
  constatRecords?: MusalaConstat[];
  mentor?: {
    mentorUid?: string;
    mentorWorkerId?: string;
    mentorName?: string;
    mentorPhone?: string;
    appointmentDate?: string;
    appointmentTimeSlot?: string;
  };
  nowIso: string;
}): BuiltOrderToProjectConversion {
  const {
    order,
    projectId,
    projectCode,
    actorUid,
    actorName,
    reason,
    settings,
    allowDerogation = false,
    canUseDerogation = false,
    actorAuthority,
    constatRecords = [],
    mentor,
    nowIso,
  } = params;

  const todayIso = nowIso.slice(0, 10);
  const effectiveCanUseDerogation = actorAuthority
    ? canAuthorizeD2Derogation(actorAuthority)
    : canUseDerogation;

  if (order.status === 'project_created' || order.convertedProjectId) {
    throw new Error(
      `Conversion refusée : la commande ${order.orderCode} possède déjà le projet ${order.convertedProjectCode || order.convertedProjectId}.`
    );
  }
  if (order.status === 'cancelled' || order.archived) {
    throw new Error('Conversion refusée : commande annulée ou archivée.');
  }

  const readiness = evaluateOrderConversionReadiness(order, settings, constatRecords);
  const trimmedReason = reason.trim();

  let derogationUsed = false;
  if (!readiness.eligibleWithoutDerogation) {
    if (!allowDerogation) {
      throw new Error(readiness.blockingReasons[0] || 'Conditions de conversion non réunies.');
    }
    if (!effectiveCanUseDerogation) {
      throw new Error(
        'Dérogation D2 refusée : seuls le DG, le Propriétaire principal ou le Project Manager peuvent autoriser une dérogation financière.'
      );
    }
    if (trimmedReason.length < 10) {
      throw new Error(
        'Une dérogation explicite requiert un motif détaillé d’au moins 10 caractères.'
      );
    }
    derogationUsed = true;
  }

  const finalReason =
    trimmedReason || 'Décision manuelle Project Manager suite à validation de la commande';

  // Pick latest validated/completed constat summary (technical only — zero PII/finances)
  const matchingConstats = constatRecords.filter((c) => c.orderId === order.id);
  const bestConstat =
    matchingConstats.find((c) => c.status === 'validated') ||
    matchingConstats.find((c) => c.status === 'completed') ||
    matchingConstats[0];
  const legacyConstat =
    (order.constatAppointments || []).find((c) => c.status === 'completed') ||
    (order.constatAppointments || [])[0];

  const constatSummary = bestConstat
    ? {
        constatId: bestConstat.id,
        date: bestConstat.proposedDate,
        dayLabel: bestConstat.dayLabel,
        workerName: bestConstat.assignedWorkerName,
        measurements: bestConstat.measurements,
        observations: bestConstat.observations,
        validated: bestConstat.status === 'validated',
      }
    : legacyConstat
      ? {
          date: legacyConstat.date,
          dayLabel: legacyConstat.dayLabel,
          workerName: legacyConstat.workerName,
          measurements: legacyConstat.measurements,
          observations: legacyConstat.observations,
          validated: legacyConstat.status === 'completed',
        }
      : undefined;

  const projectPayload: Omit<MusalaProject, 'createdAt' | 'updatedAt'> = {
    id: projectId,
    projectCode,
    name: `${order.serviceType} — ${order.clientName}`,
    description: order.description || `Projet issu de la commande ${order.orderCode}`,
    clientId: order.id,
    clientName: order.clientName,
    location: order.siteLocation || 'Kinshasa',
    serviceType: order.serviceType,
    status: 'planning',
    priority: 'normal',
    startDate: todayIso,
    targetEndDate: new Date(Date.now() + 21 * 86400000).toISOString().split('T')[0],
    managerId: actorUid,
    managerName: actorName,
    ...(mentor?.mentorUid ? { mentorUid: mentor.mentorUid } : {}),
    ...(mentor?.mentorWorkerId ? { mentorWorkerId: mentor.mentorWorkerId } : {}),
    ...(mentor?.mentorName ? { mentorName: mentor.mentorName } : {}),
    ...(mentor?.mentorPhone ? { mentorPhone: mentor.mentorPhone } : {}),
    ...(mentor?.appointmentDate ? { appointmentDate: mentor.appointmentDate } : {}),
    ...(mentor?.appointmentTimeSlot ? { appointmentTimeSlot: mentor.appointmentTimeSlot } : {}),
    teamIds: [],
    assignedUids: Array.from(
      new Set([actorUid, ...(mentor?.mentorUid ? [mentor.mentorUid] : [])])
    ),
    stages: defaultProjectStages(todayIso),
    activeStageId: 'st_1',
    progressPercentage: 0,
    sourceOrderId: order.id,
    sourceOrderCode: order.orderCode,
    ...(order.sourceQuoteId ? { sourceQuoteId: order.sourceQuoteId } : {}),
    ...(order.sourceDirectOrderId ? { sourceDirectOrderId: order.sourceDirectOrderId } : {}),
    ...(order.quoteReference ? { quoteReference: order.quoteReference } : {}),
    ...(order.mediaUrls && order.mediaUrls.length > 0 ? { mediaUrls: order.mediaUrls } : {}),
    ...(constatSummary ? { constatSummary } : {}),
    commercialReadiness: {
      constatCompleted: readiness.constatCompleted,
      quoteAccepted: readiness.quoteAccepted,
      depositPaid: readiness.depositPaid,
    },
    conversionMeta: {
      convertedAt: nowIso,
      convertedByUid: actorUid,
      convertedByName: actorName,
      conversionReason: finalReason,
      ruleApplied: readiness.ruleApplied,
      derogationUsed,
      requiredDepositPercent: readiness.requiredDepositPercent,
    },
  };

  const currency = order.currency || 'USD';
  const traceLabel = derogationUsed
    ? `Conversion en projet ${projectCode} AVEC DÉROGATION D2 (${finalReason} | Seuil: ${readiness.requiredDepositPercent}% / ${readiness.requiredDepositAmount} ${currency} | Encaissé: ${readiness.recordedPaymentTotal} ${currency}).`
    : `Convertie manuellement en projet ${projectCode} (${finalReason}).`;

  const orderPatch = {
    status: 'project_created' as const,
    convertedProjectId: projectId,
    convertedProjectCode: projectCode,
    convertedByUid: actorUid,
    convertedByName: actorName,
    convertedAt: nowIso,
    conversionReason: finalReason,
    conversionDerogation: derogationUsed,
    conversionRuleApplied: readiness.ruleApplied,
    conversionRequiredDepositPercent: readiness.requiredDepositPercent,
    conversionRequiredDepositAmount: readiness.requiredDepositAmount,
    conversionRecordedPaymentTotal: readiness.recordedPaymentTotal,
    exchangeHistory: [
      ...(order.exchangeHistory || []),
      {
        date: todayIso,
        author: actorName,
        note: traceLabel,
      },
    ],
  };

  const derogationTrace: D2DerogationTrace | null = derogationUsed
    ? {
        reason: finalReason,
        authorUid: actorUid,
        authorName: actorName,
        date: nowIso,
        requiredDepositPercent: readiness.requiredDepositPercent,
        requiredDepositAmount: readiness.requiredDepositAmount,
        recordedPaymentTotal: readiness.recordedPaymentTotal,
        currency,
      }
    : null;

  return {
    projectPayload,
    orderPatch,
    readiness,
    derogationUsed,
    derogationTrace,
  };
}

// ============================================================================
// P0-3: PROJECT STAGES, ASSIGNMENTS & DECISION D1 CONSTAT ISOLATION
// ============================================================================

export function validateTaskStageMembership(
  project: Pick<MusalaProject, 'id' | 'name' | 'stages'> | undefined,
  stageId: string
): MusalaStage {
  if (!project) {
    throw new Error('Projet introuvable pour cette tâche.');
  }
  if (!project.stages || project.stages.length === 0) {
    throw new Error(`Le projet "${project.name}" ne contient aucune étape configurée.`);
  }
  const cleanStageId = (stageId || '').trim();
  const stage = project.stages.find((s) => s.id === cleanStageId);
  if (!stage) {
    throw new Error(
      `L’étape sélectionnée ("${cleanStageId || 'vide'}") n’appartient pas au projet "${project.name}".`
    );
  }
  return stage;
}

export function validateWorkerAssignable(
  worker: MusalaWorker | undefined,
  options?: { requireLinkedUid?: boolean }
): MusalaWorker {
  if (!worker) {
    throw new Error('Travailleur introuvable dans le registre.');
  }
  if (worker.status !== 'active') {
    throw new Error(
      `Affectation impossible : ${worker.fullName} (${worker.professionalId}) a le statut "${worker.status}".`
    );
  }
  if (options?.requireLinkedUid && !worker.userId) {
    throw new Error(
      `Affectation impossible : ${worker.fullName} (${worker.professionalId}) n’est lié à aucun compte Firebase Auth.`
    );
  }
  return worker;
}

export function computeMissionReassignment(params: {
  assignment: MusalaAssignment;
  nextWorker: MusalaWorker;
  nextTempTeam?: MusalaTeam;
  project?: MusalaProject;
  allAssignments?: MusalaAssignment[];
  allTeams?: MusalaTeam[];
  evaluation?: WorkerMatchingEvaluation;
  conflictOverrideReason?: string;
  actorUid: string;
  actorName: string;
  reason: string;
  todayIso: string;
}): {
  assignmentPatch: Partial<MusalaAssignment>;
  projectMembershipPatch?: { assignedUids: string[]; teamIds: string[] };
} {
  const {
    assignment,
    nextWorker,
    nextTempTeam,
    project,
    allAssignments,
    allTeams,
    evaluation,
    conflictOverrideReason,
    actorUid,
    actorName,
    reason,
    todayIso,
  } = params;

  validateWorkerAssignable(nextWorker);
  if (evaluation && !evaluation.eligible) {
    const hasHardNonOverridable = evaluation.blockingReasons.some(
      (b) => b.code !== 'constat_slot_conflict' && b.code !== 'mission_schedule_conflict'
    );
    const trimmedOverride = (conflictOverrideReason || '').trim();
    if (hasHardNonOverridable || !evaluation.canOverrideWithJustification || trimmedOverride.length < 10) {
      throw new Error(
        evaluation.blockingReasons[0]?.message ||
          'Travailleur non éligible pour cette réaffectation.'
      );
    }
  }
  const cleanReason = reason.trim() || 'Réaffectation opérationnelle';

  const historyEntry: MusalaAssignmentHistoryEntry = {
    date: todayIso,
    workerId: nextWorker.id,
    workerProfessionalId: nextWorker.professionalId,
    workerUid: nextWorker.userId || '',
    workerName: nextWorker.fullName,
    ...(nextTempTeam ? { temporaryTeamId: nextTempTeam.id } : {}),
    assignedByUid: actorUid,
    assignedByName: actorName,
    reason: cleanReason,
  };

  const prevHistory: MusalaAssignmentHistoryEntry[] = assignment.assignmentHistory?.length
    ? assignment.assignmentHistory
    : [
        {
          date: assignment.startDate || todayIso,
          workerId: assignment.workerId,
          workerProfessionalId: assignment.workerProfessionalId,
          workerUid: assignment.userId,
          workerName: assignment.workerName,
          ...(assignment.temporaryTeamId ? { temporaryTeamId: assignment.temporaryTeamId } : {}),
          assignedByUid: assignment.assignedBy,
          assignedByName: assignment.assignedByName || 'Project Manager',
          reason: 'Affectation initiale',
        },
      ];

  const assignmentPatch: Partial<MusalaAssignment> = {
    workerId: nextWorker.id,
    workerProfessionalId: nextWorker.professionalId || nextWorker.id,
    workerName: nextWorker.fullName,
    workerPhotoUrl: nextWorker.photoUrl,
    userId: nextWorker.userId || '',
    ...(nextTempTeam
      ? {
          temporaryTeamId: nextTempTeam.id,
          temporaryTeamName: nextTempTeam.name,
          teamLeadUid: nextTempTeam.leadUid || assignment.teamLeadUid,
          teamLeadName: nextTempTeam.leadName || assignment.teamLeadName,
        }
      : {}),
    ...(evaluation
      ? {
          matchingScore: evaluation.score,
          selectionJustification: evaluation.justifications.join(' • '),
        }
      : {}),
    ...(conflictOverrideReason?.trim() ? { conflictOverrideReason: conflictOverrideReason.trim() } : {}),
    assignmentHistory: [...prevHistory, historyEntry],
  };

  let projectMembershipPatch: { assignedUids: string[]; teamIds: string[] } | undefined;
  if (project) {
    const nextTeamIds = Array.from(
      new Set([
        ...(project.teamIds || []),
        ...(nextTempTeam ? [nextTempTeam.id] : []),
        ...(nextWorker.teamId ? [nextWorker.teamId] : []),
      ])
    );

    if (allAssignments && allTeams) {
      const updatedAssignments = allAssignments.map((a) =>
        a.id === assignment.id ? { ...a, ...assignmentPatch } : a
      );
      const nextAssignedUids = recomputeProjectAssignedUids({
        project: { ...project, teamIds: nextTeamIds },
        allAssignments: updatedAssignments,
        allTeams,
      });
      projectMembershipPatch = { assignedUids: nextAssignedUids, teamIds: nextTeamIds };
    } else {
      const nextAssignedUids = Array.from(
        new Set([
          ...(project.assignedUids || []),
          ...(nextWorker.userId ? [nextWorker.userId] : []),
          ...(nextTempTeam?.leadUid ? [nextTempTeam.leadUid] : []),
        ])
      );
      projectMembershipPatch = { assignedUids: nextAssignedUids, teamIds: nextTeamIds };
    }
  }

  return { assignmentPatch, projectMembershipPatch };
}

/**
 * Decision D1: CM creates/proposes a technical Constat visit (Mardi/Jeudi/Samedi)
 * with strictly non-financial, non-PII technical brief.
 */
export function buildConstatProposalPayload(params: {
  id: string;
  constatCode: string;
  order: MusalaOrder;
  proposedDate: string;
  timeSlot: string;
  technicalBrief: string;
  proposerUid: string;
  proposerName: string;
}): Omit<MusalaConstat, 'createdAt' | 'updatedAt'> {
  const { id, constatCode, order, proposedDate, timeSlot, technicalBrief, proposerUid, proposerName } =
    params;

  const dayLabel = getConstatDayLabel(proposedDate);
  if (!dayLabel) {
    throw new Error('Jour invalide : les constats sont autorisés uniquement Mardi, Jeudi et Samedi.');
  }
  const cleanBrief = technicalBrief.trim() || order.description || `Constat technique — ${order.serviceType}`;

  return {
    id,
    constatCode,
    orderId: order.id,
    orderCode: order.orderCode,
    siteLocation: order.siteLocation || 'Kinshasa',
    serviceType: order.serviceType,
    category: order.category || 'Décoration',
    technicalBrief: cleanBrief.slice(0, 1200),
    proposedDate,
    dayLabel,
    timeSlot: (timeSlot || '09:00 - 11:00').trim(),
    proposedByUid: proposerUid,
    proposedByName: proposerName,
    status: 'proposed',
    assignmentHistory: [],
  };
}

/**
 * Decision D1: PM selects / assigns / reassigns an active technician (must have Firebase UID)
 * to a Constat site visit with full reassignment trace.
 */
export function buildConstatTechnicianAssignmentPatch(params: {
  constat: MusalaConstat;
  worker: MusalaWorker;
  actorUid: string;
  actorName: string;
  reason?: string;
  nowIso: string;
  evaluation?: WorkerMatchingEvaluation;
  conflictOverrideReason?: string;
}): Partial<MusalaConstat> {
  const {
    constat,
    worker,
    actorUid,
    actorName,
    reason,
    nowIso,
    evaluation,
    conflictOverrideReason,
  } = params;
  validateWorkerAssignable(worker, { requireLinkedUid: true });

  if (constat.status === 'validated' || constat.status === 'cancelled') {
    throw new Error(`Impossible de réaffecter un constat au statut "${constat.status}".`);
  }

  if (evaluation && !evaluation.eligible) {
    const hasHardNonOverridable = evaluation.blockingReasons.some(
      (b) => b.code !== 'constat_slot_conflict' && b.code !== 'mission_schedule_conflict'
    );
    const trimmedOverride = (conflictOverrideReason || '').trim();
    if (hasHardNonOverridable || !evaluation.canOverrideWithJustification) {
      throw new Error(
        evaluation.blockingReasons[0]?.message ||
          'Technicien non éligible pour ce constat (blocage bloquant non dérogeable).'
      );
    }
    if (trimmedOverride.length < 10) {
      throw new Error(
        `${evaluation.blockingReasons[0]?.message || 'Conflit horaire détecté.'} Un motif explicite d’au moins 10 caractères est requis pour confirmer cette dérogation.`
      );
    }
  }

  const historyEntry: ConstatAssignmentHistoryEntry = {
    date: nowIso.slice(0, 10),
    workerId: worker.id,
    workerProfessionalId: worker.professionalId,
    workerUid: worker.userId!,
    workerName: worker.fullName,
    assignedByUid: actorUid,
    assignedByName: actorName,
    reason: reason?.trim() || (constat.assignedWorkerId ? 'Réaffectation PM' : 'Affectation initiale PM'),
  };

  const isReassignment = Boolean(constat.assignedWorkerId && constat.assignedWorkerId !== worker.id);

  return {
    assignedWorkerId: worker.id,
    assignedWorkerProfessionalId: worker.professionalId || worker.id,
    assignedWorkerUid: worker.userId!,
    assignedWorkerName: worker.fullName,
    assignedByUid: actorUid,
    assignedByName: actorName,
    assignedAt: nowIso,
    assignmentHistory: [...(constat.assignmentHistory || []), historyEntry],
    status: isReassignment ? 'rescheduled' : 'assigned',
    ...(evaluation
      ? {
          matchingScore: evaluation.score,
          selectionJustification: evaluation.justifications.join(' • '),
        }
      : {}),
    ...(conflictOverrideReason?.trim() ? { conflictOverrideReason: conflictOverrideReason.trim() } : {}),
  };
}

// ============================================================================
// M9-01: OFFICIAL TRADES REGISTRY (`musala_trades`)
// ============================================================================

export function validateAndBuildTradePayload(params: {
  input: {
    id?: string;
    code: string;
    name: string;
    category: string;
    description: string;
    associatedSkillIds?: string[];
    associatedSkills: string[];
    requiredQualifications?: string[];
    validationCriteria?: string;
    defaultSkillLevel?: SkillLevel;
    status?: 'active' | 'inactive';
  };
  existingTrade?: MusalaTrade | null;
  allTrades: MusalaTrade[];
  actorUid: string;
  actorName: string;
  isPrimaryOwner: boolean;
  nowIso: string;
}): Omit<MusalaTrade, 'createdAt' | 'updatedAt'> {
  const { input, existingTrade, allTrades, actorUid, actorName, isPrimaryOwner, nowIso } = params;

  if (!isPrimaryOwner) {
    throw new Error(
      'Accès refusé : seul le Propriétaire principal (OWNER) peut créer ou modifier le référentiel des métiers.'
    );
  }

  const cleanCode = (input.code || '').trim().toUpperCase();
  const cleanName = (input.name || '').trim();
  const cleanCategory = (input.category || 'Technique').trim();
  const cleanDesc = (input.description || '').trim();

  if (!/^[A-Z0-9_-]{3,24}$/.test(cleanCode)) {
    throw new Error('Code métier invalide (3 à 24 caractères alphanumériques, tirets ou underscores).');
  }
  if (cleanName.length < 2 || cleanName.length > 100) {
    throw new Error('Le nom du métier doit contenir entre 2 et 100 caractères.');
  }

  const duplicateCode = allTrades.find(
    (t) => t.id !== existingTrade?.id && t.code.trim().toUpperCase() === cleanCode
  );
  if (duplicateCode) {
    throw new Error(`Le code métier "${cleanCode}" existe déjà (${duplicateCode.name}).`);
  }

  const duplicateName = allTrades.find(
    (t) => t.id !== existingTrade?.id && t.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicateName) {
    throw new Error(`Le métier "${cleanName}" existe déjà (${duplicateName.code}).`);
  }

  const cleanedSkills = Array.from(
    new Set((input.associatedSkills || []).map((s) => s.trim()).filter(Boolean))
  );
  const cleanedQuals = Array.from(
    new Set((input.requiredQualifications || []).map((q) => q.trim()).filter(Boolean))
  );

  const historyEntry: MusalaTradeHistoryEntry = {
    date: nowIso,
    authorUid: actorUid,
    authorName: actorName,
    authorRole: 'owner',
    action: existingTrade ? 'updated' : 'created',
    note: existingTrade ? `Mise à jour du métier ${cleanName}` : `Création du métier ${cleanName}`,
  };

  return {
    id: existingTrade?.id || input.id || `trade_${cleanCode.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    code: cleanCode,
    name: cleanName,
    category: cleanCategory,
    description: cleanDesc,
    associatedSkillIds: input.associatedSkillIds || existingTrade?.associatedSkillIds || [],
    associatedSkills: cleanedSkills,
    requiredQualifications: cleanedQuals,
    validationCriteria: (input.validationCriteria || '').trim(),
    defaultSkillLevel: input.defaultSkillLevel || existingTrade?.defaultSkillLevel || 'intermediaire',
    status: input.status || existingTrade?.status || 'active',
    approvalStatus: existingTrade?.approvalStatus || 'draft',
    ...(existingTrade?.approvedByDgUid ? { approvedByDgUid: existingTrade.approvedByDgUid } : {}),
    ...(existingTrade?.approvedByDgName ? { approvedByDgName: existingTrade.approvedByDgName } : {}),
    ...(existingTrade?.approvedAt ? { approvedAt: existingTrade.approvedAt } : {}),
    createdByUid: existingTrade?.createdByUid || actorUid,
    createdByName: existingTrade?.createdByName || actorName,
    updatedByUid: actorUid,
    updatedByName: actorName,
    history: [...(existingTrade?.history || []), historyEntry],
  };
}

export function buildDgTradeApprovalPatch(params: {
  trade: MusalaTrade;
  nextApprovalStatus: 'approved' | 'archived';
  actorUid: string;
  actorName: string;
  isDg: boolean;
  isPrimaryOwner?: boolean;
  note?: string;
  nowIso: string;
}): Partial<MusalaTrade> {
  const { trade, nextApprovalStatus, actorUid, actorName, isDg, isPrimaryOwner, note, nowIso } = params;
  if (!isDg && !isPrimaryOwner) {
    throw new Error(
      'Accès refusé : la validation métier du référentiel appartient à la Direction Générale (DG) ou au Propriétaire.'
    );
  }
  const entry: MusalaTradeHistoryEntry = {
    date: nowIso,
    authorUid: actorUid,
    authorName: actorName,
    authorRole: isPrimaryOwner ? 'owner' : 'dg',
    action: nextApprovalStatus === 'approved' ? 'approved' : 'archived',
    note: note?.trim() || (nextApprovalStatus === 'approved' ? 'Validé par la DG' : 'Archivé par la DG'),
  };
  return {
    approvalStatus: nextApprovalStatus,
    approvedByDgUid: actorUid,
    approvedByDgName: actorName,
    approvedAt: nowIso,
    history: [...(trade.history || []), entry],
  };
}

export function buildTradeStatusChangePatch(params: {
  trade: MusalaTrade;
  nextStatus: 'active' | 'inactive';
  actorUid: string;
  actorName: string;
  isPrimaryOwner: boolean;
  reason?: string;
  nowIso: string;
}): Partial<MusalaTrade> {
  const { trade, nextStatus, actorUid, actorName, isPrimaryOwner, reason, nowIso } = params;
  if (!isPrimaryOwner) {
    throw new Error('Seul le Propriétaire principal (OWNER) peut activer ou désactiver un métier.');
  }
  const entry: MusalaTradeHistoryEntry = {
    date: nowIso,
    authorUid: actorUid,
    authorName: actorName,
    authorRole: 'owner',
    action: nextStatus === 'active' ? 'reactivated' : 'deactivated',
    note:
      reason?.trim() ||
      (nextStatus === 'inactive'
        ? 'Désactivation sûre — historique travailleurs/missions préservé'
        : 'Réactivation du métier'),
  };
  return {
    status: nextStatus,
    updatedByUid: actorUid,
    updatedByName: actorName,
    history: [...(trade.history || []), entry],
  };
}

export function resolveWorkerTradeSelection(params: {
  primaryTradeId?: string;
  functionTitle?: string;
  trades: MusalaTrade[];
}): {
  primaryTradeId?: string;
  primaryTradeCode?: string;
  primaryTradeName?: string;
  functionTitle: string;
} {
  const byId = params.primaryTradeId
    ? params.trades.find((t) => t.id === params.primaryTradeId)
    : undefined;
  const byName =
    !byId && params.functionTitle
      ? params.trades.find(
          (t) => t.name.trim().toLowerCase() === params.functionTitle!.trim().toLowerCase()
        )
      : undefined;
  const matched = byId || byName;
  if (matched) {
    return {
      primaryTradeId: matched.id,
      primaryTradeCode: matched.code,
      primaryTradeName: matched.name,
      functionTitle: matched.name,
    };
  }
  return {
    ...(params.primaryTradeId ? { primaryTradeId: params.primaryTradeId } : {}),
    functionTitle: (params.functionTitle || 'Technicien polyvalent').trim(),
  };
}

// ============================================================================
// M9-03 / M9-05: STRUCTURED SKILLS LIFECYCLE, EXPIRATION & AUDIT TRAIL
// ============================================================================

export function isWorkerSkillCurrentlyValid(
  record: Pick<WorkerSkillRecord, 'status' | 'expiresAt'>,
  todayIso = new Date().toISOString().slice(0, 10)
): boolean {
  if (record.status !== 'validated') return false;
  if (record.expiresAt && record.expiresAt.trim() && record.expiresAt.trim() < todayIso) {
    return false;
  }
  return true;
}

export function getEffectiveSkillStatus(
  record: WorkerSkillRecord,
  todayIso = new Date().toISOString().slice(0, 10)
): WorkerSkillStatus {
  if (
    (record.status === 'validated' || record.status === 'verified') &&
    record.expiresAt &&
    record.expiresAt.trim() &&
    record.expiresAt.trim() < todayIso
  ) {
    return 'expired';
  }
  return record.status;
}

export function computeDerivedVerifiedSkills(
  skillRecords: WorkerSkillRecord[] | undefined,
  legacyVerifiedSkills?: string[],
  todayIso = new Date().toISOString().slice(0, 10)
): string[] {
  if (Array.isArray(skillRecords)) {
    return Array.from(
      new Set(
        skillRecords
          .filter((r) => isWorkerSkillCurrentlyValid(r, todayIso))
          .map((r) => r.skillName.trim())
          .filter(Boolean)
      )
    );
  }
  return Array.from(new Set((legacyVerifiedSkills || []).map((s) => s.trim()).filter(Boolean)));
}

/**
 * Allows an authenticated worker to declare or attach supporting evidence to their own skills.
 * Strictly preserves any existing PM/DG/OWNER validation decisions (`verified`, `validated`,
 * `rejected`, `expired`) so a worker can NEVER self-validate or erase rejections.
 */
export function buildWorkerSkillDeclarationUpdate(params: {
  worker: MusalaWorker;
  skillName: string;
  tradeId?: string;
  level?: SkillLevel;
  evidenceNote?: string;
  evidenceUrl?: string;
  actorUid: string;
  actorName: string;
  nowIso: string;
}): {
  skills: string[];
  skillRecords: WorkerSkillRecord[];
  verifiedSkills: string[];
} {
  const { worker, skillName, tradeId, level, evidenceNote, evidenceUrl, actorUid, actorName, nowIso } =
    params;

  if (!worker.userId || worker.userId !== actorUid) {
    throw new Error('Seul le travailleur propriétaire du profil peut déclarer ses compétences.');
  }

  const cleanSkill = skillName.trim();
  if (cleanSkill.length < 2 || cleanSkill.length > 80) {
    throw new Error('Le nom de compétence doit contenir entre 2 et 80 caractères.');
  }

  const hasEvidence = Boolean(evidenceNote?.trim() || evidenceUrl?.trim());
  const nextStatus: WorkerSkillStatus = hasEvidence ? 'documented' : 'declared';
  const existing = [...(worker.skillRecords || [])];
  const idx = existing.findIndex(
    (r) => r.skillName.trim().toLowerCase() === cleanSkill.toLowerCase()
  );

  if (idx >= 0) {
    const prev = existing[idx];
    // Preserve validated/verified unless explicitly re-documenting after rejection/expiration
    if (prev.status === 'validated' || prev.status === 'verified') {
      throw new Error(
        `La compétence "${prev.skillName}" est déjà ${prev.status === 'validated' ? 'validée' : 'vérifiée'}.`
      );
    }
    const histEntry: SkillValidationHistoryEntry = {
      date: nowIso,
      authorUid: actorUid,
      authorName: actorName,
      authorRole: 'worker',
      previousStatus: prev.status,
      newStatus: nextStatus,
      reason: hasEvidence ? 'Pièce justificative ajoutée par le travailleur' : 'Compétence re-déclarée',
      ...(evidenceNote?.trim() ? { evidence: evidenceNote.trim() } : {}),
    };
    existing[idx] = {
      ...prev,
      ...(tradeId ? { tradeId } : {}),
      ...(level ? { level } : {}),
      ...(evidenceNote?.trim() ? { evidenceNote: evidenceNote.trim() } : {}),
      ...(evidenceUrl?.trim() ? { evidenceUrl: evidenceUrl.trim() } : {}),
      status: nextStatus,
      validationHistory: [...(prev.validationHistory || []), histEntry],
    };
  } else {
    const skillId = `sk_${cleanSkill.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`;
    const newRecord: WorkerSkillRecord = {
      skillId,
      skillName: cleanSkill,
      ...(tradeId ? { tradeId } : {}),
      ...(level ? { level } : {}),
      status: nextStatus,
      ...(evidenceNote?.trim() ? { evidenceNote: evidenceNote.trim() } : {}),
      ...(evidenceUrl?.trim() ? { evidenceUrl: evidenceUrl.trim() } : {}),
      declaredAt: nowIso.slice(0, 10),
      validationHistory: [
        {
          date: nowIso,
          authorUid: actorUid,
          authorName: actorName,
          authorRole: 'worker',
          previousStatus: null,
          newStatus: nextStatus,
          reason: hasEvidence ? 'Déclaration avec justificatif' : 'Déclaration initiale travailleur',
          ...(evidenceNote?.trim() ? { evidence: evidenceNote.trim() } : {}),
        },
      ],
    };
    existing.push(newRecord);
  }

  const nextSkills = Array.from(new Set([...(worker.skills || []), cleanSkill]));
  const verifiedSkills = computeDerivedVerifiedSkills(
    existing,
    worker.verifiedSkills,
    nowIso.slice(0, 10)
  );

  return {
    skills: nextSkills,
    skillRecords: existing,
    verifiedSkills,
  };
}

export function canValidateWorkerSkills(params: {
  isPrimaryOwner?: boolean;
  isDg?: boolean;
  userRole?: string | null;
  sessionStatus?: string | null;
  explicitPermissions?: string[];
}): boolean {
  if (params.isPrimaryOwner) return true;
  if (params.sessionStatus && params.sessionStatus !== 'active') return false;
  if (params.isDg || params.userRole === 'dg' || params.userRole === 'project_manager') return true;
  // Technical admin is NOT automatically authorized unless explicit skills.validate grant exists
  return Boolean(params.explicitPermissions?.includes('skills.validate'));
}

export function buildSkillValidationTransition(params: {
  worker: MusalaWorker;
  skillName: string;
  nextStatus: Extract<WorkerSkillStatus, 'verified' | 'validated' | 'rejected' | 'expired'>;
  actorUid: string;
  actorName: string;
  actorRole: string;
  authority: {
    isPrimaryOwner?: boolean;
    isDg?: boolean;
    userRole?: string | null;
    sessionStatus?: string | null;
    explicitPermissions?: string[];
  };
  reason?: string;
  expiresAt?: string;
  level?: SkillLevel;
  nowIso: string;
}): {
  skills: string[];
  skillRecords: WorkerSkillRecord[];
  verifiedSkills: string[];
} {
  const {
    worker,
    skillName,
    nextStatus,
    actorUid,
    actorName,
    actorRole,
    authority,
    reason,
    expiresAt,
    level,
    nowIso,
  } = params;

  if (!canValidateWorkerSkills(authority)) {
    throw new Error(
      'Accès refusé : seuls le Project Manager, le DG ou le Propriétaire peuvent valider, refuser ou expirer une compétence.'
    );
  }

  const cleanSkill = skillName.trim();
  const cleanReason = (reason || '').trim();
  if (nextStatus === 'rejected' && cleanReason.length < 5) {
    throw new Error('Un motif d’au moins 5 caractères est obligatoire pour refuser une compétence.');
  }
  if (expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt.trim())) {
    throw new Error('Format de date d’expiration invalide (attendu YYYY-MM-DD).');
  }

  const records = [...(worker.skillRecords || [])];
  const idx = records.findIndex(
    (r) => r.skillName.trim().toLowerCase() === cleanSkill.toLowerCase()
  );

  const prevRecord = idx >= 0 ? records[idx] : null;
  const histEntry: SkillValidationHistoryEntry = {
    date: nowIso,
    authorUid: actorUid,
    authorName: actorName,
    authorRole: actorRole,
    previousStatus: prevRecord?.status || null,
    newStatus: nextStatus,
    reason:
      cleanReason ||
      (nextStatus === 'validated'
        ? 'Compétence validée'
        : nextStatus === 'verified'
          ? 'Compétence vérifiée sur pièces/terrain'
          : 'Compétence marquée expirée'),
  };

  const updatedRecord: WorkerSkillRecord = {
    skillId:
      prevRecord?.skillId ||
      `sk_${cleanSkill.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`,
    skillName: prevRecord?.skillName || cleanSkill,
    ...(prevRecord?.tradeId ? { tradeId: prevRecord.tradeId } : {}),
    ...(level || prevRecord?.level ? { level: level || prevRecord?.level } : {}),
    status: nextStatus,
    ...(prevRecord?.evidenceNote ? { evidenceNote: prevRecord.evidenceNote } : {}),
    ...(prevRecord?.evidenceUrl ? { evidenceUrl: prevRecord.evidenceUrl } : {}),
    ...(expiresAt !== undefined
      ? expiresAt.trim()
        ? { expiresAt: expiresAt.trim() }
        : {}
      : prevRecord?.expiresAt
        ? { expiresAt: prevRecord.expiresAt }
        : {}),
    declaredAt: prevRecord?.declaredAt || nowIso.slice(0, 10),
    validatedByUid: actorUid,
    validatedByName: actorName,
    validatedByRole: actorRole,
    validatedAt: nowIso,
    ...(nextStatus === 'rejected' ? { rejectionReason: cleanReason } : {}),
    validationHistory: [...(prevRecord?.validationHistory || []), histEntry],
  };

  if (idx >= 0) {
    records[idx] = updatedRecord;
  } else {
    records.push(updatedRecord);
  }

  const nextSkills = Array.from(new Set([...(worker.skills || []), updatedRecord.skillName]));
  const verifiedSkills = computeDerivedVerifiedSkills(
    records,
    worker.verifiedSkills,
    nowIso.slice(0, 10)
  );

  return {
    skills: nextSkills,
    skillRecords: records,
    verifiedSkills,
  };
}

// ============================================================================
// M9-04 & M9-16: BIDIRECTIONAL 1-TO-1 SYNC (users.workerId <-> musala_workers.userId)
// ============================================================================

export interface UserWorkerLinkSyncPlan {
  userWorkerId: string | null;
  workersToClearUserId: string[];
  usersToClearWorkerId: string[];
  workerToAttach: { workerId: string; userId: string } | null;
}

export function computeUserWorkerBidirectionalLinkPlan(params: {
  targetUser: { uid: string; role: string; status: string; workerId?: string | null };
  nextRole: string;
  nextStatus: string;
  requestedWorkerId?: string | null;
  allWorkers: Array<Pick<MusalaWorker, 'id' | 'userId' | 'fullName' | 'status'>>;
  allUsers: Array<{ uid: string; workerId?: string | null }>;
}): UserWorkerLinkSyncPlan {
  const { targetUser, nextRole, nextStatus, requestedWorkerId, allWorkers, allUsers } = params;
  const cleanRequested = (requestedWorkerId || '').trim() || null;

  // Demoting to client automatically detaches any worker profile link
  const effectiveWorkerId =
    nextRole === 'client' ? null : cleanRequested;

  if (cleanRequested && nextRole === 'client') {
    throw new Error(
      'Impossible de lier un profil travailleur interne à un compte au rôle "client".'
    );
  }
  if (effectiveWorkerId && nextStatus !== 'active') {
    throw new Error(
      `Impossible de lier un profil travailleur à un compte au statut "${nextStatus}".`
    );
  }

  if (effectiveWorkerId) {
    const exists = allWorkers.some((w) => w.id === effectiveWorkerId);
    if (!exists) {
      throw new Error(`Profil travailleur introuvable (${effectiveWorkerId}).`);
    }
  }

  // Clear userId from any worker currently pointing to targetUser.uid (unless it is effectiveWorkerId)
  const workersToClearUserId = allWorkers
    .filter(
      (w) =>
        w.id !== effectiveWorkerId &&
        (w.userId === targetUser.uid || w.id === targetUser.workerId)
    )
    .map((w) => w.id);

  // Clear workerId from any OTHER user currently pointing to effectiveWorkerId (1-to-1 invariant)
  const usersToClearWorkerId = effectiveWorkerId
    ? allUsers
        .filter((u) => u.uid !== targetUser.uid && u.workerId === effectiveWorkerId)
        .map((u) => u.uid)
    : [];

  return {
    userWorkerId: effectiveWorkerId,
    workersToClearUserId: Array.from(new Set(workersToClearUserId)),
    usersToClearWorkerId: Array.from(new Set(usersToClearWorkerId)),
    workerToAttach: effectiveWorkerId ? { workerId: effectiveWorkerId, userId: targetUser.uid } : null,
  };
}

// ============================================================================
// M9-09 & M9-16: PROJECT MEMBERSHIP & TEMPORARY TEAM HISTORY CLEANUP
// ============================================================================

export function recomputeProjectAssignedUids(params: {
  project: Pick<MusalaProject, 'id' | 'managerId' | 'teamIds'>;
  allAssignments: MusalaAssignment[];
  allTeams: MusalaTeam[];
}): string[] {
  const { project, allAssignments, allTeams } = params;
  const uidSet = new Set<string>();
  if (project.managerId) uidSet.add(project.managerId);

  for (const asg of allAssignments) {
    if (asg.projectId !== project.id) continue;
    if (asg.status === 'closed') continue;
    if (asg.userId) uidSet.add(asg.userId);
    if (asg.teamLeadUid) uidSet.add(asg.teamLeadUid);
  }

  for (const tid of project.teamIds || []) {
    const team = allTeams.find((t) => t.id === tid);
    if (team?.leadUid && team.status === 'active') {
      uidSet.add(team.leadUid);
    }
  }

  return Array.from(uidSet);
}

export function closeTemporaryTeamAssignmentHistory(
  history: MusalaTeamHistoryEntry[] | undefined,
  params: {
    teamId?: string;
    missionCode?: string;
    projectId?: string;
    endDate: string;
    status: 'completed' | 'removed';
    reason?: string;
  }
): MusalaTeamHistoryEntry[] {
  return (history || []).map((entry) => {
    if (entry.type !== 'temporary' || entry.endDate) return entry;
    const matchesTeam = params.teamId ? entry.teamId === params.teamId : true;
    const matchesMission = params.missionCode ? entry.missionCode === params.missionCode : true;
    const matchesProj = params.projectId ? entry.projectId === params.projectId : true;
    if (matchesTeam && matchesMission && matchesProj) {
      return {
        ...entry,
        endDate: params.endDate,
        status: params.status,
        ...(params.reason ? { reason: params.reason } : {}),
      };
    }
    return entry;
  });
}

// ============================================================================
// M9-10 & M9-11: MATCHING ENGINE & CONFLICT DETECTION (CONSTATS + MISSIONS)
// ============================================================================

function dateRangesOverlap(aStart?: string, aEnd?: string, bStart?: string, bEnd?: string): boolean {
  if (!aStart || !bStart) return false;
  const s1 = aStart.slice(0, 10);
  const e1 = (aEnd || aStart).slice(0, 10);
  const s2 = bStart.slice(0, 10);
  const e2 = (bEnd || bStart).slice(0, 10);
  return s1 <= e2 && s2 <= e1;
}

export function evaluateWorkerForOperation(params: {
  worker: MusalaWorker;
  criteria: MatchingRequestCriteria;
  allAssignments?: MusalaAssignment[];
  allConstats?: MusalaConstat[];
  allTeams?: MusalaTeam[];
}): WorkerMatchingEvaluation {
  const { worker, criteria, allAssignments = [], allConstats = [], allTeams = [] } = params;
  const todayIso = criteria.todayIso || new Date().toISOString().slice(0, 10);
  const availability =
    worker.availability || (worker.status === 'on_leave' ? 'on_leave' : 'available');

  const blockingReasons: { code: WorkerEligibilityBlockingCode; message: string }[] = [];
  const warnings: string[] = [];
  const justifications: string[] = [];
  const matchedValidatedSkills: string[] = [];
  const missingOrInvalidSkills: string[] = [];

  // 1. Hard blocks: inactive/suspended status
  if (worker.status !== 'active') {
    blockingReasons.push({
      code: 'worker_inactive',
      message: `Statut travailleur bloquant (${worker.status}).`,
    });
  }

  // 2. Hard block: Auth UID required (especially constats & tracked missions)
  if (criteria.requireLinkedUid && !worker.userId) {
    blockingReasons.push({
      code: 'missing_auth_uid',
      message: 'Compte Firebase Auth non lié (UID requis pour accès terrain).',
    });
  }

  // 3. Hard block: explicit unavailability / leave
  const targetDate = (criteria.targetDate || criteria.startDate || '').slice(0, 10);
  if (
    availability === 'on_leave' ||
    availability === 'unavailable' ||
    (worker.unavailableUntil && targetDate && worker.unavailableUntil >= targetDate)
  ) {
    blockingReasons.push({
      code: 'worker_unavailable',
      message:
        availability === 'on_leave'
          ? 'Travailleur en congé.'
          : worker.unavailableUntil
            ? `Indisponible jusqu’au ${worker.unavailableUntil}.`
            : 'Travailleur marqué indisponible.',
    });
  } else if (availability === 'busy') {
    warnings.push('Disponibilité marquée "Occupé (chantier)".');
  }

  // 4. Required skills validation (rejected / expired NEVER valid!)
  const validSkillsSet = new Set(
    computeDerivedVerifiedSkills(worker.skillRecords, worker.verifiedSkills, todayIso).map((s) =>
      s.toLowerCase()
    )
  );
  const recordsMap = new Map(
    (worker.skillRecords || []).map((r) => [r.skillName.trim().toLowerCase(), r])
  );

  for (const reqSkill of criteria.requiredSkills || []) {
    const cleanReq = reqSkill.trim();
    if (!cleanReq) continue;
    const key = cleanReq.toLowerCase();
    const rec = recordsMap.get(key);
    const hasProtectedVerifiedArray = Array.isArray(worker.verifiedSkills);
    if (rec) {
      const effStatus = getEffectiveSkillStatus(rec, todayIso);
      const inProtectedVerified =
        !hasProtectedVerifiedArray ||
        worker.verifiedSkills!.some((s) => s.trim().toLowerCase() === key);
      if (effStatus === 'validated' && inProtectedVerified) {
        matchedValidatedSkills.push(cleanReq);
      } else if (effStatus === 'expired') {
        missingOrInvalidSkills.push(cleanReq);
        blockingReasons.push({
          code: 'expired_required_skill',
          message: `Compétence requise expirée : ${cleanReq}.`,
        });
      } else if (effStatus === 'rejected') {
        missingOrInvalidSkills.push(cleanReq);
        blockingReasons.push({
          code: 'rejected_required_skill',
          message: `Compétence requise refusée : ${cleanReq}.`,
        });
      } else {
        missingOrInvalidSkills.push(cleanReq);
        blockingReasons.push({
          code: 'missing_required_skill',
          message: `Compétence requise non validée (${effStatus}) : ${cleanReq}.`,
        });
      }
    } else if (validSkillsSet.has(key)) {
      matchedValidatedSkills.push(cleanReq);
    } else {
      missingOrInvalidSkills.push(cleanReq);
      blockingReasons.push({
        code: 'missing_required_skill',
        message: `Compétence requise manquante ou non validée : ${cleanReq}.`,
      });
    }
  }

  // 5. Conflict detection against active constats & missions
  const activeConstats = allConstats.filter(
    (c) =>
      c.id !== criteria.ignoreConstatId &&
      c.status !== 'validated' &&
      c.status !== 'cancelled' &&
      (c.assignedWorkerId === worker.id || (worker.userId && c.assignedWorkerUid === worker.userId))
  );

  const activeMissions = allAssignments.filter(
    (m) =>
      m.id !== criteria.ignoreAssignmentId &&
      m.status !== 'validated' &&
      m.status !== 'closed' &&
      m.workerId === worker.id
  );

  if (criteria.operationType === 'constat' && criteria.targetDate) {
    const sameDateConstat = activeConstats.find((c) => c.proposedDate === criteria.targetDate);
    if (sameDateConstat) {
      const sameSlot =
        !criteria.timeSlot ||
        !sameDateConstat.timeSlot ||
        sameDateConstat.timeSlot.trim() === criteria.timeSlot.trim();
      if (sameSlot) {
        blockingReasons.push({
          code: 'constat_slot_conflict',
          message: `Conflit constat le ${criteria.targetDate} (${sameDateConstat.timeSlot}) sur ${sameDateConstat.orderCode}.`,
        });
      } else {
        warnings.push(
          `Déjà planifié sur un autre créneau constat le ${criteria.targetDate} (${sameDateConstat.timeSlot}).`
        );
      }
    }
    const overlappingMission = activeMissions.find((m) =>
      dateRangesOverlap(criteria.targetDate, criteria.targetDate, m.startDate, m.dueDate)
    );
    if (overlappingMission) {
      warnings.push(`Mission active en parallèle (${overlappingMission.missionCode}).`);
    }
  }

  if (criteria.operationType === 'mission' && (criteria.startDate || criteria.targetDate)) {
    const winStart = criteria.startDate || criteria.targetDate!;
    const winEnd = criteria.endDate || winStart;
    const overlappingMission = activeMissions.find((m) =>
      dateRangesOverlap(winStart, winEnd, m.startDate, m.dueDate)
    );
    if (overlappingMission) {
      blockingReasons.push({
        code: 'mission_schedule_conflict',
        message: `Conflit de planning avec la mission ${overlappingMission.missionCode} (${overlappingMission.startDate} → ${overlappingMission.dueDate}).`,
      });
    }
    const overlappingConstat = activeConstats.find((c) =>
      dateRangesOverlap(winStart, winEnd, c.proposedDate, c.proposedDate)
    );
    if (overlappingConstat) {
      warnings.push(`Visite de constat prévue le ${overlappingConstat.proposedDate}.`);
    }
  }

  // 6. Weighted ranking score
  let score = 0;

  const reqTradeId = (criteria.requiredTradeId || '').trim();
  const reqTradeName = (criteria.requiredTradeName || criteria.serviceType || '').trim().toLowerCase();
  const workerTradeName = (worker.primaryTradeName || worker.functionTitle || '').trim().toLowerCase();

  if (
    (reqTradeId && worker.primaryTradeId === reqTradeId) ||
    (reqTradeName && workerTradeName && (workerTradeName === reqTradeName || workerTradeName.includes(reqTradeName) || reqTradeName.includes(workerTradeName)))
  ) {
    score += 35;
    justifications.push(`Métier principal aligné (${worker.primaryTradeName || worker.functionTitle})`);
  } else if (
    (reqTradeId && (worker.secondaryTradeIds || []).includes(reqTradeId)) ||
    (reqTradeName &&
      [...(worker.secondarySpecialties || []), worker.specialty || ''].some((s) =>
        s.toLowerCase().includes(reqTradeName)
      ))
  ) {
    score += 15;
    justifications.push('Spécialité secondaire compatible');
  }

  if ((criteria.requiredSkills || []).length > 0) {
    const ratio = matchedValidatedSkills.length / criteria.requiredSkills!.length;
    score += Math.round(ratio * 25);
    if (matchedValidatedSkills.length > 0) {
      justifications.push(
        `Compétences validées : ${matchedValidatedSkills.join(', ')}`
      );
    }
  } else if (validSkillsSet.size > 0) {
    score += 10;
    justifications.push(`${validSkillsSet.size} compétence(s) validée(s)`);
  }

  if (availability === 'available') {
    score += 10;
    justifications.push('Disponible immédiatement');
  }

  const levelBonus: Record<SkillLevel, number> = {
    junior: 2,
    intermediaire: 4,
    senior: 6,
    expert: 8,
  };
  if (worker.skillLevel) {
    score += levelBonus[worker.skillLevel] || 0;
  }
  if ((worker.experienceYears || 0) >= 5) {
    score += 2;
  }

  if (criteria.preferredTeamId && worker.teamId === criteria.preferredTeamId) {
    score += 10;
    justifications.push(`Membre équipe permanente (${worker.primaryTeamName || criteria.preferredTeamId})`);
  }
  if (criteria.preferredTemporaryTeamId) {
    const tempTeam = allTeams.find((t) => t.id === criteria.preferredTemporaryTeamId);
    if (tempTeam && (tempTeam.memberIds || []).includes(worker.id)) {
      score += 10;
      justifications.push(`Affecté à l’équipe temporaire (${tempTeam.name})`);
    }
  }

  // Workload penalty
  score = Math.max(0, score - activeMissions.length * 5);

  const hasNonOverridable = blockingReasons.some(
    (b) => b.code !== 'constat_slot_conflict' && b.code !== 'mission_schedule_conflict'
  );
  const eligible = blockingReasons.length === 0;
  const canOverrideWithJustification = !eligible && !hasNonOverridable;

  return {
    workerId: worker.id,
    workerProfessionalId: worker.professionalId,
    workerName: worker.fullName,
    ...(worker.userId ? { userId: worker.userId } : {}),
    functionTitle: worker.primaryTradeName || worker.functionTitle,
    ...(worker.primaryTradeId ? { primaryTradeId: worker.primaryTradeId } : {}),
    availability,
    status: worker.status,
    eligible,
    canOverrideWithJustification,
    score,
    blockingReasons,
    warnings,
    justifications,
    matchedValidatedSkills,
    missingOrInvalidSkills,
    activeMissionCount: activeMissions.length,
    activeConstatCount: activeConstats.length,
  };
}

export function rankWorkersForOperation(params: {
  workers: MusalaWorker[];
  criteria: MatchingRequestCriteria;
  allAssignments?: MusalaAssignment[];
  allConstats?: MusalaConstat[];
  allTeams?: MusalaTeam[];
}): WorkerMatchingEvaluation[] {
  return params.workers
    .map((worker) =>
      evaluateWorkerForOperation({
        worker,
        criteria: params.criteria,
        allAssignments: params.allAssignments,
        allConstats: params.allConstats,
        allTeams: params.allTeams,
      })
    )
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.workerName.localeCompare(b.workerName);
    });
}

// ============================================================================
// WORKER WORKSPACE PROFILE RESOLUTION & TEST RECORD DETECTION
// ============================================================================

const TEST_NAME_REGEX =
  /\b(compte\s*test|travailleur\s*test|worker\s*test|test\s*worker|test\s*user|utilisateur\s*test|compte\s*demo|demo\s*worker|test)\b/i;
const TEST_EMAIL_REGEX =
  /^(test|demo)([._+-][a-z0-9]*)?@|@(example\.com|test\.com|icdd\.test)$/i;
const TEST_ID_REGEX = /^(w_test|test_|icdd-w-test)/i;

export function isTestUserAccount(account: {
  displayName?: string | null;
  email?: string | null;
}): boolean {
  const name = (account.displayName || '').trim();
  const email = (account.email || '').trim().toLowerCase();
  if (name && TEST_NAME_REGEX.test(name)) return true;
  if (email && TEST_EMAIL_REGEX.test(email)) return true;
  return false;
}

export function isTestWorkerRecord(
  worker: Partial<
    Pick<MusalaWorker, 'id' | 'professionalId' | 'fullName' | 'firstName' | 'lastName' | 'email'>
  >
): boolean {
  const id = (worker.id || '').trim();
  const proId = (worker.professionalId || '').trim();
  if ((id && TEST_ID_REGEX.test(id)) || (proId && TEST_ID_REGEX.test(proId))) {
    return true;
  }
  const names = [worker.fullName, worker.firstName, worker.lastName]
    .map((v) => (v || '').trim())
    .filter(Boolean);
  if (names.some((n) => TEST_NAME_REGEX.test(n))) return true;
  const email = (worker.email || '').trim().toLowerCase();
  if (email && TEST_EMAIL_REGEX.test(email)) return true;
  return false;
}

export interface ResolvedWorkerWorkspaceProfile {
  mode: 'own' | 'supervision' | 'unlinked';
  activeWorker: MusalaWorker | null;
  realWorkers: MusalaWorker[];
  detectedTestWorkers: MusalaWorker[];
}

export function resolveWorkerWorkspaceProfile(params: {
  workers: MusalaWorker[];
  currentUid?: string;
  isSupervisionReader: boolean;
  selectedSupervisionWorkerId?: string;
}): ResolvedWorkerWorkspaceProfile {
  const { workers, currentUid, isSupervisionReader, selectedSupervisionWorkerId } = params;

  const detectedTestWorkers = workers.filter((w) => isTestWorkerRecord(w));
  const realWorkers = workers
    .filter((w) => !isTestWorkerRecord(w))
    .sort((a, b) => {
      const aActive = a.status === 'active' ? 1 : 0;
      const bActive = b.status === 'active' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const aLinked = a.userId ? 1 : 0;
      const bLinked = b.userId ? 1 : 0;
      if (aLinked !== bLinked) return bLinked - aLinked;
      return (a.fullName || '').localeCompare(b.fullName || '');
    });

  const ownWorker = currentUid
    ? workers.find((w) => w.userId === currentUid) || null
    : null;

  if (ownWorker) {
    return {
      mode: 'own',
      activeWorker: ownWorker,
      realWorkers,
      detectedTestWorkers: isSupervisionReader ? detectedTestWorkers : [],
    };
  }

  if (isSupervisionReader) {
    const picked =
      (selectedSupervisionWorkerId
        ? realWorkers.find((w) => w.id === selectedSupervisionWorkerId) || null
        : null) ||
      realWorkers[0] ||
      null;
    return {
      mode: 'supervision',
      activeWorker: picked,
      realWorkers,
      detectedTestWorkers,
    };
  }

  return {
    mode: 'unlinked',
    activeWorker: null,
    realWorkers: [],
    detectedTestWorkers: [],
  };
}

// ============================================================================
// WORKER PROVISIONING & UNIFIED TEAM CANDIDATE RESOLUTION (USERS role=='worker')
// ============================================================================

export function buildDeterministicWorkerId(uid: string): string {
  const cleaned = uid.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || 'user';
  return `w_${cleaned}`.slice(0, 128);
}

export function buildProvisionedWorkerFromUser(params: {
  uid: string;
  workerId?: string;
  professionalId: string;
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  photoUrl?: string | null;
  primaryTradeId?: string;
  primaryTradeCode?: string;
  primaryTradeName?: string;
  functionTitle?: string;
  specialty?: string;
  secondarySpecialties?: string[];
  skills?: string[];
  availability?: WorkerAvailability;
  teamId?: string;
  hireDate?: string;
}): MusalaWorker {
  const nameFromParts = [params.firstName?.trim(), params.lastName?.trim()]
    .filter(Boolean)
    .join(' ')
    .trim();
  const emailHandle = (params.email || '').split('@')[0]?.trim() || '';
  const resolvedFullName = (
    (params.displayName || '').trim() ||
    nameFromParts ||
    emailHandle ||
    'Travailleur ICDD'
  ).slice(0, 120);

  const availability: WorkerAvailability = params.availability || 'available';
  const resolvedTitle = (
    (params.functionTitle || '').trim() ||
    (params.primaryTradeName || '').trim() ||
    'Technicien polyvalent'
  ).slice(0, 120);

  return {
    id: params.workerId || buildDeterministicWorkerId(params.uid),
    professionalId: params.professionalId,
    userId: params.uid,
    fullName: resolvedFullName,
    ...(params.firstName?.trim() ? { firstName: params.firstName.trim().slice(0, 80) } : {}),
    ...(params.lastName?.trim() ? { lastName: params.lastName.trim().slice(0, 80) } : {}),
    photoUrl: (params.photoUrl || '').trim(),
    functionTitle: resolvedTitle,
    ...(params.primaryTradeId ? { primaryTradeId: params.primaryTradeId } : {}),
    ...(params.primaryTradeCode ? { primaryTradeCode: params.primaryTradeCode } : {}),
    ...(params.primaryTradeName ? { primaryTradeName: params.primaryTradeName } : {}),
    specialty: (params.specialty || '').trim() || 'Travaux & finition',
    secondarySpecialties: params.secondarySpecialties || [],
    skills: params.skills || [],
    verifiedSkills: [],
    skillLevel: 'intermediaire',
    availability,
    phone: (params.phone || '').trim() || '+243',
    email: (params.email || '').trim(),
    status: availability === 'on_leave' ? 'on_leave' : 'active',
    hireDate: params.hireDate || new Date().toISOString().split('T')[0],
    ...(params.teamId ? { teamId: params.teamId } : {}),
    teamHistory: [],
  };
}

export interface TeamWorkerCandidate {
  kind: 'worker_doc' | 'worker_user';
  selectionKey: string;
  workerId: string | null;
  uid: string | null;
  displayName: string;
  professionalId?: string;
  functionTitle: string;
  email?: string;
  phone?: string;
  photoUrl?: string;
  teamId?: string;
  primaryTeamName?: string;
  status: string;
  needsProvisioning: boolean;
}

export function resolveTeamWorkerCandidates(params: {
  workers: MusalaWorker[];
  staffDirectory?: MusalaStaffDirectoryEntry[];
  users?: Array<{
    uid: string;
    displayName?: string | null;
    email?: string | null;
    phone?: string | null;
    photoUrl?: string | null;
    role: string;
    status: string;
    workerId?: string | null;
  }>;
  currentMemberIds?: string[];
}): TeamWorkerCandidate[] {
  const { workers, staffDirectory = [], users = [], currentMemberIds = [] } = params;
  const currentSet = new Set(currentMemberIds);

  const workerIds = new Set(workers.map((w) => w.id));
  const linkedUids = new Set(
    workers.map((w) => (w.userId || '').trim()).filter(Boolean)
  );

  const workerDocCandidates: TeamWorkerCandidate[] = workers
    .filter((w) => !isTestWorkerRecord(w) || currentSet.has(w.id))
    .map((w) => ({
      kind: 'worker_doc' as const,
      selectionKey: w.id,
      workerId: w.id,
      uid: w.userId || null,
      displayName: w.fullName,
      professionalId: w.professionalId,
      functionTitle: w.primaryTradeName || w.functionTitle || 'Technicien',
      email: w.email,
      phone: w.phone,
      photoUrl: w.photoUrl,
      teamId: w.teamId,
      primaryTeamName: w.primaryTeamName,
      status: w.status,
      needsProvisioning: false,
    }));

  const mergedUsers = new Map<
    string,
    {
      uid: string;
      displayName: string;
      email?: string;
      phone?: string;
      photoUrl?: string;
      role: string;
      status: string;
      workerId: string | null;
    }
  >();

  for (const s of staffDirectory) {
    mergedUsers.set(s.uid, {
      uid: s.uid,
      displayName: s.displayName || s.uid,
      role: s.role,
      status: s.status,
      workerId: s.workerId ?? null,
    });
  }
  for (const u of users) {
    mergedUsers.set(u.uid, {
      uid: u.uid,
      displayName: (u.displayName || u.email || u.uid).trim(),
      email: u.email || undefined,
      phone: u.phone || undefined,
      photoUrl: u.photoUrl || undefined,
      role: u.role,
      status: u.status,
      workerId: u.workerId ?? null,
    });
  }

  const userCandidates: TeamWorkerCandidate[] = [];
  for (const u of mergedUsers.values()) {
    if (u.status !== 'active' || u.role !== 'worker') continue;
    if (isTestUserAccount({ displayName: u.displayName, email: u.email })) continue;
    if (linkedUids.has(u.uid)) continue;
    if (u.workerId && workerIds.has(u.workerId)) continue;

    userCandidates.push({
      kind: 'worker_user',
      selectionKey: `user:${u.uid}`,
      workerId: null,
      uid: u.uid,
      displayName: u.displayName,
      functionTitle: 'Compte Travailleur (prêt à intégrer)',
      email: u.email,
      phone: u.phone,
      photoUrl: u.photoUrl,
      status: u.status,
      needsProvisioning: true,
    });
  }

  workerDocCandidates.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
  userCandidates.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));

  return [...workerDocCandidates, ...userCandidates];
}

export interface OrderDeletionEligibility {
  canRequestDeletion: boolean;
  canCancelRequest: boolean;
  canAuthorizeAsPm: boolean;
  canDeleteNow: boolean;
  isConvertedToProject: boolean;
  isCreatedByCaller: boolean;
  status: 'not_eligible' | 'idle' | 'pending_pm' | 'authorized_pm';
  reasonIfBlocked?: string;
}

/**
 * Pure business logic evaluating whether a MusalaOrder can be deleted by its Commercial creator
 * (strictly requiring Project Manager / DG / Owner authorization and non-converted state).
 */
export function evaluateOrderDeletionEligibility(params: {
  order: MusalaOrder;
  callerUid?: string | null;
  isAdmin?: boolean;
  isPrimaryOwner?: boolean;
  isDg?: boolean;
  userRole?: string | null;
}): OrderDeletionEligibility {
  const { order, callerUid, isAdmin, isPrimaryOwner, isDg, userRole } = params;
  const isConvertedToProject = Boolean(order.convertedProjectId || order.status === 'project_created');
  const isCreatedByCaller = Boolean(callerUid && order.ownerUid === callerUid);
  const isPmAuthority = Boolean(
    isPrimaryOwner || isDg || isAdmin || userRole === 'project_manager' || userRole === 'dg'
  );
  const isCmCreator = Boolean(userRole === 'customer_manager' && isCreatedByCaller);

  if (isConvertedToProject) {
    return {
      canRequestDeletion: false,
      canCancelRequest: false,
      canAuthorizeAsPm: false,
      canDeleteNow: Boolean(isPrimaryOwner || isAdmin),
      isConvertedToProject: true,
      isCreatedByCaller,
      status: 'not_eligible',
      reasonIfBlocked: 'Commande déjà convertie en projet : suppression bloquée pour préserver le chantier.',
    };
  }

  const authorized = Boolean(order.deletionAuthorizedByPm);
  const requested = Boolean(order.deletionRequested);

  const canDeleteNow = Boolean(isPrimaryOwner || isAdmin || (isCmCreator && authorized));
  const canRequestDeletion = Boolean(isCmCreator && !requested && !authorized);
  const canCancelRequest = Boolean(isCmCreator && requested && !authorized);
  const canAuthorizeAsPm = Boolean(isPmAuthority && requested && !authorized);

  if (!isCmCreator && !isPmAuthority) {
    return {
      canRequestDeletion: false,
      canCancelRequest: false,
      canAuthorizeAsPm: false,
      canDeleteNow: false,
      isConvertedToProject: false,
      isCreatedByCaller,
      status: 'not_eligible',
      reasonIfBlocked: 'Seul le responsable commercial ayant créé cette commande peut demander sa suppression.',
    };
  }

  return {
    canRequestDeletion,
    canCancelRequest,
    canAuthorizeAsPm,
    canDeleteNow,
    isConvertedToProject: false,
    isCreatedByCaller,
    status: authorized ? 'authorized_pm' : requested ? 'pending_pm' : 'idle',
    reasonIfBlocked:
      isCmCreator && !authorized
        ? requested
          ? 'En attente de l’autorisation du Project Manager.'
          : 'La suppression nécessite une demande puis l’autorisation du Project Manager.'
        : undefined,
  };
}

