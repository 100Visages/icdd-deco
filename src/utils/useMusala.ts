import { useState, useEffect } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  writeBatch,
  Timestamp,
  serverTimestamp,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { PRIMARY_OWNER_UID, useAuth } from '../context/AuthContext';
import { UserProfile, UserProfileStatus, UserRole } from '../types';
import {
  DEFAULT_SEED_TRADES,
  EligibleReviewTarget,
  MusalaActivityLog,
  MusalaAssignment,
  MusalaCashConfig,
  MusalaCashEntry,
  MusalaCashEntryType,
  MusalaCashPaymentMethod,
  MusalaClientAccess,
  MusalaClientView,
  MusalaConstat,
  MusalaCurrencyDef,
  MusalaNotification,
  MusalaOrder,
  MusalaOrderPaymentEntry,
  MusalaPermission,
  MusalaPositionRequest,
  MusalaProgressReport,
  MusalaProject,
  MusalaSettings,
  MusalaSkillDefinition,
  MusalaStaffDirectoryEntry,
  MusalaTask,
  MusalaTeam,
  MusalaTeamRequest,
  MusalaTeamRequestType,
  MusalaTrade,
  MusalaUserPermissionsDoc,
  MusalaWorker,
  MusalaWorkerReview,
  MissionStatus,
  PublishedClientMessage,
  SkillLevel,
  WorkerAvailability,
  WorkerMatchingEvaluation,
  WorkerSkillStatus,
} from '../types/musala';
import {
  generateSecretAccessToken,
  generateWorkerCode,
  ORDER_STATUS_LABELS,
  sha256Hex,
} from './musalaHelpers';
import { omitUndefined } from './firestoreClean';
import {
  buildAtomicOrderToProjectConversion,
  buildConstatProposalPayload,
  buildConstatTechnicianAssignmentPatch,
  buildDeterministicWorkerId,
  buildDgTradeApprovalPatch,
  buildProvisionedWorkerFromUser,
  buildSkillValidationTransition,
  buildTradeStatusChangePatch,
  buildWorkerSkillDeclarationUpdate,
  closeTemporaryTeamAssignmentHistory,
  computeMissionReassignment,
  computeOrderPaymentSummary,
  computeTeamMembersBidirectionalSync,
  computeUserWorkerBidirectionalLinkPlan,
  computeWorkerPermanentTeamSync,
  evaluateOrderDeletionEligibility,
  isTestUserAccount,
  recomputeProjectAssignedUids,
  validateAndBuildTradePayload,
  validateCmOrderFinancialUpdate,
  validateTaskStageMembership,
  validateTeamRequestInput,
  validateWorkerAssignable,
} from './musalaCoreLogic';
import {
  buildWorkerSelfUpdatePayload,
  canApproveSpecificPositionRequest,
  canReviewPositionRequests,
  validatePositionRequestInput,
  WorkerSelfEditablePayload,
} from './profileAccess';

const VALID_AUDIT_ROLES = new Set([
  'owner',
  'dg',
  'admin',
  'project_manager',
  'customer_manager',
  'team_lead',
  'worker',
  'staff',
]);

/**
 * Allocates a unique yearly Musala order code (e.g. ICDD-C-2026-001) atomically
 * via the transactional Firestore counter `app_settings/counters`.
 */
export async function allocateNextOrderCode(): Promise<string> {
  const year = new Date().getFullYear();
  const seqField = `orderSeq_${year}`;
  const counterRef = doc(db, 'app_settings', 'counters');
  const nextSeq = await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const prev = Number(snap.exists() ? snap.data()?.[seqField] || 0 : 0);
    const next = prev + 1;
    tx.set(counterRef, { [seqField]: next, updatedAt: serverTimestamp() }, { merge: true });
    return next;
  });
  return `ICDD-C-${year}-${String(nextSeq).padStart(3, '0')}`;
}

function logListenerError(error: unknown, operationType: OperationType, path: string): string {
  const errCode = (error as { code?: string })?.code;
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`Firestore listener error [${operationType} ${path}]:`, errCode || message, {
    uid: auth.currentUser?.uid ?? null,
  });
  return errCode === 'permission-denied'
    ? 'Permissions insuffisantes pour accéder à ces données.'
    : message;
}

// ============================================================================
// IMMUTABLE AUDIT LOG WRITER
// ============================================================================
export async function logMusalaActivity(params: {
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  actorName?: string;
  actorRole?: string;
  beforeSummary?: string;
  afterSummary?: string;
  result?: 'success' | 'error';
}): Promise<{ ok: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { ok: false, error: 'Non authentifié' };
  const resolvedRole =
    currentUser.uid === PRIMARY_OWNER_UID
      ? 'owner'
      : params.actorRole && VALID_AUDIT_ROLES.has(params.actorRole)
      ? params.actorRole
      : 'staff';
  try {
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(
      doc(db, 'musala_activity_logs', logId),
      omitUndefined({
        id: logId,
        actorId: currentUser.uid,
        actorName: (params.actorName || currentUser.displayName || currentUser.email || 'Utilisateur').slice(0, 120),
        actorRole: resolvedRole,
        action: params.action.slice(0, 100),
        resourceType: params.resourceType.slice(0, 80),
        resourceId: params.resourceId.slice(0, 128),
        details: params.details.slice(0, 1000),
        ...(params.beforeSummary ? { beforeSummary: params.beforeSummary.slice(0, 300) } : {}),
        ...(params.afterSummary ? { afterSummary: params.afterSummary.slice(0, 300) } : {}),
        result: params.result || 'success',
        createdAt: serverTimestamp(),
      })
    );
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('Activity log write failed:', msg);
    return { ok: false, error: msg };
  }
}

export async function sendMusalaNotification(params: {
  userId: string;
  title: string;
  message: string;
  type: MusalaNotification['type'];
}): Promise<void> {
  if (!params.userId || !auth.currentUser) return;
  try {
    const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(doc(db, 'musala_notifications', id), {
      id,
      userId: params.userId,
      title: params.title.slice(0, 200),
      message: params.message.slice(0, 1000),
      type: params.type,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notification send skipped:', err);
  }
}

// ============================================================================
// USERS & GRANULAR PERMISSIONS (Admin central)
// ============================================================================
export function useMusalaUsers(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userPermissions, setUserPermissions] = useState<Record<string, MusalaUserPermissionsDoc>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user || (!isAdmin && !isPrimaryOwner && !isDG)) {
      setUsers([]);
      setUserPermissions({});
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => {
        setUsers(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<UserProfile, 'uid'>) })));
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'users'));
        setUsers([]);
        setLoading(false);
      }
    );

    const unsubPerms = onSnapshot(
      query(collection(db, 'musala_user_permissions'), limit(200)),
      (snap) => {
        const map: Record<string, MusalaUserPermissionsDoc> = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data() as MusalaUserPermissionsDoc;
        });
        setUserPermissions(map);
      },
      () => {
        setUserPermissions({});
      }
    );

    return () => {
      unsubUsers();
      unsubPerms();
    };
  }, [enabled, sessionStatus, user?.uid, isAdmin, isPrimaryOwner, isDG]);

  const updateUserRoleAndStatus = async (
    targetUid: string,
    updates: { displayName: string; role: UserRole; status: UserProfileStatus; workerId: string | null }
  ) => {
    if (!isPrimaryOwner && !isDG && (updates.role === 'dg' || updates.role === 'admin')) {
      throw new Error(
        'Seul le Propriétaire principal (OWNER) peut attribuer le rôle DG ou Administrateur.'
      );
    }

    const cleanWorkerId = (updates.workerId || '').trim() || null;
    const candidateUserMap = new Map<string, { uid: string; workerId?: string | null }>();
    const candidateWorkerMap = new Map<string, Pick<MusalaWorker, 'id' | 'userId' | 'fullName' | 'status'>>();

    if (cleanWorkerId) {
      users
        .filter((u) => u.uid !== targetUid && u.workerId === cleanWorkerId)
        .forEach((u) => candidateUserMap.set(u.uid, { uid: u.uid, workerId: u.workerId }));
    }

    try {
      const staleWorkersSnap = await getDocs(
        query(collection(db, 'musala_workers'), where('userId', '==', targetUid), limit(20))
      );
      staleWorkersSnap.docs.forEach((d) => {
        const data = d.data() as MusalaWorker;
        candidateWorkerMap.set(d.id, {
          id: d.id,
          userId: data.userId,
          fullName: data.fullName,
          status: data.status,
        });
      });
    } catch {
      // Ignore query restriction if caller lacks list permission; direct doc gets follow inside tx
    }

    if (cleanWorkerId) {
      try {
        const dupUsersSnap = await getDocs(
          query(collection(db, 'users'), where('workerId', '==', cleanWorkerId), limit(20))
        );
        dupUsersSnap.docs.forEach((d) => {
          const data = d.data() as UserProfile;
          candidateUserMap.set(d.id, { uid: d.id, workerId: data.workerId ?? null });
        });
      } catch {
        // Handled cleanly inside transaction
      }
    }

    const targetUserRef = doc(db, 'users', targetUid);

    await runTransaction(db, async (tx) => {
      const targetUserSnap = await tx.get(targetUserRef);
      if (!targetUserSnap.exists()) {
        throw new Error(`Compte utilisateur introuvable (${targetUid}).`);
      }
      const liveTargetUser = {
        uid: targetUid,
        ...(targetUserSnap.data() as Omit<UserProfile, 'uid'>),
      };

      const workerIdsToRead = Array.from(
        new Set(
          [
            liveTargetUser.workerId || undefined,
            cleanWorkerId || undefined,
            ...Array.from(candidateWorkerMap.keys()),
          ].filter((id): id is string => Boolean(id))
        )
      );

      const userUidsToRead = Array.from(
        new Set(Array.from(candidateUserMap.keys()).filter((uid) => uid !== targetUid))
      );

      const [workerSnaps, otherUserSnaps] = await Promise.all([
        Promise.all(workerIdsToRead.map((wid) => tx.get(doc(db, 'musala_workers', wid)))),
        Promise.all(userUidsToRead.map((uid) => tx.get(doc(db, 'users', uid)))),
      ]);

      const liveWorkers = workerSnaps
        .filter((s) => s.exists())
        .map((s) => {
          const d = s.data() as MusalaWorker;
          return { id: s.id, userId: d.userId, fullName: d.fullName, status: d.status };
        });

      const liveOtherUserData = new Map<string, UserProfile>();
      const liveUsers = otherUserSnaps
        .filter((s) => s.exists())
        .map((s) => {
          const d = s.data() as UserProfile;
          liveOtherUserData.set(s.id, { ...d, uid: s.id });
          return { uid: s.id, workerId: d.workerId ?? null };
        });

      const plan = computeUserWorkerBidirectionalLinkPlan({
        targetUser: liveTargetUser,
        nextRole: updates.role,
        nextStatus: updates.status,
        requestedWorkerId: cleanWorkerId,
        allWorkers: liveWorkers,
        allUsers: [
          { uid: targetUid, workerId: liveTargetUser.workerId ?? null },
          ...liveUsers,
        ],
      });

      tx.update(targetUserRef, {
        displayName: (updates.displayName || '').slice(0, 120),
        role: updates.role,
        status: updates.status,
        workerId: plan.userWorkerId,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'musala_staff_directory', targetUid),
        {
          uid: targetUid,
          displayName: (
            updates.displayName ||
            liveTargetUser.displayName ||
            liveTargetUser.email ||
            'Collaborateur ICDD'
          ).slice(0, 120),
          role: updates.role,
          status: updates.status,
          workerId: plan.userWorkerId,
          updatedAt: serverTimestamp(),
        }
      );

      for (const oldWid of plan.workersToClearUserId) {
        tx.update(doc(db, 'musala_workers', oldWid), {
          userId: '',
          updatedAt: serverTimestamp(),
        });
      }

      for (const otherUid of plan.usersToClearWorkerId) {
        tx.update(doc(db, 'users', otherUid), {
          workerId: null,
          updatedAt: serverTimestamp(),
        });
        const otherData = liveOtherUserData.get(otherUid);
        if (otherData) {
          tx.set(doc(db, 'musala_staff_directory', otherUid), {
            uid: otherUid,
            displayName: (otherData.displayName || otherData.email || 'Collaborateur ICDD').slice(0, 120),
            role: otherData.role,
            status: otherData.status,
            workerId: null,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (plan.workerToAttach) {
        tx.update(doc(db, 'musala_workers', plan.workerToAttach.workerId), {
          userId: plan.workerToAttach.userId,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await logMusalaActivity({
      action: 'user.update_role_status',
      resourceType: 'users',
      resourceId: targetUid,
      details: `Rôle=${updates.role}, Statut=${updates.status}, WorkerId=${cleanWorkerId || 'aucun'} (synchro 1:1 atomique)`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : 'admin',
    });
  };

  const syncStaffDirectoryFromUsers = async (list: UserProfile[]) => {
    if ((!isAdmin && !isPrimaryOwner && !isDG) || list.length === 0) return;
    const batch = writeBatch(db);
    list.slice(0, 200).forEach((u) => {
      batch.set(
        doc(db, 'musala_staff_directory', u.uid),
        {
          uid: u.uid,
          displayName: (u.displayName || u.email || 'Collaborateur ICDD').slice(0, 120),
          role: u.role,
          status: u.status,
          workerId: u.workerId || null,
          updatedAt: serverTimestamp(),
        }
      );
    });
    await batch.commit();
  };

  const saveUserPermissions = async (
    targetUid: string,
    granted: MusalaPermission[],
    revoked: MusalaPermission[]
  ) => {
    if (!auth.currentUser) return;
    await setDoc(doc(db, 'musala_user_permissions', targetUid), {
      uid: targetUid,
      granted,
      revoked,
      updatedBy: auth.currentUser.uid,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'permissions.update',
      resourceType: 'musala_user_permissions',
      resourceId: targetUid,
      details: `Accordées: ${granted.join(', ') || 'aucune'} | Révoquées: ${revoked.join(', ') || 'aucune'}`,
      actorRole: 'admin',
    });
  };

  return {
    users,
    userPermissions,
    loading,
    error,
    updateUserRoleAndStatus,
    syncStaffDirectoryFromUsers,
    saveUserPermissions,
  };
}

// ============================================================================
// STAFF DIRECTORY (PII-free UID/Role/Status lookup for PM Team Lead selection)
// ============================================================================
export function useMusalaStaffDirectory(enabled = true) {
  const { user, userProfile, isAdmin, hasPermission, sessionStatus } = useAuth();
  const [directory, setDirectory] = useState<MusalaStaffDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const canRead =
    isAdmin ||
    userProfile?.role === 'dg' ||
    userProfile?.role === 'project_manager' ||
    hasPermission('teams.manage');

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user || !canRead) {
      setDirectory([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'musala_staff_directory'), limit(200)),
      (snap) => {
        setDirectory(
          snap.docs.map((d) => ({
            uid: d.id,
            ...(d.data() as Omit<MusalaStaffDirectoryEntry, 'uid'>),
          }))
        );
        setLoading(false);
      },
      () => {
        setDirectory([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid, canRead]);

  return { directory, loading };
}

// ============================================================================
// COMMERCIAL ORDERS (MusalaOrder + Constat Mardi/Jeudi/Samedi + Client Token)
// ============================================================================
export function useMusalaOrders(enabled = true) {
  const {
    user,
    userProfile,
    isAdmin,
    isPrimaryOwner,
    isDG,
    canDerogateD2,
    hasPermission,
    sessionStatus,
  } = useAuth();
  const [orders, setOrders] = useState<MusalaOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canReadOrders =
    isAdmin ||
    isDG ||
    userProfile?.role === 'dg' ||
    userProfile?.role === 'customer_manager' ||
    userProfile?.role === 'project_manager' ||
    hasPermission('orders.read');

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user || !canReadOrders) {
      setOrders([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const colRef = collection(db, 'musala_orders');
    const unsubscribe = onSnapshot(
      query(colRef, limit(150)),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaOrder, 'id'>),
        }));
        list.sort((a, b) => (b.receivedDate || '').localeCompare(a.receivedDate || ''));
        setOrders(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_orders'));
        setOrders([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, canReadOrders]);

  const saveOrder = async (order: MusalaOrder, actionLabel = 'order.save') => {
    const docId = order.id || `ord_${Date.now()}`;
    const existing = orders.find((o) => o.id === docId);
    if (
      existing &&
      userProfile?.role === 'customer_manager' &&
      !isAdmin &&
      !isPrimaryOwner &&
      !isDG
    ) {
      const guard = validateCmOrderFinancialUpdate({
        existingOrder: existing,
        nextAcceptedAmount: order.acceptedAmount,
        nextQuoteAccepted: order.quoteAccepted,
        nextDepositRequiredPercent: order.depositRequiredPercent,
        canOverrideLockedTerms: false,
      });
      if (!guard.ok) {
        throw new Error('error' in guard ? guard.error : 'Modification financière non autorisée.');
      }
    }
    await setDoc(
      doc(db, 'musala_orders', docId),
      omitUndefined({
        ...order,
        id: docId,
        updatedAt: serverTimestamp(),
        createdAt: order.createdAt || serverTimestamp(),
      }),
      { merge: true }
    );
    await logMusalaActivity({
      action: actionLabel,
      resourceType: 'musala_orders',
      resourceId: docId,
      details: `Commande ${order.orderCode} (${order.clientName}) — statut: ${order.status}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'customer_manager',
    });
    return docId;
  };

  /**
   * Append-only transactional payment entry on a Musala order.
   * Guarantees paymentHistory can only grow and depositAmount cannot decrease.
   */
  const recordAppendOnlyOrderPayment = async (
    orderId: string,
    params: {
      amount: number;
      method: string;
      reference?: string;
      note?: string;
      defaultDepositPercent?: number;
    }
  ) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const numericAmount = Number(params.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      throw new Error('Saisissez un montant de paiement positif.');
    }

    const todayIso = new Date().toISOString().split('T')[0];
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Responsable Client'
    ).slice(0, 120);
    const orderRef = doc(db, 'musala_orders', orderId);

    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Commande introuvable.');
      const liveOrder = { id: snap.id, ...(snap.data() as Omit<MusalaOrder, 'id'>) };
      const currency = liveOrder.currency || 'USD';
      const entry: MusalaOrderPaymentEntry = {
        id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        date: todayIso,
        amount: numericAmount,
        currency,
        method: (params.method || 'Autre').trim(),
        ...(params.reference?.trim() ? { reference: params.reference.trim().slice(0, 80) } : {}),
        recordedByUid: currentUser.uid,
        recordedByName: actorName,
        ...(params.note?.trim() ? { note: params.note.trim().slice(0, 300) } : {}),
      };
      const nextHistory = [...(liveOrder.paymentHistory || []), entry];
      const nextTotal = nextHistory.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      const summary = computeOrderPaymentSummary(
        { ...liveOrder, paymentHistory: nextHistory, depositAmount: nextTotal },
        params.defaultDepositPercent ?? 50
      );
      const nextExchangeHistory = [
        ...(liveOrder.exchangeHistory || []),
        {
          date: todayIso,
          author: actorName,
          note: `Paiement enregistré : ${numericAmount} ${currency} (${entry.method}${entry.reference ? ` · réf ${entry.reference}` : ''}). Total encaissé : ${nextTotal} ${currency}.`,
        },
      ];

      tx.update(orderRef, {
        paymentHistory: nextHistory,
        depositAmount: nextTotal,
        depositPaid: summary.depositThresholdMet,
        exchangeHistory: nextExchangeHistory,
        updatedAt: serverTimestamp(),
      });

      return {
        orderCode: liveOrder.orderCode,
        entry,
        summary,
        nextTotal,
      };
    });

    await logMusalaActivity({
      action: 'order.record_payment',
      resourceType: 'musala_orders',
      resourceId: orderId,
      details: `Paiement ${result.entry.amount} ${result.entry.currency} (${result.entry.method}) sur ${result.orderCode} — total: ${result.nextTotal}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'customer_manager',
    });

    return result;
  };

  /**
   * Scoped PM update linking a quote / deposit percent to an order without exposing/altering CM payment history.
   */
  const updateOrderTermsAsPm = async (
    orderId: string,
    params: {
      quoteReference?: string;
      sourceQuoteId?: string;
      depositRequiredPercent?: number;
    }
  ) => {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof params.quoteReference === 'string') {
      patch.quoteReference = params.quoteReference.trim().slice(0, 80);
    }
    if (typeof params.sourceQuoteId === 'string' && params.sourceQuoteId.trim()) {
      patch.sourceQuoteId = params.sourceQuoteId.trim().slice(0, 128);
    }
    if (
      typeof params.depositRequiredPercent === 'number' &&
      Number.isFinite(params.depositRequiredPercent)
    ) {
      patch.depositRequiredPercent = Math.min(
        100,
        Math.max(0, Math.round(params.depositRequiredPercent))
      );
    }
    await updateDoc(doc(db, 'musala_orders', orderId), patch);
    await logMusalaActivity({
      action: 'order.pm_quote_terms',
      resourceType: 'musala_orders',
      resourceId: orderId,
      details: `Conditions devis/acompte PM mises à jour (réf=${params.quoteReference || '—'}, acompte=${params.depositRequiredPercent ?? '—'}%)`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
  };

  /**
   * Scoped update used by Project Managers when converting an order to a project.
   * Only touches allowed conversion fields so financial & token fields stay protected.
   */
  const markOrderConverted = async (
    orderId: string,
    orderCode: string,
    params: {
      convertedProjectId: string;
      convertedProjectCode: string;
      convertedByUid: string;
      convertedByName: string;
      conversionReason: string;
    }
  ) => {
    await updateDoc(doc(db, 'musala_orders', orderId), {
      status: 'project_created',
      convertedProjectId: params.convertedProjectId,
      convertedProjectCode: params.convertedProjectCode,
      convertedByUid: params.convertedByUid,
      convertedByName: params.convertedByName,
      convertedAt: new Date().toISOString(),
      conversionReason: params.conversionReason.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'order.convert_to_project',
      resourceType: 'musala_orders',
      resourceId: orderId,
      details: `Commande ${orderCode} convertie en projet ${params.convertedProjectCode}`,
      afterSummary: `projectId=${params.convertedProjectId}`,
      actorRole: user?.uid === PRIMARY_OWNER_UID ? 'owner' : 'project_manager',
    });
  };

  const deleteOrder = async (orderId: string) => {
    await deleteDoc(doc(db, 'musala_orders', orderId));
    await logMusalaActivity({
      action: 'order.delete',
      resourceType: 'musala_orders',
      resourceId: orderId,
      details: `Suppression commande ${orderId}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'admin',
    });
  };

  /**
   * Step 1 (Commercial): Requests deletion authorization from the Project Manager
   * on an order created by the caller (not yet converted to a project).
   */
  const requestOrderDeletion = async (order: MusalaOrder, reason: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      throw new Error('Précisez un motif clair d’au moins 5 caractères pour le Project Manager.');
    }
    const eligibility = evaluateOrderDeletionEligibility({
      order,
      callerUid: currentUser.uid,
      isAdmin,
      isPrimaryOwner,
      isDg: isDG,
      userRole: userProfile?.role,
    });
    if (!eligibility.canRequestDeletion && !isAdmin && !isPrimaryOwner && !isDG) {
      throw new Error(eligibility.reasonIfBlocked || 'Demande de suppression non autorisée.');
    }
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Responsable Client'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);

    await updateDoc(doc(db, 'musala_orders', order.id), {
      deletionRequested: true,
      deletionRequestedAt: nowIso,
      deletionRequestedByUid: currentUser.uid,
      deletionRequestedByName: actorName,
      deletionReason: trimmedReason.slice(0, 500),
      deletionAuthorizedByPm: false,
      deletionRejectionNote: '',
      exchangeHistory: [
        ...(order.exchangeHistory || []),
        {
          date: todayIso,
          author: actorName,
          note: `Demande d’autorisation de suppression envoyée au Project Manager : ${trimmedReason.slice(0, 300)}`,
        },
      ],
      updatedAt: serverTimestamp(),
    });

    await logMusalaActivity({
      action: 'order.deletion_requested',
      resourceType: 'musala_orders',
      resourceId: order.id,
      details: `Demande de suppression pour ${order.orderCode} (${order.clientName}) — motif : ${trimmedReason.slice(0, 200)}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'customer_manager',
    });
  };

  /**
   * Commercial cancels a pending deletion request before PM decision.
   */
  const cancelOrderDeletionRequest = async (order: MusalaOrder) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    if (order.ownerUid !== currentUser.uid && !isAdmin && !isPrimaryOwner) {
      throw new Error('Seul le créateur de la commande peut annuler cette demande.');
    }
    await updateDoc(doc(db, 'musala_orders', order.id), {
      deletionRequested: false,
      deletionAuthorizedByPm: false,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'order.deletion_request_cancelled',
      resourceType: 'musala_orders',
      resourceId: order.id,
      details: `Demande de suppression annulée pour ${order.orderCode}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'customer_manager',
    });
  };

  /**
   * Step 2 (Project Manager / DG / Owner): Authorizes or refuses a Commercial order deletion request.
   */
  const authorizeOrderDeletion = async (
    order: MusalaOrder,
    approved: boolean,
    note?: string
  ) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    if (order.convertedProjectId || order.status === 'project_created') {
      throw new Error('Impossible d’autoriser la suppression : cette commande est déjà convertie en projet.');
    }
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Project Manager'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);
    const cleanNote = (note || '').trim().slice(0, 500);

    await updateDoc(doc(db, 'musala_orders', order.id), {
      deletionRequested: approved ? true : false,
      deletionAuthorizedByPm: approved,
      deletionAuthorizedByUid: currentUser.uid,
      deletionAuthorizedByName: actorName,
      deletionAuthorizedAt: nowIso,
      deletionRejectionNote: approved ? cleanNote : cleanNote || 'Suppression refusée par le Project Manager.',
      exchangeHistory: [
        ...(order.exchangeHistory || []),
        {
          date: todayIso,
          author: actorName,
          note: approved
            ? `Suppression autorisée par le Project Manager${cleanNote ? ` (${cleanNote})` : ''}.`
            : `Suppression refusée par le Project Manager${cleanNote ? ` (${cleanNote})` : ''}.`,
        },
      ],
      updatedAt: serverTimestamp(),
    });

    await logMusalaActivity({
      action: approved ? 'order.deletion_authorized' : 'order.deletion_rejected',
      resourceType: 'musala_orders',
      resourceId: order.id,
      details: approved
        ? `Suppression de ${order.orderCode} autorisée par ${actorName}`
        : `Suppression de ${order.orderCode} refusée par ${actorName}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });

    if (order.ownerUid && order.ownerUid !== currentUser.uid) {
      await sendMusalaNotification({
        userId: order.ownerUid,
        title: approved
          ? `Suppression autorisée (${order.orderCode})`
          : `Suppression refusée (${order.orderCode})`,
        message: approved
          ? `${actorName} a autorisé la suppression de la commande ${order.orderCode}. Vous pouvez maintenant la supprimer.`
          : `${actorName} a refusé la suppression de la commande ${order.orderCode}${cleanNote ? ` : ${cleanNote}` : '.'}`,
        type: 'order',
      });
    }
  };

  /**
   * Step 3 (Commercial): Deletes an order they created once authorized by the Project Manager.
   */
  const deleteAuthorizedOrder = async (order: MusalaOrder) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const eligibility = evaluateOrderDeletionEligibility({
      order,
      callerUid: currentUser.uid,
      isAdmin,
      isPrimaryOwner,
      isDg: isDG,
      userRole: userProfile?.role,
    });
    if (!eligibility.canDeleteNow) {
      throw new Error(
        eligibility.reasonIfBlocked ||
          'Suppression refusée : l’autorisation du Project Manager est requise.'
      );
    }

    if (order.activeAccessTokenHash) {
      try {
        await revokeClientAccessToken(order);
      } catch (err) {
        console.warn('Could not revoke token before order deletion:', err);
      }
    }

    await deleteDoc(doc(db, 'musala_orders', order.id));
    await logMusalaActivity({
      action: 'order.delete_authorized',
      resourceType: 'musala_orders',
      resourceId: order.id,
      details: `Commande ${order.orderCode} (${order.clientName}) supprimée après autorisation PM (${order.deletionAuthorizedByName || 'PM'}).`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'customer_manager',
    });
  };

  /**
   * Issues a new cryptographically random secret access token for a client order.
   * Revokes any prior active token hash automatically.
   * Returns the plaintext token ONCE for transmission to the client (only its SHA-256 hash is stored).
   */
  const issueClientAccessToken = async (
    order: MusalaOrder,
    validDays: number | null,
    issuerName: string
  ): Promise<{ token: string; tokenHash: string; expiresAt: string | null }> => {
    if (!auth.currentUser) throw new Error('Authentification requise.');

    // Revoke previous token if present
    if (order.activeAccessTokenHash) {
      await revokeClientAccessToken(order);
    }

    const token = generateSecretAccessToken(28);
    const tokenHash = await sha256Hex(token);
    const nowIso = new Date().toISOString();
    const expiresDate = validDays && validDays > 0 ? new Date(Date.now() + validDays * 86400000) : null;
    const expiresAt = expiresDate ? expiresDate.toISOString() : null;
    const expiresAtTs = expiresDate ? Timestamp.fromDate(expiresDate) : null;

    const accessDoc: MusalaClientAccess = {
      id: tokenHash,
      orderId: order.id,
      orderCode: order.orderCode,
      projectId: order.convertedProjectId || null,
      clientName: order.clientName,
      active: true,
      expiresAt,
      expiresAtTs,
      issuedByUid: auth.currentUser.uid,
      issuedByName: issuerName,
      issuedAt: serverTimestamp(),
      revokedAt: null,
      revokedByUid: null,
    };

    await setDoc(doc(db, 'musala_client_access', tokenHash), omitUndefined(accessDoc));

    // Initialize sanitized client portal projection if absent
    const latestConstat =
      order.constatAppointments && order.constatAppointments.length > 0
        ? order.constatAppointments[order.constatAppointments.length - 1]
        : null;

    const initialView: MusalaClientView = {
      id: tokenHash,
      active: true,
      expiresAt,
      expiresAtTs,
      orderId: order.id,
      orderCode: order.orderCode,
      projectId: order.convertedProjectId || null,
      projectCode: order.convertedProjectCode || null,
      clientName: order.clientName,
      orderStatus: order.status,
      serviceType: order.serviceType,
      siteLocation: order.siteLocation,
      projectName: order.serviceType,
      status: 'order_only',
      activeStageName: 'Suivi commercial en cours',
      progressPercentage: 0,
      constatSummary: latestConstat
        ? {
            date: latestConstat.date,
            dayLabel: latestConstat.dayLabel,
            timeSlot: latestConstat.timeSlot,
            status: latestConstat.status,
            workerName: latestConstat.workerName,
          }
        : null,
      authorizedFinancials: { showToClient: false, currency: order.currency || 'USD' },
      stagesSummary: [],
      approvedMediaUrls: [],
      sharedDocuments: [],
      messages: [
        {
          id: `msg_${Date.now()}`,
          date: nowIso.split('T')[0],
          author: issuerName,
          title: 'Commande enregistrée chez ICDD',
          body: `Bonjour ${order.clientName}, votre demande (${order.orderCode}) est bien prise en charge par notre équipe.`,
          type: 'update',
        },
      ],
      deliveryInfo: { location: order.siteLocation, targetDate: 'À confirmer' },
      visibleWorkers: [],
      eligibleReviews: [],
      submittedReviewKeys: [],
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'musala_client_views', tokenHash), omitUndefined(initialView));

    await updateDoc(doc(db, 'musala_orders', order.id), {
      activeAccessTokenHash: tokenHash,
      accessIssuedAt: nowIso,
      accessExpiresAt: expiresAt,
      accessRevokedAt: null,
      updatedAt: serverTimestamp(),
    });

    await logMusalaActivity({
      action: 'client_portal.issue_token',
      resourceType: 'musala_orders',
      resourceId: order.id,
      details: `Lien secret généré pour ${order.orderCode} (expiration: ${expiresAt || 'illimitée'})`,
    });

    return { token, tokenHash, expiresAt };
  };

  const revokeClientAccessToken = async (order: MusalaOrder) => {
    if (!order.activeAccessTokenHash || !auth.currentUser) return;
    const nowIso = new Date().toISOString();
    const hash = order.activeAccessTokenHash;

    await setDoc(
      doc(db, 'musala_client_access', hash),
      { active: false, revokedAt: nowIso, revokedByUid: auth.currentUser.uid },
      { merge: true }
    );
    await setDoc(
      doc(db, 'musala_client_views', hash),
      { active: false, updatedAt: serverTimestamp() },
      { merge: true }
    );
    await updateDoc(doc(db, 'musala_orders', order.id), {
      activeAccessTokenHash: null,
      accessRevokedAt: nowIso,
      updatedAt: serverTimestamp(),
    });

    await logMusalaActivity({
      action: 'client_portal.revoke_token',
      resourceType: 'musala_orders',
      resourceId: order.id,
      details: `Accès portail client révoqué pour ${order.orderCode}`,
    });
  };

  const publishToClientView = async (tokenHash: string, view: Partial<MusalaClientView>, orderCode: string) => {
    await setDoc(
      doc(db, 'musala_client_views', tokenHash),
      omitUndefined({ ...view, id: tokenHash, active: true, updatedAt: serverTimestamp() }),
      { merge: true }
    );
    await logMusalaActivity({
      action: 'client_portal.publish',
      resourceType: 'musala_client_views',
      resourceId: orderCode,
      details: `Mise à jour publiée sur le portail client (${orderCode})`,
    });
  };

  /**
   * P0-2: Atomic transactional conversion `musala_orders` -> `musala_projects`.
   * - Enforces `app_settings/musala_config.orderToProjectRule` (with optional traced derogation).
   * - Guarantees strict idempotence & atomic yearly project code (`ICDD-P-YYYY-XXX`).
   * - Never leaks client PII or financial figures onto `musala_projects`.
   * - Preserves `musala_orders.exchangeHistory` and safely links active portal views if issued.
   */
  const convertOrderToProjectAtomic = async (params: {
    orderId: string;
    reason: string;
    allowDerogation?: boolean;
    constatIds?: string[];
    mentor?: {
      mentorUid?: string;
      mentorWorkerId?: string;
      mentorName?: string;
      mentorPhone?: string;
      appointmentDate?: string;
      appointmentTimeSlot?: string;
    };
  }): Promise<{ projectId: string; projectCode: string; derogationUsed: boolean }> => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');

    const actorUid = currentUser.uid;
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Project Manager'
    ).slice(0, 120);
    const year = new Date().getFullYear();
    const seqField = `projectSeq_${year}`;
    const nowIso = new Date().toISOString();
    const projectId = `proj_${params.orderId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`;

    const orderRef = doc(db, 'musala_orders', params.orderId);
    const projectRef = doc(db, 'musala_projects', projectId);
    const counterRef = doc(db, 'app_settings', 'counters');
    const settingsRef = doc(db, 'app_settings', 'musala_config');
    const constatRefs = (params.constatIds || [])
      .filter(Boolean)
      .slice(0, 10)
      .map((cid) => doc(db, 'musala_constats', cid));

    const result = await runTransaction(db, async (tx) => {
      const [orderSnap, existingProjSnap, counterSnap, settingsSnap, ...constatSnaps] =
        await Promise.all([
          tx.get(orderRef),
          tx.get(projectRef),
          tx.get(counterRef),
          tx.get(settingsRef),
          ...constatRefs.map((r) => tx.get(r)),
        ]);

      if (!orderSnap.exists()) {
        throw new Error('Commande introuvable dans Firestore.');
      }
      const freshOrder = {
        id: orderSnap.id,
        ...(orderSnap.data() as Omit<MusalaOrder, 'id'>),
      };

      if (existingProjSnap.exists() || freshOrder.status === 'project_created' || freshOrder.convertedProjectId) {
        const existingCode =
          freshOrder.convertedProjectCode ||
          (existingProjSnap.exists() ? (existingProjSnap.data()?.projectCode as string) : '') ||
          projectId;
        throw new Error(`Cette commande a déjà été convertie en projet (${existingCode}).`);
      }

      const freshSettings: Pick<MusalaSettings, 'orderToProjectRule' | 'defaultDepositPercent'> =
        settingsSnap.exists()
          ? {
              orderToProjectRule:
                (settingsSnap.data()?.orderToProjectRule as MusalaSettings['orderToProjectRule']) ||
                'manual_pm_only',
              defaultDepositPercent:
                typeof settingsSnap.data()?.defaultDepositPercent === 'number'
                  ? (settingsSnap.data()?.defaultDepositPercent as number)
                  : 50,
            }
          : { orderToProjectRule: 'manual_pm_only', defaultDepositPercent: 50 };

      const constats: MusalaConstat[] = constatSnaps
        .filter((s) => s.exists())
        .map((s) => ({ id: s.id, ...(s.data() as Omit<MusalaConstat, 'id'>) }));

      // Also check client portal access/view docs BEFORE any writes if token hash exists
      const tokenHash = freshOrder.activeAccessTokenHash || null;
      const clientAccessRef = tokenHash ? doc(db, 'musala_client_access', tokenHash) : null;
      const clientViewRef = tokenHash ? doc(db, 'musala_client_views', tokenHash) : null;
      const [clientAccessSnap, clientViewSnap] = tokenHash
        ? await Promise.all([tx.get(clientAccessRef!), tx.get(clientViewRef!)])
        : [null, null];

      const prevSeq = Number(counterSnap.exists() ? counterSnap.data()?.[seqField] || 0 : 0);
      const nextSeq = prevSeq + 1;
      const projectCode = `ICDD-P-${year}-${String(nextSeq).padStart(3, '0')}`;

      const built = buildAtomicOrderToProjectConversion({
        order: freshOrder,
        projectId,
        projectCode,
        actorUid,
        actorName,
        reason: params.reason,
        settings: freshSettings,
        allowDerogation: Boolean(params.allowDerogation),
        canUseDerogation: canDerogateD2,
        actorAuthority: {
          isPrimaryOwner,
          isDg: isDG,
          userRole: userProfile?.role,
          sessionStatus,
        },
        constatRecords: constats,
        mentor: params.mentor,
        nowIso,
      });

      tx.set(counterRef, { [seqField]: nextSeq, updatedAt: serverTimestamp() }, { merge: true });
      tx.set(
        projectRef,
        omitUndefined({
          ...built.projectPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      tx.update(orderRef, {
        ...built.orderPatch,
        updatedAt: serverTimestamp(),
      });

      if (clientAccessSnap?.exists() && clientAccessRef) {
        tx.update(clientAccessRef, { projectId, projectCode });
      }
      if (clientViewSnap?.exists() && clientViewRef) {
        tx.update(clientViewRef, { projectId, projectCode, updatedAt: serverTimestamp() });
      }

      return {
        projectId,
        projectCode,
        orderCode: freshOrder.orderCode,
        orderOwnerUid: freshOrder.ownerUid,
        derogationUsed: built.derogationUsed,
        derogationTrace: built.derogationTrace,
      };
    });

    await logMusalaActivity({
      action: result.derogationUsed ? 'order.convert_to_project_derogation' : 'order.convert_to_project',
      resourceType: 'musala_orders',
      resourceId: params.orderId,
      details: result.derogationTrace
        ? `Commande ${result.orderCode} convertie atomiquement en projet ${result.projectCode} AVEC DÉROGATION D2 (${result.derogationTrace.reason} | Seuil: ${result.derogationTrace.requiredDepositPercent}% / ${result.derogationTrace.requiredDepositAmount} ${result.derogationTrace.currency} | Encaissé: ${result.derogationTrace.recordedPaymentTotal} ${result.derogationTrace.currency})`
        : `Commande ${result.orderCode} convertie atomiquement en projet ${result.projectCode}`,
      afterSummary: result.derogationTrace
        ? `projectId=${result.projectId}, projectCode=${result.projectCode}, threshold=${result.derogationTrace.requiredDepositPercent}%/${result.derogationTrace.requiredDepositAmount}, paid=${result.derogationTrace.recordedPaymentTotal}`
        : `projectId=${result.projectId}, projectCode=${result.projectCode}`,
      actorRole: isPrimaryOwner
        ? 'owner'
        : isDG
          ? 'dg'
          : userProfile?.role === 'project_manager'
            ? 'project_manager'
            : isAdmin
              ? 'admin'
              : 'project_manager',
    });

    if (result.orderOwnerUid && result.orderOwnerUid !== actorUid) {
      await sendMusalaNotification({
        userId: result.orderOwnerUid,
        title: `Projet créé (${result.projectCode})`,
        message: `La commande ${result.orderCode} a été convertie en projet ${result.projectCode} par ${actorName}.`,
        type: 'project',
      });
    }

    return {
      projectId: result.projectId,
      projectCode: result.projectCode,
      derogationUsed: result.derogationUsed,
    };
  };

  return {
    orders,
    loading,
    error,
    saveOrder,
    recordAppendOnlyOrderPayment,
    updateOrderTermsAsPm,
    markOrderConverted,
    convertOrderToProjectAtomic,
    deleteOrder,
    requestOrderDeletion,
    cancelOrderDeletionRequest,
    authorizeOrderDeletion,
    deleteAuthorizedOrder,
    issueClientAccessToken,
    revokeClientAccessToken,
    publishToClientView,
  };
}

// ============================================================================
// PROJECTS (Role-scoped)
// ============================================================================
export function useMusalaProjects(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [projects, setProjects] = useState<MusalaProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setProjects([]);
      setError(null);
      setLoading(false);
      return;
    }

    const canListAll =
      isAdmin ||
      isPrimaryOwner ||
      isDG ||
      userProfile?.role === 'dg' ||
      userProfile?.role === 'project_manager' ||
      userProfile?.role === 'customer_manager';

    setLoading(true);
    setError(null);

    const colRef = collection(db, 'musala_projects');
    const q = canListAll
      ? query(colRef, limit(150))
      : query(colRef, where('assignedUids', 'array-contains', user.uid), limit(100));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: MusalaProject[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaProject, 'id'>),
        }));
        setProjects(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_projects'));
        setProjects([]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isAdmin]);

  const saveProject = async (project: MusalaProject) => {
    const docId = project.id || 'proj_' + Date.now();
    await setDoc(
      doc(db, 'musala_projects', docId),
      omitUndefined({
        ...project,
        id: docId,
        updatedAt: serverTimestamp(),
        createdAt: project.createdAt || serverTimestamp(),
      }),
      { merge: true }
    );
    await logMusalaActivity({
      action: 'project.save',
      resourceType: 'musala_projects',
      resourceId: docId,
      details: `Projet ${project.projectCode || docId} — ${project.name} (${project.status})`,
      actorRole: isAdmin ? 'admin' : userProfile?.role || 'project_manager',
    });
    return docId;
  };

  const deleteProject = async (projectId: string) => {
    await deleteDoc(doc(db, 'musala_projects', projectId));
    await logMusalaActivity({
      action: 'project.delete',
      resourceType: 'musala_projects',
      resourceId: projectId,
      details: `Suppression projet ${projectId}`,
    });
  };

  /**
   * Allows PM / DG / OWNER to save project updates and publish progress, stages,
   * delivery details, approved photos, messages, and payment summary to the client portal.
   */
  const publishProjectToClientPortal = async (params: {
    project: MusalaProject;
    order?: MusalaOrder | null;
    assignments?: MusalaAssignment[];
    message?: { title: string; body: string; type: PublishedClientMessage['type'] };
    photo?: { url: string; title: string };
    showFinancials?: boolean;
    defaultDepositPercent?: number;
  }): Promise<{ projectId: string; portalSynced: boolean }> => {
    const projectId = await saveProject(params.project);
    let linkedOrder = params.order || null;
    if (!linkedOrder && params.project.sourceOrderId) {
      try {
        const ordSnap = await getDoc(doc(db, 'musala_orders', params.project.sourceOrderId));
        if (ordSnap.exists()) {
          linkedOrder = { id: ordSnap.id, ...(ordSnap.data() as Omit<MusalaOrder, 'id'>) };
        }
      } catch {
        // Order lookup optional if PM only edits project internally
      }
    }

    const tokenHash = linkedOrder?.activeAccessTokenHash || null;
    if (!tokenHash) {
      return { projectId, portalSynced: false };
    }

    const existingSnap = await getDoc(doc(db, 'musala_client_views', tokenHash));
    const prev = existingSnap.exists() ? (existingSnap.data() as MusalaClientView) : null;
    const todayIso = new Date().toISOString().split('T')[0];

    const messages = [...(prev?.messages || [])];
    if (params.message?.title?.trim() && params.message?.body?.trim()) {
      messages.unshift({
        id: `msg_${Date.now()}`,
        date: todayIso,
        author: userProfile?.displayName || user?.displayName || 'Project Manager ICDD',
        title: params.message.title.trim(),
        body: params.message.body.trim(),
        type: params.message.type || 'update',
      });
    }

    const approvedMediaUrls = [...(prev?.approvedMediaUrls || [])];
    if (params.photo?.url?.trim()) {
      approvedMediaUrls.unshift({
        url: params.photo.url.trim(),
        title: params.photo.title?.trim() || 'Suivi chantier ICDD',
        date: todayIso,
      });
    }

    const publishedStages = (params.project.stages || [])
      .filter((s) => s.publishedToClient)
      .map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status === 'completed_internal' ? 'completed' : s.status,
        order: s.order,
        clientNote: s.clientNote,
        publishedAt: s.publishedAt,
      }));

    const activeStage =
      (params.project.stages || []).find((s) => s.id === params.project.activeStageId) ||
      (params.project.stages || []).find((s) => s.status === 'in_progress') ||
      (params.project.stages || [])[0];

    const eligibleReviews: EligibleReviewTarget[] = (params.assignments || [])
      .filter(
        (a) =>
          a.projectId === params.project.id &&
          (a.status === 'validated' || a.status === 'closed')
      )
      .map((a) => ({
        missionId: a.id,
        missionCode: a.missionCode,
        missionTitle: a.title,
        workerId: a.workerId,
        workerProfessionalId: a.workerProfessionalId,
        workerName: a.workerName,
        workerPhotoUrl: a.workerPhotoUrl,
        workerRole: a.role,
      }));

    const paySummary = linkedOrder
      ? computeOrderPaymentSummary(
          linkedOrder,
          params.project.depositRequiredPercent ?? params.defaultDepositPercent ?? 50
        )
      : null;

    const shouldShowFin =
      params.showFinancials !== undefined
        ? params.showFinancials
        : Boolean(prev?.authorizedFinancials?.showToClient || linkedOrder?.acceptedAmount || linkedOrder?.depositAmount);

    await setDoc(
      doc(db, 'musala_client_views', tokenHash),
      omitUndefined({
        id: tokenHash,
        active: true,
        orderId: linkedOrder?.id || prev?.orderId || params.project.sourceOrderId || params.project.id,
        orderCode: linkedOrder?.orderCode || prev?.orderCode || params.project.sourceOrderCode || '',
        orderStatus: linkedOrder?.status || prev?.orderStatus || 'project_created',
        clientName: linkedOrder?.clientName || params.project.clientName,
        serviceType: params.project.serviceType,
        siteLocation: params.project.location,
        projectId: params.project.id,
        projectCode: params.project.projectCode || null,
        projectName: params.project.name,
        status: params.project.status,
        progressPercentage: params.project.progressPercentage,
        activeStageName:
          activeStage?.name ||
          publishedStages.slice(-1)[0]?.name ||
          ORDER_STATUS_LABELS[linkedOrder?.status || 'project_created'],
        stagesSummary: publishedStages,
        approvedMediaUrls,
        messages,
        deliveryInfo: {
          location: params.project.deliveryInfo?.location || params.project.location,
          targetDate:
            params.project.deliveryInfo?.targetDate ||
            params.project.targetEndDate ||
            'À confirmer',
          notes: params.project.deliveryInfo?.notes,
        },
        authorizedFinancials:
          shouldShowFin && linkedOrder && paySummary
            ? {
                showToClient: true,
                quoteReference: params.project.quoteReference || linkedOrder.quoteReference,
                acceptedAmount: paySummary.referenceAmount > 0 ? paySummary.referenceAmount : undefined,
                depositAmount: paySummary.recordedPaymentTotal,
                depositRequiredPercent: paySummary.requiredDepositPercent,
                remainingAmount: paySummary.remainingAmount,
                depositPaid: paySummary.depositThresholdMet,
                currency: paySummary.currency,
                paymentsSummary: (linkedOrder.paymentHistory || []).map((p) => ({
                  date: p.date,
                  amount: p.amount,
                  currency: p.currency,
                  method: p.method,
                  reference: p.reference,
                })),
              }
            : { showToClient: false, currency: linkedOrder?.currency || 'USD' },
        ...(eligibleReviews.length > 0 || prev?.eligibleReviews
          ? { eligibleReviews: eligibleReviews.length > 0 ? eligibleReviews : prev?.eligibleReviews || [] }
          : {}),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );

    await logMusalaActivity({
      action: 'project.publish_client_portal',
      resourceType: 'musala_client_views',
      resourceId: params.project.projectCode || params.project.id,
      details: `Mise à jour projet & portail client publiée (${params.project.progressPercentage}%)`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });

    return { projectId, portalSynced: true };
  };

  return { projects, loading, error, saveProject, deleteProject, publishProjectToClientPortal };
}

// ============================================================================
// WORKERS (Role-scoped: worker reads ONLY own profile)
// ============================================================================
export function useMusalaWorkers(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, permissions, sessionStatus } = useAuth();
  const [workers, setWorkers] = useState<MusalaWorker[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setWorkers([]);
      setError(null);
      setLoading(false);
      return;
    }

    const canListAll =
      isAdmin ||
      isPrimaryOwner ||
      isDG ||
      userProfile?.role === 'dg' ||
      userProfile?.role === 'project_manager' ||
      userProfile?.role === 'customer_manager' ||
      userProfile?.role === 'team_lead';

    setLoading(true);
    setError(null);
    const colRef = collection(db, 'musala_workers');
    const q = canListAll
      ? query(colRef, limit(200))
      : query(colRef, where('userId', '==', user.uid), limit(5));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: MusalaWorker[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaWorker, 'id'>),
        }));
        setWorkers(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_workers'));
        setWorkers([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isAdmin]);

  const saveWorker = async (worker: MusalaWorker) => {
    const docId = worker.id || 'w_' + Date.now();
    await setDoc(
      doc(db, 'musala_workers', docId),
      omitUndefined({
        ...worker,
        id: docId,
        updatedAt: serverTimestamp(),
        createdAt: worker.createdAt || serverTimestamp(),
      }),
      { merge: true }
    );
    await logMusalaActivity({
      action: 'worker.save',
      resourceType: 'musala_workers',
      resourceId: docId,
      details: `Travailleur ${worker.professionalId} — ${worker.fullName}`,
      actorRole: isAdmin ? 'admin' : userProfile?.role || 'project_manager',
    });
    return docId;
  };

  /**
   * Scoped self-update for an authenticated worker (or staff linked to a worker profile).
   * Strictly strips forbidden fields (functionTitle, status, userId, teamId, salary, etc.)
   * matching `isValidWorkerSelfUpdate` in firestore.rules.
   */
  const updateMyWorkerProfile = async (
    workerId: string,
    input: WorkerSelfEditablePayload
  ) => {
    if (!auth.currentUser) throw new Error('Non authentifié.');
    const check = buildWorkerSelfUpdatePayload(input as Record<string, unknown>);
    if (!check.ok) {
      throw new Error(check.error);
    }
    const cleanPayload = omitUndefined(check.payload);
    if (Object.keys(cleanPayload).length === 0) return;

    await updateDoc(doc(db, 'musala_workers', workerId), {
      ...cleanPayload,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'worker.profile_self_update',
      resourceType: 'musala_workers',
      resourceId: workerId,
      details: `Mise à jour du profil travailleur (champs: ${Object.keys(cleanPayload).join(', ')})`,
      actorRole: isAdmin ? 'admin' : userProfile?.role || 'worker',
    });
  };

  /**
   * Admin / authorized staff update of a worker's official position (`functionTitle`).
   * Strictly logged in immutable `musala_activity_logs` and notified to the worker.
   */
  const updateWorkerOfficialPosition = async (params: {
    workerId: string;
    workerUid?: string;
    workerName: string;
    previousTitle: string;
    newTitle: string;
    newSpecialty?: string;
    primaryTradeId?: string;
    primaryTradeCode?: string;
    primaryTradeName?: string;
    note?: string;
  }) => {
    const cleanTitle = params.newTitle.trim();
    if (cleanTitle.length < 2 || cleanTitle.length > 120) {
      throw new Error('Le poste officiel doit contenir entre 2 et 120 caractères.');
    }
    const matchedSeed =
      !params.primaryTradeId
        ? DEFAULT_SEED_TRADES.find((t) => t.name.toLowerCase() === cleanTitle.toLowerCase())
        : undefined;
    const resolvedTradeId = params.primaryTradeId || matchedSeed?.id;
    const resolvedTradeCode = params.primaryTradeCode || matchedSeed?.code;
    const resolvedTradeName = params.primaryTradeName || matchedSeed?.name;

    const patch: Record<string, unknown> = {
      functionTitle: cleanTitle,
      updatedAt: serverTimestamp(),
    };
    if (typeof params.newSpecialty === 'string' && params.newSpecialty.trim()) {
      patch.specialty = params.newSpecialty.trim().slice(0, 120);
    }
    if (resolvedTradeId) patch.primaryTradeId = resolvedTradeId;
    if (resolvedTradeCode) patch.primaryTradeCode = resolvedTradeCode;
    if (resolvedTradeName) patch.primaryTradeName = resolvedTradeName;

    const actorRole = isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager';
    await updateDoc(doc(db, 'musala_workers', params.workerId), patch);
    await logMusalaActivity({
      action: 'worker.official_position_update',
      resourceType: 'musala_workers',
      resourceId: params.workerId,
      beforeSummary: params.previousTitle || 'Non défini',
      afterSummary: cleanTitle,
      details: `Poste officiel de ${params.workerName} modifié : "${params.previousTitle || '—'}" → "${cleanTitle}"${params.note ? ` (${params.note.slice(0, 200)})` : ''}`,
      actorRole,
    });
    if (params.workerUid) {
      await sendMusalaNotification({
        userId: params.workerUid,
        title: 'Poste officiel ICDD mis à jour',
        message: `Votre poste officiel est désormais : ${cleanTitle}.${params.note ? ` Note : ${params.note}` : ''}`,
        type: 'validation',
      });
    }
  };

  /**
   * P0-1: Atomically creates/updates a worker AND synchronizes permanent `musala_teams.memberIds[]`
   * + closes/opens permanent `teamHistory` entries without leaving orphan or duplicate links.
   */
  const saveWorkerWithTeamSync = async (
    worker: MusalaWorker,
    previousTeamId?: string | null,
    knownTeams: MusalaTeam[] = []
  ) => {
    const docId = worker.id || 'w_' + Date.now();
    const todayIso = new Date().toISOString().split('T')[0];

    const candidateTeamIds = Array.from(
      new Set(
        [
          previousTeamId || undefined,
          worker.teamId || undefined,
          ...knownTeams
            .filter((t) => t.type === 'permanent' && (t.memberIds || []).includes(docId))
            .map((t) => t.id),
        ].filter((v): v is string => Boolean(v && v.trim()))
      )
    );

    const workerRef = doc(db, 'musala_workers', docId);
    const teamRefs = candidateTeamIds.map((tid) => doc(db, 'musala_teams', tid));

    await runTransaction(db, async (tx) => {
      const [workerSnap, ...teamSnaps] = await Promise.all([
        tx.get(workerRef),
        ...teamRefs.map((r) => tx.get(r)),
      ]);

      const existingWorker = workerSnap.exists()
        ? ({ id: workerSnap.id, ...(workerSnap.data() as Omit<MusalaWorker, 'id'>) })
        : undefined;

      const freshTeams: MusalaTeam[] = teamSnaps
        .filter((s) => s.exists())
        .map((s) => ({ id: s.id, ...(s.data() as Omit<MusalaTeam, 'id'>) }));

      const mergedTeams = [
        ...freshTeams,
        ...knownTeams.filter((kt) => !freshTeams.some((ft) => ft.id === kt.id)),
      ];

      const syncPlan = computeWorkerPermanentTeamSync({
        workerId: docId,
        workerStatus: worker.status,
        previousTeamId: existingWorker?.teamId ?? previousTeamId ?? null,
        existingHistory: worker.teamHistory ?? existingWorker?.teamHistory ?? [],
        nextTeamId: worker.teamId ?? null,
        allTeams: mergedTeams,
        todayIso,
      });

      const workerPayload = omitUndefined({
        ...worker,
        id: docId,
        teamId: syncPlan.workerTeamFields.teamId ?? '',
        primaryTeamName: syncPlan.workerTeamFields.primaryTeamName ?? '',
        primaryTeamLeadName: syncPlan.workerTeamFields.primaryTeamLeadName ?? '',
        teamHistory: syncPlan.workerTeamFields.teamHistory,
        updatedAt: serverTimestamp(),
        createdAt: existingWorker?.createdAt || worker.createdAt || serverTimestamp(),
      });

      tx.set(workerRef, workerPayload, { merge: true });

      for (const [tid, nextMemberIds] of Object.entries(syncPlan.teamMemberPatches)) {
        tx.update(doc(db, 'musala_teams', tid), {
          memberIds: nextMemberIds,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await logMusalaActivity({
      action: 'worker.save_sync',
      resourceType: 'musala_workers',
      resourceId: docId,
      details: `Travailleur ${worker.professionalId} — ${worker.fullName} (équipe: ${worker.teamId || 'aucune'})`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
    return docId;
  };

  /**
   * Atomically creates (or idempotently links) a `musala_workers` operational record
   * from an existing active `role === 'worker'` user account, linking `users/{uid}.workerId`
   * and `musala_staff_directory/{uid}.workerId` without altering `role` or `status`.
   */
  const provisionWorkerFromUser = async (params: {
    uid: string;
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
    knownTeams?: MusalaTeam[];
  }): Promise<MusalaWorker> => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');

    const cleanUid = (params.uid || '').trim();
    if (!cleanUid) throw new Error('UID utilisateur requis pour activer le travailleur.');

    if (isTestUserAccount({ displayName: params.displayName, email: params.email })) {
      throw new Error(
        'Activation refusée : les comptes de test ne peuvent pas être enregistrés comme travailleurs officiels.'
      );
    }

    const canReadUsersDoc = isAdmin || isPrimaryOwner || isDG;
    const staffDirRef = doc(db, 'musala_staff_directory', cleanUid);
    const staffSnap = await getDoc(staffDirRef).catch(() => null);
    const staffData = staffSnap?.exists()
      ? (staffSnap.data() as MusalaStaffDirectoryEntry)
      : null;

    let userDocData: UserProfile | null = null;
    if (canReadUsersDoc) {
      const userSnap = await getDoc(doc(db, 'users', cleanUid)).catch(() => null);
      if (userSnap?.exists()) {
        userDocData = userSnap.data() as UserProfile;
      }
    }

    const resolvedRole = userDocData?.role || staffData?.role || 'worker';
    const resolvedStatus = userDocData?.status || staffData?.status || 'active';
    if (resolvedRole !== 'worker') {
      throw new Error(
        `Activation refusée : le compte sélectionné a le rôle "${resolvedRole}" (seul le rôle "worker" est éligible).`
      );
    }
    if (resolvedStatus !== 'active') {
      throw new Error(
        `Activation refusée : le compte utilisateur est au statut "${resolvedStatus}".`
      );
    }

    const detId = buildDeterministicWorkerId(cleanUid);
    const memMatch =
      workers.find((w) => w.userId === cleanUid) ||
      (userDocData?.workerId ? workers.find((w) => w.id === userDocData.workerId) : undefined) ||
      (staffData?.workerId ? workers.find((w) => w.id === staffData.workerId) : undefined) ||
      workers.find((w) => w.id === detId);

    const candidateWorkerIds = Array.from(
      new Set([memMatch?.id, userDocData?.workerId, staffData?.workerId, detId].filter(Boolean) as string[])
    );

    let liveExistingWorker: MusalaWorker | null = null;
    for (const cid of candidateWorkerIds) {
      const snap = await getDoc(doc(db, 'musala_workers', cid)).catch(() => null);
      if (snap?.exists()) {
        liveExistingWorker = { id: snap.id, ...(snap.data() as Omit<MusalaWorker, 'id'>) };
        break;
      }
    }

    const todayIso = new Date().toISOString().split('T')[0];

    if (liveExistingWorker) {
      if (liveExistingWorker.userId && liveExistingWorker.userId !== cleanUid) {
        throw new Error(
          `Conflit d’intégrité : la fiche ${liveExistingWorker.professionalId || liveExistingWorker.id} est déjà liée à un autre compte.`
        );
      }

      let teamMemberPatches: Record<string, string[]> = {};
      let existingWorkerUpdates: Partial<MusalaWorker> = {};
      if (params.teamId && !liveExistingWorker.teamId && liveExistingWorker.status === 'active') {
        const syncPlan = computeWorkerPermanentTeamSync({
          workerId: liveExistingWorker.id,
          workerStatus: liveExistingWorker.status,
          previousTeamId: null,
          existingHistory: liveExistingWorker.teamHistory || [],
          nextTeamId: params.teamId,
          allTeams: params.knownTeams || [],
          todayIso,
        });
        teamMemberPatches = syncPlan.teamMemberPatches;
        existingWorkerUpdates = {
          teamId: syncPlan.workerTeamFields.teamId ?? undefined,
          primaryTeamName: syncPlan.workerTeamFields.primaryTeamName ?? undefined,
          primaryTeamLeadName: syncPlan.workerTeamFields.primaryTeamLeadName ?? undefined,
          teamHistory: syncPlan.workerTeamFields.teamHistory,
        };
      }

      const batch = writeBatch(db);
      if (!liveExistingWorker.userId || Object.keys(existingWorkerUpdates).length > 0) {
        batch.update(
          doc(db, 'musala_workers', liveExistingWorker.id),
          omitUndefined({
            userId: cleanUid,
            ...existingWorkerUpdates,
            updatedAt: serverTimestamp(),
          })
        );
      }
      if (userDocData?.workerId !== liveExistingWorker.id) {
        batch.update(doc(db, 'users', cleanUid), {
          workerId: liveExistingWorker.id,
          updatedAt: serverTimestamp(),
        });
      }
      if (staffSnap?.exists()) {
        if (staffData?.workerId !== liveExistingWorker.id) {
          batch.update(staffDirRef, {
            workerId: liveExistingWorker.id,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (canReadUsersDoc) {
        batch.set(staffDirRef, {
          uid: cleanUid,
          displayName: (
            liveExistingWorker.fullName ||
            params.displayName ||
            userDocData?.displayName ||
            'Travailleur ICDD'
          ).slice(0, 120),
          role: 'worker',
          status: 'active',
          workerId: liveExistingWorker.id,
          updatedAt: serverTimestamp(),
        });
      }
      for (const [tid, nextMemberIds] of Object.entries(teamMemberPatches)) {
        batch.update(doc(db, 'musala_teams', tid), {
          memberIds: nextMemberIds,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      const linkedResult: MusalaWorker = {
        ...liveExistingWorker,
        ...existingWorkerUpdates,
        userId: cleanUid,
      };
      await logMusalaActivity({
        action: 'worker.provision_from_user',
        resourceType: 'musala_workers',
        resourceId: liveExistingWorker.id,
        details: `Liaison idempotente fiche ${linkedResult.professionalId} (${linkedResult.fullName}) au compte ${cleanUid}`,
        actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
      });
      return linkedResult;
    }

    const existingCodes = new Set(workers.map((w) => (w.professionalId || '').trim().toUpperCase()));
    let seq = workers.length;
    let professionalId = generateWorkerCode(seq);
    while (existingCodes.has(professionalId.toUpperCase())) {
      seq += 1;
      professionalId = generateWorkerCode(seq);
    }

    const builtWorker = buildProvisionedWorkerFromUser({
      uid: cleanUid,
      workerId: detId,
      professionalId,
      displayName: params.displayName ?? userDocData?.displayName ?? staffData?.displayName,
      firstName: params.firstName ?? userDocData?.firstName,
      lastName: params.lastName ?? userDocData?.lastName,
      email: params.email ?? userDocData?.email,
      phone: params.phone ?? userDocData?.phone,
      photoUrl: params.photoUrl ?? userDocData?.photoUrl,
      primaryTradeId: params.primaryTradeId,
      primaryTradeCode: params.primaryTradeCode,
      primaryTradeName: params.primaryTradeName,
      functionTitle: params.functionTitle,
      specialty: params.specialty,
      secondarySpecialties: params.secondarySpecialties,
      skills: params.skills,
      availability: params.availability,
      teamId: params.teamId,
      hireDate: todayIso,
    });

    let teamMemberPatches: Record<string, string[]> = {};
    let finalWorker: MusalaWorker = builtWorker;
    if (params.teamId) {
      const syncPlan = computeWorkerPermanentTeamSync({
        workerId: detId,
        workerStatus: builtWorker.status,
        previousTeamId: null,
        existingHistory: [],
        nextTeamId: params.teamId,
        allTeams: params.knownTeams || [],
        todayIso,
      });
      teamMemberPatches = syncPlan.teamMemberPatches;
      finalWorker = {
        ...builtWorker,
        teamId: syncPlan.workerTeamFields.teamId ?? undefined,
        primaryTeamName: syncPlan.workerTeamFields.primaryTeamName ?? undefined,
        primaryTeamLeadName: syncPlan.workerTeamFields.primaryTeamLeadName ?? undefined,
        teamHistory: syncPlan.workerTeamFields.teamHistory,
      };
    }

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'musala_workers', detId),
      omitUndefined({
        ...finalWorker,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.update(doc(db, 'users', cleanUid), {
      workerId: detId,
      updatedAt: serverTimestamp(),
    });
    if (staffSnap?.exists()) {
      batch.update(staffDirRef, {
        workerId: detId,
        updatedAt: serverTimestamp(),
      });
    } else if (canReadUsersDoc) {
      batch.set(staffDirRef, {
        uid: cleanUid,
        displayName: finalWorker.fullName.slice(0, 120),
        role: 'worker',
        status: 'active',
        workerId: detId,
        updatedAt: serverTimestamp(),
      });
    }
    for (const [tid, nextMemberIds] of Object.entries(teamMemberPatches)) {
      batch.update(doc(db, 'musala_teams', tid), {
        memberIds: nextMemberIds,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    await logMusalaActivity({
      action: 'worker.provision_from_user',
      resourceType: 'musala_workers',
      resourceId: detId,
      details: `Activation fiche travailleur ${finalWorker.professionalId} (${finalWorker.fullName}) liée au compte ${cleanUid}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });

    await sendMusalaNotification({
      userId: cleanUid,
      title: `Profil travailleur activé (${finalWorker.professionalId})`,
      message: `Votre fiche opérationnelle Musala (${finalWorker.functionTitle}) est maintenant active et prête pour les équipes.`,
      type: 'general',
    });

    return finalWorker;
  };

  const deleteWorker = async (workerId: string) => {
    const [asgSnap, cstSnap] = await Promise.all([
      getDocs(query(collection(db, 'musala_assignments'), where('workerId', '==', workerId), limit(5))),
      getDocs(query(collection(db, 'musala_constats'), where('assignedWorkerId', '==', workerId), limit(5))),
    ]);
    if (!asgSnap.empty || !cstSnap.empty) {
      throw new Error(
        'Suppression bloquée : ce travailleur possède des missions ou constats enregistrés. Passez son statut à "Inactif" pour préserver l’historique.'
      );
    }
    const target = workers.find((w) => w.id === workerId);
    let linkedUserSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
    if (target?.userId) {
      try {
        linkedUserSnap = await getDoc(doc(db, 'users', target.userId));
      } catch {
        linkedUserSnap = null;
      }
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'musala_workers', workerId));
    if (target?.userId && linkedUserSnap?.exists()) {
      const linkedUser = linkedUserSnap.data() as UserProfile;
      batch.update(doc(db, 'users', target.userId), { workerId: null, updatedAt: serverTimestamp() });
      batch.set(doc(db, 'musala_staff_directory', target.userId), {
        uid: target.userId,
        displayName: (linkedUser.displayName || linkedUser.email || 'Collaborateur ICDD').slice(0, 120),
        role: linkedUser.role,
        status: linkedUser.status,
        workerId: null,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await logMusalaActivity({
      action: 'worker.delete',
      resourceType: 'musala_workers',
      resourceId: workerId,
      details: `Suppression travailleur ${workerId}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
  };

  /**
   * M9-03: Worker self-declares or adds documentary evidence to a skill without bypassing PM/DG/OWNER validation.
   */
  const declareWorkerSkill = async (params: {
    worker: MusalaWorker;
    skillName: string;
    tradeId?: string;
    level?: SkillLevel;
    evidenceNote?: string;
    evidenceUrl?: string;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Travailleur'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();

    const workerRef = doc(db, 'musala_workers', params.worker.id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(workerRef);
      if (!snap.exists()) throw new Error('Fiche travailleur introuvable.');
      const liveWorker = { id: snap.id, ...(snap.data() as Omit<MusalaWorker, 'id'>) };
      const update = buildWorkerSkillDeclarationUpdate({
        worker: liveWorker,
        skillName: params.skillName,
        tradeId: params.tradeId,
        level: params.level,
        evidenceNote: params.evidenceNote,
        evidenceUrl: params.evidenceUrl,
        actorUid: currentUser.uid,
        actorName,
        nowIso,
      });
      tx.update(workerRef, {
        skills: update.skills,
        skillRecords: update.skillRecords,
        updatedAt: serverTimestamp(),
      });
    });

    await logMusalaActivity({
      action: 'worker.skill_declare',
      resourceType: 'musala_workers',
      resourceId: params.worker.id,
      details: `Compétence déclarée/documentée : ${params.skillName}`,
      actorRole: userProfile?.role || 'worker',
    });
  };

  /**
   * M9-03 / M9-05: PM, DG, or OWNER validates, verifies, rejects, or expires a worker skill with full audit trail.
   */
  const validateWorkerSkill = async (params: {
    workerId: string;
    skillName: string;
    nextStatus: Extract<WorkerSkillStatus, 'verified' | 'validated' | 'rejected' | 'expired'>;
    reason?: string;
    expiresAt?: string;
    level?: SkillLevel;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Responsable'
    ).slice(0, 120);
    const actorRole = isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager';
    const nowIso = new Date().toISOString();

    let targetUid: string | undefined;
    const workerRef = doc(db, 'musala_workers', params.workerId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(workerRef);
      if (!snap.exists()) throw new Error('Fiche travailleur introuvable.');
      const liveWorker = { id: snap.id, ...(snap.data() as Omit<MusalaWorker, 'id'>) };
      targetUid = liveWorker.userId;
      const update = buildSkillValidationTransition({
        worker: liveWorker,
        skillName: params.skillName,
        nextStatus: params.nextStatus,
        actorUid: currentUser.uid,
        actorName,
        actorRole,
        authority: {
          isPrimaryOwner,
          isDg: isDG,
          userRole: userProfile?.role,
          sessionStatus,
          explicitPermissions: permissions,
        },
        reason: params.reason,
        expiresAt: params.expiresAt,
        level: params.level,
        nowIso,
      });
      tx.update(workerRef, {
        skills: update.skills,
        skillRecords: update.skillRecords,
        verifiedSkills: update.verifiedSkills,
        updatedAt: serverTimestamp(),
      });
    });

    await logMusalaActivity({
      action: `worker.skill_${params.nextStatus}`,
      resourceType: 'musala_workers',
      resourceId: params.workerId,
      details: `Compétence "${params.skillName}" → ${params.nextStatus}${params.reason ? ` (${params.reason})` : ''}`,
      actorRole,
    });

    if (targetUid) {
      await sendMusalaNotification({
        userId: targetUid,
        title: `Compétence : ${params.skillName}`,
        message: `Statut mis à jour : ${params.nextStatus}${params.reason ? ` — ${params.reason}` : ''}`,
        type: 'validation',
      });
    }
  };

  const updateWorkerAvailability = async (params: {
    workerId: string;
    availability: WorkerAvailability;
    availabilityNote?: string;
    unavailableUntil?: string;
  }) => {
    await updateDoc(
      doc(db, 'musala_workers', params.workerId),
      omitUndefined({
        availability: params.availability,
        availabilityNote: params.availabilityNote?.trim() || '',
        unavailableUntil: params.unavailableUntil?.trim() || '',
        updatedAt: serverTimestamp(),
      })
    );
    await logMusalaActivity({
      action: 'worker.availability_update',
      resourceType: 'musala_workers',
      resourceId: params.workerId,
      details: `Disponibilité mise à jour : ${params.availability}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
  };

  return {
    workers,
    loading,
    error,
    saveWorker,
    saveWorkerWithTeamSync,
    provisionWorkerFromUser,
    updateMyWorkerProfile,
    updateWorkerOfficialPosition,
    declareWorkerSkill,
    validateWorkerSkill,
    updateWorkerAvailability,
    deleteWorker,
  };
}

// ============================================================================
// POSITION / SPECIALTY CHANGE REQUESTS (Worker submits -> Owner/DG approves/rejects)
// ============================================================================
export function useMusalaPositionRequests(enabled = true) {
  const {
    user,
    userProfile,
    isAdmin,
    isPrimaryOwner,
    isDG,
    explicitGrantedPermissions,
    revokedPermissions,
    sessionStatus,
  } = useAuth();
  const [requests, setRequests] = useState<MusalaPositionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Strict 1:1 mirror of firestore.rules (Owner / DG / explicit workers.update)
  const canReviewAll = canReviewPositionRequests({
    sessionStatus,
    isAdmin,
    isPrimaryOwner,
    isDg: isDG,
    explicitGrantedPermissions,
    revokedPermissions,
  });

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setRequests([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const colRef = collection(db, 'musala_position_requests');
    const q = canReviewAll
      ? query(colRef, limit(150))
      : query(colRef, where('workerUid', '==', user.uid), limit(50));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: MusalaPositionRequest[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaPositionRequest, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = (a.createdAt as Timestamp | undefined)?.toMillis?.() || 0;
          const tb = (b.createdAt as Timestamp | undefined)?.toMillis?.() || 0;
          return tb - ta;
        });
        setRequests(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_position_requests'));
        setRequests([]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, canReviewAll]);

  const submitPositionRequest = async (params: {
    worker: MusalaWorker;
    requestedFunctionTitle: string;
    requestedSpecialty?: string;
    reason: string;
  }) => {
    if (!auth.currentUser) throw new Error('Non authentifié.');
    if (params.worker.userId !== auth.currentUser.uid) {
      throw new Error('Vous ne pouvez soumettre une demande que pour votre propre fiche travailleur.');
    }
    const validation = validatePositionRequestInput({
      currentFunctionTitle: params.worker.functionTitle || '',
      requestedFunctionTitle: params.requestedFunctionTitle,
      requestedSpecialty: params.requestedSpecialty,
      reason: params.reason,
    });
    if (!validation.ok) {
      throw new Error(validation.error);
    }

    const reqId = `preq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const docData = omitUndefined({
      id: reqId,
      workerId: params.worker.id,
      workerUid: auth.currentUser.uid,
      workerName: (params.worker.fullName || userProfile?.displayName || 'Travailleur').slice(0, 120),
      workerProfessionalId: (params.worker.professionalId || '').slice(0, 60),
      currentFunctionTitle: (params.worker.functionTitle || '').slice(0, 120),
      requestedFunctionTitle: validation.requestedFunctionTitle,
      ...(validation.requestedSpecialty
        ? { requestedSpecialty: validation.requestedSpecialty }
        : {}),
      reason: validation.reason,
      status: 'pending' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'musala_position_requests', reqId), docData);
    await logMusalaActivity({
      action: 'worker.position_request_create',
      resourceType: 'musala_position_requests',
      resourceId: reqId,
      beforeSummary: params.worker.functionTitle || 'Non défini',
      afterSummary: validation.requestedFunctionTitle,
      details: `Demande de changement de poste soumise par ${params.worker.fullName} : "${params.worker.functionTitle || '—'}" → "${validation.requestedFunctionTitle}"`,
      actorRole: isAdmin ? 'admin' : userProfile?.role || 'worker',
    });
    return reqId;
  };

  const reviewPositionRequest = async (
    req: MusalaPositionRequest,
    decision: 'approved' | 'rejected',
    reviewNote: string = ''
  ) => {
    if (!auth.currentUser) throw new Error('Non authentifié.');
    const guard = canApproveSpecificPositionRequest({
      callerUid: auth.currentUser.uid,
      sessionStatus,
      isAdmin,
      isPrimaryOwner,
      isDg: isDG,
      explicitGrantedPermissions,
      revokedPermissions,
      requestWorkerUid: req.workerUid,
      requestStatus: req.status,
    });
    if (!guard.ok) {
      throw new Error('error' in guard ? guard.error : 'Action non autorisée.');
    }

    const reviewerUid = auth.currentUser.uid;
    const reviewerName = (
      userProfile?.displayName ||
      auth.currentUser.displayName ||
      auth.currentUser.email ||
      'Administrateur'
    ).slice(0, 120);
    const cleanNote = reviewNote.trim().slice(0, 1000);
    const nowIso = new Date().toISOString();

    const reqRef = doc(db, 'musala_position_requests', req.id);
    const workerRef = doc(db, 'musala_workers', req.workerId);

    // Atomic transaction: all reads before writes; guarantees request status transition +
    // official functionTitle update commit or roll back together and prevents concurrent double-review.
    await runTransaction(db, async (tx) => {
      const liveSnap = await tx.get(reqRef);
      if (!liveSnap.exists()) {
        throw new Error('Demande de changement de poste introuvable.');
      }
      const liveData = liveSnap.data() as MusalaPositionRequest;
      if (liveData.status !== 'pending') {
        throw new Error('Cette demande a déjà été traitée par un autre administrateur.');
      }

      if (decision === 'approved') {
        const workerSnap = await tx.get(workerRef);
        if (!workerSnap.exists()) {
          throw new Error('Fiche travailleur introuvable.');
        }
        tx.update(reqRef, {
          status: decision,
          reviewedByUid: reviewerUid,
          reviewedByName: reviewerName,
          reviewNote: cleanNote,
          reviewedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
        const matchedSeedTrade = DEFAULT_SEED_TRADES.find(
          (t) =>
            t.name.trim().toLowerCase() === liveData.requestedFunctionTitle.trim().toLowerCase()
        );
        const workerPatch: Record<string, unknown> = {
          functionTitle: liveData.requestedFunctionTitle.slice(0, 120),
          ...(matchedSeedTrade
            ? {
                primaryTradeId: matchedSeedTrade.id,
                primaryTradeCode: matchedSeedTrade.code,
                primaryTradeName: matchedSeedTrade.name,
              }
            : {}),
          updatedAt: serverTimestamp(),
        };
        if (liveData.requestedSpecialty?.trim()) {
          workerPatch.specialty = liveData.requestedSpecialty.trim().slice(0, 120);
        }
        tx.update(workerRef, workerPatch);
      } else {
        tx.update(reqRef, {
          status: decision,
          reviewedByUid: reviewerUid,
          reviewedByName: reviewerName,
          reviewNote: cleanNote,
          reviewedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await logMusalaActivity({
      action: decision === 'approved' ? 'worker.position_request_approve' : 'worker.position_request_reject',
      resourceType: 'musala_position_requests',
      resourceId: req.id,
      beforeSummary: req.currentFunctionTitle || 'Non défini',
      afterSummary: decision === 'approved' ? req.requestedFunctionTitle : `Refusé (${req.requestedFunctionTitle})`,
      details: `Demande ${req.id} de ${req.workerName} ${decision === 'approved' ? 'approuvée' : 'refusée'}${cleanNote ? ` — Motif : ${cleanNote}` : ''}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'staff',
    });

    await sendMusalaNotification({
      userId: req.workerUid,
      title:
        decision === 'approved'
          ? 'Demande de poste approuvée'
          : 'Demande de poste refusée',
      message:
        decision === 'approved'
          ? `Votre poste officiel chez ICDD a été mis à jour : ${req.requestedFunctionTitle}.${cleanNote ? ` Commentaire : ${cleanNote}` : ''}`
          : `Votre demande pour le poste "${req.requestedFunctionTitle}" n’a pas été retenue.${cleanNote ? ` Motif : ${cleanNote}` : ''}`,
      type: decision === 'approved' ? 'validation' : 'general',
    });
  };

  return {
    requests,
    loading,
    error,
    canReviewAll,
    submitPositionRequest,
    reviewPositionRequest,
  };
}

// ============================================================================
// TEAMS (Model BOTH: permanent & temporary teams)
// ============================================================================
export function useMusalaTeams(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, hasPermission, sessionStatus } = useAuth();
  const [teams, setTeams] = useState<MusalaTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setTeams([]);
      setError(null);
      setLoading(false);
      return;
    }

    const role = userProfile?.role;
    const canListAll =
      isAdmin ||
      isPrimaryOwner ||
      isDG ||
      role === 'dg' ||
      role === 'project_manager' ||
      role === 'customer_manager' ||
      hasPermission('teams.manage');

    let q;
    if (canListAll) {
      q = query(collection(db, 'musala_teams'), limit(100));
    } else if (role === 'team_lead') {
      q = query(collection(db, 'musala_teams'), where('leadUid', '==', user.uid), limit(50));
    } else if (role === 'worker' && userProfile?.workerId) {
      q = query(
        collection(db, 'musala_teams'),
        where('memberIds', 'array-contains', userProfile.workerId),
        limit(30)
      );
    } else {
      setTeams([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setTeams(
          snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MusalaTeam, 'id'>),
          }))
        );
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_teams'));
        setTeams([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, userProfile?.workerId, isAdmin]);

  const saveTeam = async (team: MusalaTeam) => {
    const docId = team.id || 'team_' + Date.now();
    await setDoc(
      doc(db, 'musala_teams', docId),
      omitUndefined({
        ...team,
        id: docId,
        updatedAt: serverTimestamp(),
        createdAt: team.createdAt || serverTimestamp(),
      }),
      { merge: true }
    );
    await logMusalaActivity({
      action: 'team.save',
      resourceType: 'musala_teams',
      resourceId: docId,
      details: `Équipe ${team.teamCode} (${team.type}) — ${team.name}`,
    });
    return docId;
  };

  /**
   * P0-1: Atomically creates/updates a team AND synchronizes permanent workers'
   * `teamId`, `primaryTeamName`, `primaryTeamLeadName`, and `teamHistory` + removes
   * transferred workers from any prior permanent team.
   */
  const saveTeamWithMemberSync = async (
    team: MusalaTeam,
    previousMemberIds: string[] = [],
    knownWorkers: MusalaWorker[] = [],
    knownTeams: MusalaTeam[] = []
  ) => {
    const docId = team.id || 'team_' + Date.now();
    const todayIso = new Date().toISOString().split('T')[0];

    const involvedWorkerIds = Array.from(
      new Set([
        ...previousMemberIds,
        ...(team.memberIds || []),
        ...knownWorkers.filter((w) => w.teamId === docId).map((w) => w.id),
      ])
    ).filter(Boolean);

    const otherPermanentTeamIds = Array.from(
      new Set(
        knownTeams
          .filter(
            (t) =>
              t.id !== docId &&
              t.type === 'permanent' &&
              (t.memberIds || []).some((mid) => involvedWorkerIds.includes(mid))
          )
          .map((t) => t.id)
      )
    );

    const teamRef = doc(db, 'musala_teams', docId);
    const workerRefs = involvedWorkerIds.map((wid) => doc(db, 'musala_workers', wid));
    const otherTeamRefs = otherPermanentTeamIds.map((tid) => doc(db, 'musala_teams', tid));

    await runTransaction(db, async (tx) => {
      const [teamSnap, ...restSnaps] = await Promise.all([
        tx.get(teamRef),
        ...workerRefs.map((r) => tx.get(r)),
        ...otherTeamRefs.map((r) => tx.get(r)),
      ]);

      const workerSnaps = restSnaps.slice(0, workerRefs.length);
      const otherTeamSnaps = restSnaps.slice(workerRefs.length);

      const existingTeam = teamSnap.exists()
        ? ({ id: teamSnap.id, ...(teamSnap.data() as Omit<MusalaTeam, 'id'>) })
        : undefined;

      const freshWorkers: MusalaWorker[] = workerSnaps
        .filter((s) => s.exists())
        .map((s) => ({ id: s.id, ...(s.data() as Omit<MusalaWorker, 'id'>) }));
      const mergedWorkers = [
        ...freshWorkers,
        ...knownWorkers.filter((kw) => !freshWorkers.some((fw) => fw.id === kw.id)),
      ];

      const freshOtherTeams: MusalaTeam[] = otherTeamSnaps
        .filter((s) => s.exists())
        .map((s) => ({ id: s.id, ...(s.data() as Omit<MusalaTeam, 'id'>) }));
      const mergedOtherTeams = [
        ...freshOtherTeams,
        ...knownTeams.filter((kt) => kt.id !== docId && !freshOtherTeams.some((ft) => ft.id === kt.id)),
      ];

      const actorUid = auth.currentUser?.uid || user?.uid || 'system';
      const actorName = userProfile?.displayName || auth.currentUser?.email || 'Project Manager';

      const plan = computeTeamMembersBidirectionalSync({
        team: { ...team, id: docId },
        previousMemberIds: existingTeam?.memberIds || previousMemberIds,
        nextMemberIds: team.memberIds || [],
        allWorkers: mergedWorkers,
        allTeams: mergedOtherTeams,
        todayIso,
        actorUid,
        actorName,
        reason: team.assignmentReason,
      });

      const mergedMemberHistory = [
        ...(existingTeam?.memberHistory || team.memberHistory || []),
        ...plan.memberHistoryEntries,
      ];

      tx.set(
        teamRef,
        omitUndefined({
          ...team,
          id: docId,
          memberIds: plan.dedupedMemberIds,
          memberHistory: mergedMemberHistory,
          updatedAt: serverTimestamp(),
          createdAt: existingTeam?.createdAt || team.createdAt || serverTimestamp(),
        }),
        { merge: true }
      );

      for (const [wid, patch] of Object.entries(plan.workerPatches)) {
        tx.update(doc(db, 'musala_workers', wid), {
          teamId: patch.teamId ?? '',
          primaryTeamName: patch.primaryTeamName ?? '',
          primaryTeamLeadName: patch.primaryTeamLeadName ?? '',
          teamHistory: patch.teamHistory,
          updatedAt: serverTimestamp(),
        });
      }

      for (const [otherTid, nextMemberIds] of Object.entries(plan.otherPermanentTeamPatches)) {
        tx.update(doc(db, 'musala_teams', otherTid), {
          memberIds: nextMemberIds,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await logMusalaActivity({
      action: 'team.save_sync',
      resourceType: 'musala_teams',
      resourceId: docId,
      details: `Équipe ${team.teamCode} (${team.type}) — ${team.name} (${team.memberIds?.length || 0} membres, chef: ${team.leadName})`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
    return docId;
  };

  const deleteTeam = async (teamId: string) => {
    const [tempAsgSnap, permMembersSnap] = await Promise.all([
      getDocs(query(collection(db, 'musala_assignments'), where('temporaryTeamId', '==', teamId), limit(5))),
      getDocs(query(collection(db, 'musala_workers'), where('teamId', '==', teamId), limit(10))),
    ]);
    if (!tempAsgSnap.empty) {
      throw new Error(
        'Suppression bloquée : cette équipe est référencée sur des missions enregistrées. Utilisez le statut "Archivée".'
      );
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'musala_teams', teamId));
    permMembersSnap.docs.forEach((wDoc) => {
      batch.update(wDoc.ref, {
        teamId: '',
        primaryTeamName: '',
        primaryTeamLeadName: '',
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    await logMusalaActivity({
      action: 'team.delete',
      resourceType: 'musala_teams',
      resourceId: teamId,
      details: `Suppression équipe ${teamId}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
  };

  return { teams, loading, error, saveTeam, saveTeamWithMemberSync, deleteTeam };
}

// ============================================================================
// MISSIONS & ASSIGNMENTS (ICDD-M-XXXX — Role-scoped)
// ============================================================================
export function useMusalaAssignments(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [assignments, setAssignments] = useState<MusalaAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setAssignments([]);
      setError(null);
      setLoading(false);
      return;
    }

    const canListAll =
      isAdmin ||
      isPrimaryOwner ||
      isDG ||
      userProfile?.role === 'dg' ||
      userProfile?.role === 'project_manager' ||
      userProfile?.role === 'customer_manager';
    const isLead = userProfile?.role === 'team_lead';

    setLoading(true);
    setError(null);
    const colRef = collection(db, 'musala_assignments');
    const q = canListAll
      ? query(colRef, limit(200))
      : isLead
      ? query(colRef, where('teamLeadUid', '==', user.uid), limit(150))
      : query(colRef, where('userId', '==', user.uid), limit(150));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setAssignments(
          snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MusalaAssignment, 'id'>),
          }))
        );
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_assignments'));
        setAssignments([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isAdmin]);

  const saveAssignment = async (assignment: MusalaAssignment) => {
    const docId = assignment.id || 'asg_' + Date.now();
    await setDoc(
      doc(db, 'musala_assignments', docId),
      omitUndefined({
        ...assignment,
        id: docId,
        updatedAt: serverTimestamp(),
        assignedAt: assignment.assignedAt || serverTimestamp(),
      }),
      { merge: true }
    );
    if (assignment.userId) {
      await sendMusalaNotification({
        userId: assignment.userId,
        title: `Nouvelle mission ${assignment.missionCode}`,
        message: `Vous êtes affecté(e) à "${assignment.title}" (${assignment.projectName || assignment.projectId}). Échéance : ${assignment.dueDate}.`,
        type: 'mission',
      });
    }
    await logMusalaActivity({
      action: 'assignment.save',
      resourceType: 'musala_assignments',
      resourceId: docId,
      details: `Mission ${assignment.missionCode} — ${assignment.workerProfessionalId} (${assignment.status})`,
    });
    return docId;
  };

  const updateAssignmentStatus = async (
    assignmentId: string,
    status: MissionStatus,
    worker?: MusalaWorker
  ) => {
    const todayIso = new Date().toISOString().split('T')[0];
    const targetAsg = assignments.find((a) => a.id === assignmentId);
    const batch = writeBatch(db);
    batch.update(doc(db, 'musala_assignments', assignmentId), {
      status,
      eligibleForClientReview: status === 'validated' || status === 'closed',
      updatedAt: serverTimestamp(),
    });
    if ((status === 'validated' || status === 'closed') && worker && targetAsg?.temporaryTeamId) {
      batch.update(doc(db, 'musala_workers', worker.id), {
        teamHistory: closeTemporaryTeamAssignmentHistory(worker.teamHistory, {
          teamId: targetAsg.temporaryTeamId,
          missionCode: targetAsg.missionCode,
          projectId: targetAsg.projectId,
          endDate: todayIso,
          status: 'completed',
          reason: `Mission ${targetAsg.missionCode} ${status}`,
        }),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await logMusalaActivity({
      action: 'assignment.status',
      resourceType: 'musala_assignments',
      resourceId: assignmentId,
      details: `Statut mission passé à ${status}`,
    });
  };

  /**
   * P0-3 & M9-09/10/11: Creates or reassigns a mission while validating active worker status
   * & matching/conflict evaluation, preserving `assignmentHistory`, and atomically synchronizing
   * `project.assignedUids` and `project.teamIds`.
   */
  const saveAssignmentWithSync = async (params: {
    assignment: MusalaAssignment;
    worker: MusalaWorker;
    project?: MusalaProject;
    tempTeam?: MusalaTeam;
    allAssignments?: MusalaAssignment[];
    allTeams?: MusalaTeam[];
    evaluation?: WorkerMatchingEvaluation;
    conflictOverrideReason?: string;
    isReassignment?: boolean;
    reason?: string;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    validateWorkerAssignable(params.worker);

    if (params.evaluation && !params.evaluation.eligible) {
      const hasHard = params.evaluation.blockingReasons.some(
        (b) => b.code !== 'constat_slot_conflict' && b.code !== 'mission_schedule_conflict'
      );
      const override = (params.conflictOverrideReason || '').trim();
      if (hasHard || !params.evaluation.canOverrideWithJustification || override.length < 10) {
        throw new Error(
          params.evaluation.blockingReasons[0]?.message ||
            'Travailleur non éligible pour cette mission.'
        );
      }
    }

    const docId = params.assignment.id || 'asg_' + Date.now();
    const todayIso = new Date().toISOString().split('T')[0];
    const actorName =
      userProfile?.displayName || currentUser.displayName || currentUser.email || 'Project Manager';

    let finalAssignment: MusalaAssignment = { ...params.assignment, id: docId };
    let projectPatch: { assignedUids: string[]; teamIds: string[] } | undefined;

    if (params.isReassignment) {
      const reas = computeMissionReassignment({
        assignment: finalAssignment,
        nextWorker: params.worker,
        nextTempTeam: params.tempTeam,
        project: params.project,
        allAssignments: params.allAssignments || assignments,
        allTeams: params.allTeams,
        evaluation: params.evaluation,
        conflictOverrideReason: params.conflictOverrideReason,
        actorUid: currentUser.uid,
        actorName,
        reason: params.reason || 'Réaffectation PM',
        todayIso,
      });
      finalAssignment = { ...finalAssignment, ...reas.assignmentPatch };
      projectPatch = reas.projectMembershipPatch;
    } else {
      const initialHist = finalAssignment.assignmentHistory?.length
        ? finalAssignment.assignmentHistory
        : [
            {
              date: finalAssignment.startDate || todayIso,
              workerId: params.worker.id,
              workerProfessionalId: params.worker.professionalId,
              workerUid: params.worker.userId || '',
              workerName: params.worker.fullName,
              ...(params.tempTeam ? { temporaryTeamId: params.tempTeam.id } : {}),
              assignedByUid: currentUser.uid,
              assignedByName: actorName,
              reason: params.reason?.trim() || 'Affectation initiale',
            },
          ];
      finalAssignment = { ...finalAssignment, assignmentHistory: initialHist };

      if (params.project) {
        projectPatch = {
          assignedUids: Array.from(
            new Set([
              ...(params.project.assignedUids || []),
              ...(params.worker.userId ? [params.worker.userId] : []),
              ...(params.assignment.teamLeadUid ? [params.assignment.teamLeadUid] : []),
              ...(params.tempTeam?.leadUid ? [params.tempTeam.leadUid] : []),
            ])
          ),
          teamIds: Array.from(
            new Set([
              ...(params.project.teamIds || []),
              ...(params.tempTeam ? [params.tempTeam.id] : []),
              ...(params.worker.teamId ? [params.worker.teamId] : []),
            ])
          ),
        };
      }
    }

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'musala_assignments', docId),
      omitUndefined({
        ...finalAssignment,
        updatedAt: serverTimestamp(),
        assignedAt: finalAssignment.assignedAt || serverTimestamp(),
      }),
      { merge: true }
    );

    if (params.project && projectPatch) {
      batch.update(doc(db, 'musala_projects', params.project.id), {
        assignedUids: projectPatch.assignedUids,
        teamIds: projectPatch.teamIds,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.tempTeam) {
      const alreadyRecorded = (params.worker.teamHistory || []).some(
        (h) => h.type === 'temporary' && h.teamId === params.tempTeam!.id && h.missionCode === finalAssignment.missionCode
      );
      if (!alreadyRecorded) {
        batch.update(doc(db, 'musala_workers', params.worker.id), {
          teamHistory: [
            ...(params.worker.teamHistory || []),
            {
              teamId: params.tempTeam.id,
              teamCode: params.tempTeam.teamCode,
              teamName: params.tempTeam.name,
              type: 'temporary' as const,
              ...(params.project ? { projectId: params.project.id } : {}),
              missionCode: finalAssignment.missionCode,
              startDate: todayIso,
            },
          ],
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    if (params.worker.userId) {
      await sendMusalaNotification({
        userId: params.worker.userId,
        title: params.isReassignment
          ? `Mission réaffectée (${finalAssignment.missionCode})`
          : `Nouvelle mission ${finalAssignment.missionCode}`,
        message: `Vous êtes affecté(e) à "${finalAssignment.title}" (${finalAssignment.projectName || finalAssignment.projectId}). Échéance : ${finalAssignment.dueDate}.`,
        type: 'mission',
      });
    }
    await logMusalaActivity({
      action: params.isReassignment ? 'assignment.reassign' : 'assignment.save_sync',
      resourceType: 'musala_assignments',
      resourceId: docId,
      details: `Mission ${finalAssignment.missionCode} → ${params.worker.professionalId} (${params.worker.fullName})`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });

    return docId;
  };

  return {
    assignments,
    loading,
    error,
    saveAssignment,
    saveAssignmentWithSync,
    updateAssignmentStatus,
  };
}

// ============================================================================
// TASKS (Role-scoped, no self-approval)
// ============================================================================
export function useMusalaTasks(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [tasks, setTasks] = useState<MusalaTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setTasks([]);
      setError(null);
      setLoading(false);
      return;
    }

    const canListAll =
      isAdmin || isPrimaryOwner || isDG || userProfile?.role === 'dg' || userProfile?.role === 'project_manager';
    const isLead = userProfile?.role === 'team_lead';

    setLoading(true);
    setError(null);
    const colRef = collection(db, 'musala_tasks');
    const q = canListAll
      ? query(colRef, limit(200))
      : isLead
      ? query(colRef, where('teamLeadUid', '==', user.uid), limit(150))
      : query(colRef, where('assigneeUid', '==', user.uid), limit(150));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setTasks(
          snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MusalaTask, 'id'>),
          }))
        );
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_tasks'));
        setTasks([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isAdmin]);

  const saveTask = async (task: MusalaTask) => {
    const docId = task.id || 'task_' + Date.now();
    await setDoc(
      doc(db, 'musala_tasks', docId),
      omitUndefined({
        ...task,
        id: docId,
        updatedAt: serverTimestamp(),
        createdAt: task.createdAt || serverTimestamp(),
      }),
      { merge: true }
    );
    if (task.assigneeUid) {
      await sendMusalaNotification({
        userId: task.assigneeUid,
        title: 'Nouvelle tâche assignée',
        message: `${task.title} — Échéance : ${task.dueDate}`,
        type: 'task',
      });
    }
    return docId;
  };

  const saveTaskWithValidation = async (
    task: MusalaTask,
    project: MusalaProject | undefined,
    worker: MusalaWorker | undefined
  ) => {
    validateTaskStageMembership(project, task.stageId);
    validateWorkerAssignable(worker);
    return saveTask(task);
  };

  const updateTaskStatus = async (
    taskId: string,
    status: MusalaTask['status'],
    blockerReason?: string
  ) => {
    const payload: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
    if (blockerReason !== undefined) payload.blockerReason = blockerReason;
    await updateDoc(doc(db, 'musala_tasks', taskId), payload);
  };

  return { tasks, loading, error, saveTask, saveTaskWithValidation, updateTaskStatus };
}

// ============================================================================
// CONSTATS TERRAIN — DECISION D1 ISOLATED WORKFLOW
// (CM proposes -> PM assigns/reassigns technician -> Technician reports -> PM validates)
// Workers NEVER access musala_orders; they read ONLY assigned musala_constats.
// ============================================================================
export function useMusalaConstats(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [constats, setConstats] = useState<MusalaConstat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setConstats([]);
      setError(null);
      setLoading(false);
      return;
    }

    const canListAll =
      isAdmin ||
      isPrimaryOwner ||
      isDG ||
      userProfile?.role === 'dg' ||
      userProfile?.role === 'project_manager' ||
      userProfile?.role === 'customer_manager';

    setLoading(true);
    setError(null);
    const colRef = collection(db, 'musala_constats');
    const q = canListAll
      ? query(colRef, limit(150))
      : query(colRef, where('assignedWorkerUid', '==', user.uid), limit(50));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaConstat, 'id'>),
        }));
        list.sort((a, b) => (b.proposedDate || '').localeCompare(a.proposedDate || ''));
        setConstats(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_constats'));
        setConstats([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isAdmin]);

  /** D1 Step 1: CM proposes a constat date (Mardi/Jeudi/Samedi) + technical brief for PM assignment. */
  const proposeConstat = async (params: {
    order: MusalaOrder;
    proposedDate: string;
    timeSlot: string;
    technicalBrief: string;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const proposerName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Responsable Client'
    ).slice(0, 120);

    const constatId = `cst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const year = new Date().getFullYear();
    const constatCode = `ICDD-V-${year}-${String(Math.floor(100 + Math.random() * 900))}`;

    const payload = buildConstatProposalPayload({
      id: constatId,
      constatCode,
      order: params.order,
      proposedDate: params.proposedDate,
      timeSlot: params.timeSlot,
      technicalBrief: params.technicalBrief,
      proposerUid: currentUser.uid,
      proposerName,
    });

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'musala_constats', constatId),
      omitUndefined({
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.update(doc(db, 'musala_orders', params.order.id), {
      status: params.order.status === 'new_request' || params.order.status === 'info_incomplete'
        ? 'constat_to_schedule'
        : params.order.status,
      constatAppointments: [
        ...(params.order.constatAppointments || []),
        {
          id: constatId,
          date: payload.proposedDate,
          dayLabel: payload.dayLabel,
          timeSlot: payload.timeSlot,
          status: 'proposed',
          notes: payload.technicalBrief,
          updatedAt: new Date().toISOString(),
        },
      ],
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await logMusalaActivity({
      action: 'constat.propose',
      resourceType: 'musala_constats',
      resourceId: constatId,
      details: `Constat ${constatCode} proposé pour ${params.order.orderCode} (${payload.dayLabel} ${payload.proposedDate}) — en attente affectation PM`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'customer_manager',
    });
    return constatId;
  };

  /** D1 Step 2: PM selects/validates/reassigns an active technician with Firebase UID & matching/conflict guard. */
  const assignConstatTechnician = async (params: {
    constat: MusalaConstat;
    worker: MusalaWorker;
    reason?: string;
    evaluation?: WorkerMatchingEvaluation;
    conflictOverrideReason?: string;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Project Manager'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();

    const patch = buildConstatTechnicianAssignmentPatch({
      constat: params.constat,
      worker: params.worker,
      actorUid: currentUser.uid,
      actorName,
      reason: params.reason,
      nowIso,
      evaluation: params.evaluation,
      conflictOverrideReason: params.conflictOverrideReason,
    });

    await updateDoc(
      doc(db, 'musala_constats', params.constat.id),
      omitUndefined({
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );

    if (params.worker.userId) {
      await sendMusalaNotification({
        userId: params.worker.userId,
        title: `Visite constat ${params.constat.constatCode}`,
        message: `${params.constat.dayLabel} ${params.constat.proposedDate} (${params.constat.timeSlot}) à ${params.constat.siteLocation} — ${params.constat.serviceType}`,
        type: 'constat',
      });
    }

    await logMusalaActivity({
      action: 'constat.assign_technician',
      resourceType: 'musala_constats',
      resourceId: params.constat.id,
      details: `Technicien ${params.worker.fullName} (${params.worker.professionalId}) affecté au constat ${params.constat.constatCode}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
  };

  /** D1 Step 3: Assigned field technician submits measurements, observations, and photos ONLY. */
  const submitConstatReport = async (params: {
    constat: MusalaConstat;
    measurements: string;
    observations: string;
    mediaUrls?: string[];
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    if (params.constat.assignedWorkerUid !== currentUser.uid) {
      throw new Error('Seul le technicien affecté peut soumettre ce compte-rendu de constat.');
    }
    const cleanObs = params.observations.trim();
    const cleanMeas = params.measurements.trim();
    if (!cleanObs && !cleanMeas) {
      throw new Error('Renseignez au moins les mesures ou observations du terrain.');
    }

    const nowIso = new Date().toISOString();
    await updateDoc(
      doc(db, 'musala_constats', params.constat.id),
      omitUndefined({
        measurements: cleanMeas.slice(0, 2000),
        observations: cleanObs.slice(0, 2000),
        mediaUrls: (params.mediaUrls || []).filter(Boolean).slice(0, 12),
        status: 'completed',
        completedAt: nowIso,
        completedByUid: currentUser.uid,
        updatedAt: serverTimestamp(),
      })
    );

    if (params.constat.assignedByUid) {
      await sendMusalaNotification({
        userId: params.constat.assignedByUid,
        title: `Constat ${params.constat.constatCode} réalisé`,
        message: `${params.constat.assignedWorkerName || 'Le technicien'} a transmis les mesures terrain pour ${params.constat.orderCode}.`,
        type: 'constat',
      });
    }
    if (params.constat.proposedByUid && params.constat.proposedByUid !== params.constat.assignedByUid) {
      await sendMusalaNotification({
        userId: params.constat.proposedByUid,
        title: `Constat ${params.constat.constatCode} terminé`,
        message: `Le compte-rendu terrain de ${params.constat.orderCode} est disponible pour préparation du devis.`,
        type: 'constat',
      });
    }

    await logMusalaActivity({
      action: 'constat.submit_report',
      resourceType: 'musala_constats',
      resourceId: params.constat.id,
      details: `Compte-rendu constat ${params.constat.constatCode} soumis par le technicien`,
      actorRole: userProfile?.role || 'worker',
    });
  };

  /** D1 Step 4: PM/Admin validates the completed constat. */
  const validateConstat = async (params: { constat: MusalaConstat; note?: string }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    if (params.constat.status !== 'completed') {
      throw new Error('Seul un constat terminé par le technicien peut être validé.');
    }
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Project Manager'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();

    await updateDoc(
      doc(db, 'musala_constats', params.constat.id),
      omitUndefined({
        status: 'validated',
        validatedByUid: currentUser.uid,
        validatedByName: actorName,
        validatedAt: nowIso,
        validationNote: (params.note || '').trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      })
    );

    await logMusalaActivity({
      action: 'constat.validate',
      resourceType: 'musala_constats',
      resourceId: params.constat.id,
      details: `Constat ${params.constat.constatCode} validé par ${actorName}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
  };

  return {
    constats,
    loading,
    error,
    proposeConstat,
    assignConstatTechnician,
    submitConstatReport,
    validateConstat,
  };
}

// ============================================================================
// PROGRESS REPORTS (Distinct Team Lead verify vs PM validate; NO self-approval)
// ============================================================================
export function useMusalaReports(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [reports, setReports] = useState<MusalaProgressReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setReports([]);
      setError(null);
      setLoading(false);
      return;
    }

    const canListAll =
      isAdmin || isPrimaryOwner || isDG || userProfile?.role === 'dg' || userProfile?.role === 'project_manager';
    const isLead = userProfile?.role === 'team_lead';

    setLoading(true);
    setError(null);
    const colRef = collection(db, 'musala_progress_reports');
    const q = canListAll
      ? query(colRef, limit(200))
      : isLead
      ? query(colRef, where('teamLeadUid', '==', user.uid), limit(150))
      : query(colRef, where('workerUid', '==', user.uid), limit(100));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setReports(
          snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MusalaProgressReport, 'id'>),
          }))
        );
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_progress_reports'));
        setReports([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isAdmin]);

  const saveReport = async (report: MusalaProgressReport) => {
    if (!auth.currentUser) throw new Error('Authentification requise.');
    const docId = report.id || 'rep_' + Date.now();
    await setDoc(
      doc(db, 'musala_progress_reports', docId),
      omitUndefined({
        ...report,
        id: docId,
        workerUid: auth.currentUser.uid,
        status: 'pending',
        submittedAt: report.submittedAt || serverTimestamp(),
      }),
      { merge: true }
    );
    await logMusalaActivity({
      action: 'report.submit',
      resourceType: 'musala_progress_reports',
      resourceId: docId,
      details: `Rapport soumis pour projet ${report.projectName || report.projectId} (${report.progressPercentage}%)`,
    });
    return docId;
  };

  /** Step 1: Team Lead verification (distinct from PM final validation). */
  const verifyReport = async (
    report: MusalaProgressReport,
    decision: 'verified' | 'returned_for_correction',
    verifierName: string,
    notes?: string
  ) => {
    if (!auth.currentUser) throw new Error('Authentification requise.');
    if (report.workerUid === auth.currentUser.uid) {
      throw new Error('Vous ne pouvez pas vérifier votre propre rapport.');
    }
    await updateDoc(doc(db, 'musala_progress_reports', report.id), {
      status: decision,
      verifierUid: auth.currentUser.uid,
      verifierName,
      verificationNotes: notes || '',
      verifiedAt: serverTimestamp(),
    });
    await sendMusalaNotification({
      userId: report.workerUid,
      title: decision === 'verified' ? 'Rapport vérifié par le chef d’équipe' : 'Rapport retourné pour correction',
      message: notes || `Statut de votre rapport : ${decision}.`,
      type: 'report',
    });
    await logMusalaActivity({
      action: `report.${decision}`,
      resourceType: 'musala_progress_reports',
      resourceId: report.id,
      details: `Vérification Team Lead : ${decision}${notes ? ` — ${notes}` : ''}`,
    });
  };

  /** Step 2: Project Manager final technical validation (distinct from Team Lead verify). */
  const validateReport = async (
    report: MusalaProgressReport,
    decision: 'approved' | 'rejected' | 'returned_for_correction',
    validatorName: string,
    notes?: string
  ) => {
    if (!auth.currentUser) throw new Error('Authentification requise.');
    await updateDoc(doc(db, 'musala_progress_reports', report.id), {
      status: decision,
      validatorId: auth.currentUser.uid,
      validatorName,
      validationNotes: notes || '',
      validatedAt: serverTimestamp(),
    });
    await sendMusalaNotification({
      userId: report.workerUid,
      title: decision === 'approved' ? 'Rapport validé par le Project Manager' : 'Rapport non validé',
      message: notes || `Décision technique : ${decision}.`,
      type: 'validation',
    });
    await logMusalaActivity({
      action: `report.${decision}`,
      resourceType: 'musala_progress_reports',
      resourceId: report.id,
      details: `Validation PM : ${decision}${notes ? ` — ${notes}` : ''}`,
    });
  };

  return { reports, loading, error, saveReport, verifyReport, validateReport };
}

// ============================================================================
// AFTER_MISSION & TEAM LEAD INTERNAL WORKER REVIEWS
// ============================================================================
export function useMusalaReviews(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [reviews, setReviews] = useState<MusalaWorkerReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setReviews([]);
      setError(null);
      setLoading(false);
      return;
    }

    const canListAll =
      isAdmin ||
      isPrimaryOwner ||
      isDG ||
      userProfile?.role === 'dg' ||
      userProfile?.role === 'project_manager' ||
      userProfile?.role === 'customer_manager';
    const isLead = userProfile?.role === 'team_lead';

    if (!canListAll && !isLead && !userProfile?.workerId) {
      setReviews([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const colRef = collection(db, 'musala_worker_reviews');
    const q = canListAll
      ? query(colRef, limit(200))
      : isLead
      ? query(colRef, where('reviewerUid', '==', user.uid), limit(100))
      : query(colRef, where('workerId', '==', userProfile!.workerId), limit(100));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MusalaWorkerReview, 'id'>) })));
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_worker_reviews'));
        setReviews([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, userProfile?.workerId, isAdmin]);

  const submitInternalReview = async (params: {
    projectId: string;
    projectCode?: string;
    missionId?: string;
    missionCode?: string;
    orderId?: string;
    orderCode?: string;
    worker: MusalaWorker;
    ratings: MusalaWorkerReview['ratings'];
    comment: string;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    if (params.worker.userId && params.worker.userId === currentUser.uid) {
      throw new Error('Vous ne pouvez pas vous évaluer vous-même.');
    }
    const reviewId = `irev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const reviewerName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Chef d’équipe'
    ).slice(0, 120);
    const reviewerRole = isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'team_lead';

    await setDoc(
      doc(db, 'musala_worker_reviews', reviewId),
      omitUndefined({
        id: reviewId,
        reviewType: 'internal' as const,
        orderId: params.orderId || params.projectId,
        orderCode: params.orderCode || params.projectCode || '',
        projectId: params.projectId,
        missionId: params.missionId || `internal_${params.projectId}`,
        missionCode: params.missionCode || params.projectCode || 'INTERNE',
        workerId: params.worker.id,
        workerProfessionalId: params.worker.professionalId || '',
        workerName: params.worker.fullName,
        reviewerUid: currentUser.uid,
        reviewerName,
        reviewerRole,
        ratings: params.ratings,
        comment: params.comment.trim().slice(0, 2000),
        moderated: false,
        moderationStatus: 'visible' as const,
        createdAt: serverTimestamp(),
      })
    );

    if (params.worker.userId) {
      await sendMusalaNotification({
        userId: params.worker.userId,
        title: `Nouvelle évaluation interne (${params.ratings.overall}/5)`,
        message: `${reviewerName} a publié une évaluation interne sur votre travail.`,
        type: 'validation',
      });
    }

    await logMusalaActivity({
      action: 'review.submit_internal',
      resourceType: 'musala_worker_reviews',
      resourceId: reviewId,
      details: `Évaluation interne de ${params.worker.fullName} (${params.ratings.overall}/5) sur projet ${params.projectCode || params.projectId}`,
      actorRole: reviewerRole,
    });

    return reviewId;
  };

  const moderateReview = async (
    reviewId: string,
    moderationStatus: 'visible' | 'hidden' | 'flagged',
    moderationNote?: string
  ) => {
    await updateDoc(doc(db, 'musala_worker_reviews', reviewId), {
      moderated: true,
      moderationStatus,
      moderationNote: moderationNote || '',
    });
    await logMusalaActivity({
      action: 'review.moderate',
      resourceType: 'musala_worker_reviews',
      resourceId: reviewId,
      details: `Statut modération: ${moderationStatus}`,
    });
  };

  return { reviews, loading, error, submitInternalReview, moderateReview };
}

// ============================================================================
// TEAM LEAD -> PM HELP / WORKER ADDITION OR REPLACEMENT REQUESTS
// ============================================================================
export function useMusalaTeamRequests(enabled = true) {
  const { user, userProfile, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [teamRequests, setTeamRequests] = useState<MusalaTeamRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canReviewAll =
    isPrimaryOwner ||
    isDG ||
    userProfile?.role === 'dg' ||
    userProfile?.role === 'project_manager';
  const isLead = userProfile?.role === 'team_lead';

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user || (!canReviewAll && !isLead)) {
      setTeamRequests([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const colRef = collection(db, 'musala_team_requests');
    const q = canReviewAll
      ? query(colRef, limit(150))
      : query(colRef, where('requestedByUid', '==', user.uid), limit(80));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaTeamRequest, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = (a.createdAt as Timestamp | undefined)?.toMillis?.() || 0;
          const tb = (b.createdAt as Timestamp | undefined)?.toMillis?.() || 0;
          return tb - ta;
        });
        setTeamRequests(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_team_requests'));
        setTeamRequests([]);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [enabled, sessionStatus, user?.uid, canReviewAll, isLead]);

  const submitTeamRequest = async (params: {
    type: MusalaTeamRequestType;
    project: MusalaProject;
    team?: MusalaTeam | null;
    suggestedWorker?: MusalaWorker | null;
    targetWorker?: MusalaWorker | null;
    reason: string;
    urgency?: 'normal' | 'high' | 'urgent';
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const check = validateTeamRequestInput({
      type: params.type,
      projectId: params.project.id,
      reason: params.reason,
      suggestedWorkerId: params.suggestedWorker?.id,
      targetWorkerId: params.targetWorker?.id,
    });
    if (!check.ok) {
      throw new Error('error' in check ? check.error : 'Demande invalide.');
    }

    const reqId = `treq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const requesterName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Chef d’équipe'
    ).slice(0, 120);

    await setDoc(
      doc(db, 'musala_team_requests', reqId),
      omitUndefined({
        id: reqId,
        type: params.type,
        projectId: params.project.id,
        projectCode: params.project.projectCode,
        projectName: params.project.name,
        ...(params.team ? { teamId: params.team.id, teamName: params.team.name } : {}),
        requestedByUid: currentUser.uid,
        requestedByName: requesterName,
        ...(params.suggestedWorker
          ? {
              suggestedWorkerId: params.suggestedWorker.id,
              suggestedWorkerName: params.suggestedWorker.fullName,
              suggestedWorkerCode: params.suggestedWorker.professionalId,
            }
          : {}),
        ...(params.targetWorker
          ? {
              targetWorkerId: params.targetWorker.id,
              targetWorkerName: params.targetWorker.fullName,
            }
          : {}),
        reason: params.reason.trim().slice(0, 1500),
        urgency: params.urgency || 'normal',
        status: 'pending' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (params.project.managerId && params.project.managerId !== currentUser.uid) {
      await sendMusalaNotification({
        userId: params.project.managerId,
        title: `Demande équipe (${params.project.projectCode || params.project.name})`,
        message: `${requesterName} : ${params.reason.trim().slice(0, 180)}`,
        type: 'team_request',
      });
    }

    await logMusalaActivity({
      action: 'team_request.create',
      resourceType: 'musala_team_requests',
      resourceId: reqId,
      details: `Demande ${params.type} sur ${params.project.projectCode || params.project.name}${params.suggestedWorker ? ` (candidat: ${params.suggestedWorker.fullName})` : ''}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'team_lead',
    });

    return reqId;
  };

  const reviewTeamRequest = async (
    req: MusalaTeamRequest,
    decision: 'approved' | 'rejected',
    pmNote = ''
  ) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const reviewerName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Project Manager'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();

    await updateDoc(
      doc(db, 'musala_team_requests', req.id),
      omitUndefined({
        status: decision,
        pmNote: pmNote.trim().slice(0, 1000),
        reviewedByUid: currentUser.uid,
        reviewedByName: reviewerName,
        reviewedAt: nowIso,
        updatedAt: serverTimestamp(),
      })
    );

    await sendMusalaNotification({
      userId: req.requestedByUid,
      title: decision === 'approved' ? 'Demande équipe approuvée' : 'Demande équipe refusée',
      message: `${req.projectCode || req.projectName} : ${pmNote.trim() || (decision === 'approved' ? 'Validée par le PM.' : 'Non retenue par le PM.')}`,
      type: 'team_request',
    });

    await logMusalaActivity({
      action: `team_request.${decision}`,
      resourceType: 'musala_team_requests',
      resourceId: req.id,
      details: `Demande équipe ${req.id} ${decision === 'approved' ? 'approuvée' : 'refusée'}`,
      actorRole: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
    });
  };

  return { teamRequests, loading, error, submitTeamRequest, reviewTeamRequest };
}

// ============================================================================
// NOTIFICATIONS & IMMUTABLE ACTIVITY LOGS
// ============================================================================
export function useMusalaNotifications(enabled = true) {
  const { user, sessionStatus } = useAuth();
  const [notifications, setNotifications] = useState<MusalaNotification[]>([]);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setNotifications([]);
      return;
    }
    const q = query(
      collection(db, 'musala_notifications'),
      where('userId', '==', user.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MusalaNotification, 'id'>) }))
        );
      },
      () => setNotifications([])
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid]);

  const markAsRead = async (notificationId: string) => {
    await updateDoc(doc(db, 'musala_notifications', notificationId), { read: true });
  };

  return { notifications, markAsRead };
}

export function useMusalaActivityLogs(enabled = true) {
  const { user, isAdmin, isPrimaryOwner, isDG, hasPermission, sessionStatus } = useAuth();
  const [logs, setLogs] = useState<MusalaActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (
      !enabled ||
      sessionStatus !== 'active' ||
      !user ||
      (!isAdmin && !isPrimaryOwner && !isDG && !hasPermission('activity_logs.read'))
    ) {
      setLogs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(collection(db, 'musala_activity_logs'), orderBy('createdAt', 'desc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MusalaActivityLog, 'id'>) })));
        setLoading(false);
      },
      () => {
        setLogs([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid, isAdmin, isPrimaryOwner, isDG]);

  return { logs, loading };
}

// ============================================================================
// M9-01: OFFICIAL TRADES REGISTRY (`musala_trades`) & SKILLS CATALOG (`musala_skills`)
// OWNER = sole create/edit/deactivate CRUD; DG = business approval authority.
// ============================================================================
export function useMusalaTrades(enabled = true) {
  const { user, userProfile, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [trades, setTrades] = useState<MusalaTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      !enabled ||
      sessionStatus !== 'active' ||
      !user ||
      (!isPrimaryOwner && !isDG && userProfile?.role === 'client')
    ) {
      setTrades([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(collection(db, 'musala_trades'), limit(120));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaTrade, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setTrades(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(logListenerError(err, OperationType.LIST, 'musala_trades'));
        setTrades([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isPrimaryOwner, isDG]);

  const seedDefaultTrades = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser || !isPrimaryOwner) {
      throw new Error('Seul le Propriétaire principal (OWNER) peut initialiser le référentiel des métiers.');
    }
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Propriétaire'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();
    const existingIds = new Set(trades.map((t) => t.id));
    const missing = DEFAULT_SEED_TRADES.filter((t) => !existingIds.has(t.id));
    if (missing.length === 0) return 0;

    const batch = writeBatch(db);
    missing.forEach((t) => {
      batch.set(
        doc(db, 'musala_trades', t.id),
        omitUndefined({
          ...t,
          createdByUid: currentUser.uid,
          createdByName: actorName,
          updatedByUid: currentUser.uid,
          updatedByName: actorName,
          history: [
            {
              date: nowIso,
              authorUid: currentUser.uid,
              authorName: actorName,
              authorRole: 'owner',
              action: 'created' as const,
              note: 'Initialisation officielle du référentiel métiers Musala',
            },
          ],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
    await batch.commit();
    await logMusalaActivity({
      action: 'trades.seed_defaults',
      resourceType: 'musala_trades',
      resourceId: 'batch',
      details: `${missing.length} métier(s) officiel(s) initialisé(s)`,
      actorRole: 'owner',
    });
    return missing.length;
  };

  const saveTrade = async (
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
    },
    existingTrade?: MusalaTrade | null
  ) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Propriétaire'
    ).slice(0, 120);
    const nowIso = new Date().toISOString();

    const payload = validateAndBuildTradePayload({
      input,
      existingTrade,
      allTrades: trades,
      actorUid: currentUser.uid,
      actorName,
      isPrimaryOwner,
      nowIso,
    });

    await setDoc(
      doc(db, 'musala_trades', payload.id),
      omitUndefined({
        ...payload,
        createdAt: existingTrade?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );

    await logMusalaActivity({
      action: existingTrade ? 'trade.update' : 'trade.create',
      resourceType: 'musala_trades',
      resourceId: payload.id,
      details: `Métier ${payload.code} — ${payload.name}`,
      actorRole: 'owner',
    });

    return payload.id;
  };

  const toggleTradeStatus = async (
    trade: MusalaTrade,
    nextStatus: 'active' | 'inactive',
    reason?: string
  ) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Propriétaire'
    ).slice(0, 120);
    const patch = buildTradeStatusChangePatch({
      trade,
      nextStatus,
      actorUid: currentUser.uid,
      actorName,
      isPrimaryOwner,
      reason,
      nowIso: new Date().toISOString(),
    });
    await updateDoc(doc(db, 'musala_trades', trade.id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: nextStatus === 'active' ? 'trade.reactivate' : 'trade.deactivate',
      resourceType: 'musala_trades',
      resourceId: trade.id,
      details: `Métier ${trade.code} (${trade.name}) → ${nextStatus}`,
      actorRole: 'owner',
    });
  };

  const approveTradeAsDg = async (
    trade: MusalaTrade,
    nextApprovalStatus: 'approved' | 'archived',
    note?: string
  ) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const actorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Direction Générale'
    ).slice(0, 120);
    const patch = buildDgTradeApprovalPatch({
      trade,
      nextApprovalStatus,
      actorUid: currentUser.uid,
      actorName,
      isDg: isDG,
      isPrimaryOwner,
      note,
      nowIso: new Date().toISOString(),
    });
    await updateDoc(doc(db, 'musala_trades', trade.id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: nextApprovalStatus === 'approved' ? 'trade.dg_approve' : 'trade.dg_archive',
      resourceType: 'musala_trades',
      resourceId: trade.id,
      details: `Validation métier ${trade.code} → ${nextApprovalStatus}`,
      actorRole: isPrimaryOwner ? 'owner' : 'dg',
    });
  };

  return {
    trades,
    loading,
    error,
    seedDefaultTrades,
    saveTrade,
    toggleTradeStatus,
    approveTradeAsDg,
  };
}

export function useMusalaSkills(enabled = true) {
  const { user, userProfile, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [skillsCatalog, setSkillsCatalog] = useState<MusalaSkillDefinition[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (
      !enabled ||
      sessionStatus !== 'active' ||
      !user ||
      (!isPrimaryOwner && !isDG && userProfile?.role === 'client')
    ) {
      setSkillsCatalog([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'musala_skills'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaSkillDefinition, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setSkillsCatalog(list);
        setLoading(false);
      },
      () => {
        setSkillsCatalog([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid, userProfile?.role, isPrimaryOwner, isDG]);

  return { skillsCatalog, loading };
}

// ============================================================================
// EXTERNAL CLIENT PORTAL (/musala/client — NO traditional account required)
// ============================================================================
export async function fetchClientPortalBySecretToken(
  secretToken: string,
  expectedOrderCode?: string
): Promise<{ view: MusalaClientView; tokenHash: string }> {
  const clean = secretToken.trim();
  if (clean.length < 12) {
    throw new Error("L'identifiant d'accès secret est invalide.");
  }

  const tokenHash = await sha256Hex(clean);
  const accessSnap = await getDoc(doc(db, 'musala_client_access', tokenHash));

  if (!accessSnap.exists()) {
    throw new Error("Accès introuvable ou révoqué. Vérifiez l'identifiant transmis par ICDD.");
  }

  const access = accessSnap.data() as MusalaClientAccess;
  if (!access.active) {
    throw new Error("Cet accès portail client a été révoqué par ICDD.");
  }

  if (access.expiresAt && new Date(access.expiresAt).getTime() < Date.now()) {
    throw new Error("Cet identifiant d'accès a expiré. Veuillez demander un renouvellement à votre responsable client.");
  }

  if (
    expectedOrderCode &&
    expectedOrderCode.trim() &&
    access.orderCode.toUpperCase() !== expectedOrderCode.trim().toUpperCase()
  ) {
    throw new Error("Le numéro de commande ne correspond pas à cet identifiant d'accès secret.");
  }

  const viewSnap = await getDoc(doc(db, 'musala_client_views', tokenHash));
  if (!viewSnap.exists()) {
    throw new Error("La vue client n'est pas encore publiée pour cette commande.");
  }

  const view = viewSnap.data() as MusalaClientView;
  if (!view.active) {
    throw new Error("Ce portail client est actuellement désactivé.");
  }

  return { view, tokenHash };
}

export async function submitClientMissionReview(params: {
  tokenHash: string;
  orderId: string;
  orderCode: string;
  projectId: string;
  missionId: string;
  missionCode: string;
  workerId: string;
  workerProfessionalId: string;
  workerName: string;
  reviewerName: string;
  ratings: MusalaWorkerReview['ratings'];
  comment: string;
}): Promise<void> {
  // Deterministic ID prevents duplicate reviews for the same (mission, worker)
  const reviewId = `${params.missionId}_${params.workerId}`;
  await setDoc(doc(db, 'musala_worker_reviews', reviewId), {
    id: reviewId,
    reviewType: 'client',
    orderId: params.orderId,
    orderCode: params.orderCode,
    projectId: params.projectId,
    missionId: params.missionId,
    missionCode: params.missionCode,
    workerId: params.workerId,
    workerProfessionalId: params.workerProfessionalId,
    workerName: params.workerName,
    accessTokenHash: params.tokenHash,
    reviewerName: params.reviewerName.slice(0, 100),
    ratings: params.ratings,
    comment: params.comment.trim().slice(0, 2000),
    moderated: false,
    moderationStatus: 'visible',
    createdAt: serverTimestamp(),
  });
}

// ============================================================================
// CAISSE & DEVISES (Project Manager Cash Register & Currencies)
// ============================================================================
export const DEFAULT_CASH_CONFIG: MusalaCashConfig = {
  baseCurrency: 'USD',
  currencies: [
    { code: 'USD', label: 'Dollar américain', symbol: '$', ratePerBase: 1, isBase: true },
    { code: 'CDF', label: 'Franc congolais', symbol: 'FC', ratePerBase: 2850, isBase: false },
  ],
};

export function useMusalaCashRegister(enabled = true) {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus } = useAuth();
  const [entries, setEntries] = useState<MusalaCashEntry[]>([]);
  const [config, setConfig] = useState<MusalaCashConfig>(DEFAULT_CASH_CONFIG);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const canAccess =
    enabled &&
    sessionStatus === 'active' &&
    Boolean(user) &&
    (isAdmin || isPrimaryOwner || isDG || userProfile?.role === 'project_manager' || userProfile?.role === 'dg');

  useEffect(() => {
    if (!canAccess) {
      setEntries([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const cfgRef = doc(db, 'app_settings', 'cash_config');
    const unsubCfg = onSnapshot(
      cfgRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<MusalaCashConfig>;
          if (Array.isArray(data.currencies) && data.currencies.length > 0 && typeof data.baseCurrency === 'string') {
            setConfig({
              baseCurrency: data.baseCurrency,
              currencies: data.currencies,
              updatedByUid: data.updatedByUid,
              updatedByName: data.updatedByName,
              updatedAt: data.updatedAt,
            });
          }
        }
      },
      (err) => {
        const code = (err as { code?: string })?.code;
        if (code === 'permission-denied') {
          setError('Accès refusé à la configuration des devises. Vérifiez le déploiement des règles Firestore.');
        }
      }
    );

    const q = query(
      collection(db, 'musala_cash_entries'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const unsubEntries = onSnapshot(
      q,
      (snapshot) => {
        const list: MusalaCashEntry[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusalaCashEntry, 'id'>),
        }));
        setEntries(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        const code = (err as { code?: string })?.code;
        if (code === 'permission-denied') {
          setError('Accès refusé à la caisse Firestore. Déployez les règles Firestore mises à jour.');
          return;
        }
        try {
          handleFirestoreError(err, OperationType.LIST, 'musala_cash_entries');
        } catch (wrapped) {
          setError(wrapped instanceof Error ? wrapped.message : 'Erreur lors du chargement de la caisse.');
        }
      }
    );

    return () => {
      unsubCfg();
      unsubEntries();
    };
  }, [canAccess]);

  const addCashEntry = async (input: {
    type: MusalaCashEntryType;
    amount: number;
    currency: string;
    category: string;
    paymentMethod: MusalaCashPaymentMethod;
    date: string;
    counterparty?: string;
    note: string;
    orderId?: string;
    orderCode?: string;
    projectId?: string;
    projectCode?: string;
  }): Promise<string> => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Le montant doit être strictement supérieur à 0.');
    }
    const cleanCurrency = input.currency.trim().toUpperCase();
    const curDef =
      config.currencies.find((c) => c.code.toUpperCase() === cleanCurrency) ||
      { code: cleanCurrency, label: cleanCurrency, symbol: cleanCurrency, ratePerBase: 1 };
    const rate = curDef.ratePerBase > 0 ? curDef.ratePerBase : 1;
    const baseAmount = Math.round((amount / rate) * 100) / 100;

    const entryId = `cash_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const year = new Date().getFullYear();
    const entryCode = `ICDD-CS-${year}-${String(entries.length + 1).padStart(3, '0')}`;
    const authorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Project Manager'
    ).slice(0, 120);

    const payload: Record<string, unknown> = {
      id: entryId,
      entryCode,
      type: input.type,
      amount: Math.round(amount * 100) / 100,
      currency: cleanCurrency,
      baseAmount,
      baseCurrency: config.baseCurrency || 'USD',
      ratePerBaseUsed: rate,
      category: (input.category || (input.type === 'in' ? 'Encaissement' : 'Dépense')).trim().slice(0, 100),
      paymentMethod: input.paymentMethod,
      date: (input.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
      note: (input.note || '').trim().slice(0, 500),
      authorUid: currentUser.uid,
      authorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.counterparty?.trim()) payload.counterparty = input.counterparty.trim().slice(0, 120);
    if (input.orderId?.trim()) payload.orderId = input.orderId.trim().slice(0, 128);
    if (input.orderCode?.trim()) payload.orderCode = input.orderCode.trim().slice(0, 64);
    if (input.projectId?.trim()) payload.projectId = input.projectId.trim().slice(0, 128);
    if (input.projectCode?.trim()) payload.projectCode = input.projectCode.trim().slice(0, 64);

    try {
      await setDoc(doc(db, 'musala_cash_entries', entryId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `musala_cash_entries/${entryId}`);
    }

    await logMusalaActivity({
      action: input.type === 'in' ? 'cash.entry_in' : 'cash.entry_out',
      resourceType: 'musala_cash_entries',
      resourceId: entryId,
      details: `${input.type === 'in' ? 'Entrée' : 'Sortie'} caisse ${entryCode} : ${amount} ${cleanCurrency} (${payload.category})`,
    });
    return entryId;
  };

  const deleteCashEntry = async (entry: MusalaCashEntry) => {
    try {
      await deleteDoc(doc(db, 'musala_cash_entries', entry.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `musala_cash_entries/${entry.id}`);
    }
    await logMusalaActivity({
      action: 'cash.entry_delete',
      resourceType: 'musala_cash_entries',
      resourceId: entry.id,
      details: `Suppression mouvement caisse ${entry.entryCode} (${entry.amount} ${entry.currency})`,
    });
  };

  const saveCashConfig = async (next: { baseCurrency: string; currencies: MusalaCurrencyDef[] }) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Authentification requise.');
    const baseCode = next.baseCurrency.trim().toUpperCase();
    if (!baseCode || next.currencies.length === 0) {
      throw new Error('Configurez au moins une devise de référence.');
    }
    const normalized = next.currencies.map((c) => {
      const code = c.code.trim().toUpperCase();
      const isBase = code === baseCode;
      return {
        code,
        label: (c.label || code).trim().slice(0, 60),
        symbol: (c.symbol || code).trim().slice(0, 8),
        ratePerBase: isBase ? 1 : Number(c.ratePerBase),
        isBase,
      };
    });
    const seen = new Set<string>();
    for (const c of normalized) {
      if (!/^[A-Z]{2,10}$/.test(c.code)) {
        throw new Error(`Code devise invalide : "${c.code}" (2 à 10 lettres majuscules).`);
      }
      if (seen.has(c.code)) {
        throw new Error(`La devise "${c.code}" est en double.`);
      }
      seen.add(c.code);
      if (!Number.isFinite(c.ratePerBase) || c.ratePerBase <= 0) {
        throw new Error(`Le taux de change pour ${c.code} doit être supérieur à 0.`);
      }
    }
    if (!seen.has(baseCode)) {
      throw new Error('La devise de référence doit figurer dans la liste.');
    }

    const authorName = (
      userProfile?.displayName ||
      currentUser.displayName ||
      currentUser.email ||
      'Project Manager'
    ).slice(0, 120);

    try {
      await setDoc(doc(db, 'app_settings', 'cash_config'), {
        baseCurrency: baseCode,
        currencies: normalized,
        updatedByUid: currentUser.uid,
        updatedByName: authorName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'app_settings/cash_config');
    }

    await logMusalaActivity({
      action: 'cash.config_update',
      resourceType: 'app_settings',
      resourceId: 'cash_config',
      details: `Devises mises à jour : base ${baseCode}, ${normalized.map((c) => `${c.code}=${c.ratePerBase}`).join(', ')}`,
    });
  };

  return {
    entries,
    config,
    loading,
    error,
    addCashEntry,
    deleteCashEntry,
    saveCashConfig,
  };
}

