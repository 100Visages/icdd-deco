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
  MusalaAssignment,
  MusalaAssignmentHistoryEntry,
  MusalaConstat,
  MusalaOrder,
  MusalaProject,
  MusalaSettings,
  MusalaStage,
  MusalaTeam,
  MusalaTeamHistoryEntry,
  MusalaWorker,
} from '../types/musala';
import { getConstatDayLabel } from './musalaHelpers';

// ============================================================================
// P0-1: TEAM LEAD SELECTION & BIDIRECTIONAL TEAM <-> WORKER SYNCHRONIZATION
// ============================================================================

export interface TeamLeadCandidate {
  uid: string;
  displayName: string;
  role: string;
  status: string;
  workerId?: string | null;
}

const AUTHORIZED_LEAD_ROLES = new Set(['admin', 'project_manager', 'team_lead']);

export function validateTeamLeadCandidate(
  candidate: TeamLeadCandidate | null | undefined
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
}

/**
 * Computes bidirectional atomic patches when creating or editing a `musala_teams` document
 * with `memberIds[]`.
 * - For `permanent` teams: updates each added/retained worker's `teamId`, `primaryTeamName`,
 *   `primaryTeamLeadName`, `teamHistory`; clears removed workers; removes transferred workers
 *   from their old permanent team's `memberIds[]` to avoid double permanent assignment.
 * - For `temporary` teams: preserves every worker's permanent `teamId` unchanged (BOTH model).
 */
export function computeTeamMembersBidirectionalSync(params: {
  team: Pick<MusalaTeam, 'id' | 'teamCode' | 'name' | 'type' | 'status' | 'leadName'>;
  previousMemberIds: string[];
  nextMemberIds: string[];
  allWorkers: MusalaWorker[];
  allTeams: MusalaTeam[];
  todayIso: string;
}): TeamMembersSyncPlan {
  const { team, previousMemberIds, nextMemberIds, allWorkers, allTeams, todayIso } = params;
  const dedupedMemberIds = Array.from(
    new Set(nextMemberIds.map((id) => id.trim()).filter(Boolean))
  );

  const workerMap = new Map(allWorkers.map((w) => [w.id, w]));
  const prevSet = new Set(previousMemberIds);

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
  }

  const workerPatches: TeamMembersSyncPlan['workerPatches'] = {};
  const otherPermanentTeamPatches: Record<string, string[]> = {};

  if (team.type === 'temporary') {
    // Temporary teams NEVER overwrite permanent teamId (Model BOTH)
    return { dedupedMemberIds, workerPatches, otherPermanentTeamPatches };
  }

  const nextSet = new Set(dedupedMemberIds);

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

  return { dedupedMemberIds, workerPatches, otherPermanentTeamPatches };
}

// ============================================================================
// P0-2: ATOMIC ORDER -> PROJECT CONVERSION (RULES, DEROGATION, ZERO PII LEAK)
// ============================================================================

export interface OrderPaymentSummary {
  requiredDepositPercent: number;
  referenceAmount: number;
  requiredDepositAmount: number;
  recordedPaymentTotal: number;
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

  return {
    requiredDepositPercent,
    referenceAmount,
    requiredDepositAmount,
    recordedPaymentTotal,
    depositThresholdMet,
    currency: order.currency || 'USD',
  };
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
    teamIds: [],
    assignedUids: [actorUid],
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
  actorUid: string;
  actorName: string;
  reason: string;
  todayIso: string;
}): {
  assignmentPatch: Partial<MusalaAssignment>;
  projectMembershipPatch?: { assignedUids: string[]; teamIds: string[] };
} {
  const { assignment, nextWorker, nextTempTeam, project, actorUid, actorName, reason, todayIso } =
    params;

  validateWorkerAssignable(nextWorker);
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
    assignmentHistory: [...prevHistory, historyEntry],
  };

  let projectMembershipPatch: { assignedUids: string[]; teamIds: string[] } | undefined;
  if (project) {
    const nextAssignedUids = Array.from(
      new Set([
        ...(project.assignedUids || []),
        ...(nextWorker.userId ? [nextWorker.userId] : []),
        ...(nextTempTeam?.leadUid ? [nextTempTeam.leadUid] : []),
      ])
    );
    const nextTeamIds = Array.from(
      new Set([
        ...(project.teamIds || []),
        ...(nextTempTeam ? [nextTempTeam.id] : []),
        ...(nextWorker.teamId ? [nextWorker.teamId] : []),
      ])
    );
    projectMembershipPatch = { assignedUids: nextAssignedUids, teamIds: nextTeamIds };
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
}): Partial<MusalaConstat> {
  const { constat, worker, actorUid, actorName, reason, nowIso } = params;
  validateWorkerAssignable(worker, { requireLinkedUid: true });

  if (constat.status === 'validated' || constat.status === 'cancelled') {
    throw new Error(`Impossible de réaffecter un constat au statut "${constat.status}".`);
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
  };
}
