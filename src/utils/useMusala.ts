import { useState, useEffect } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  Timestamp,
  serverTimestamp,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db, auth, OperationType } from '../lib/firebase';
import { PRIMARY_OWNER_UID, useAuth } from '../context/AuthContext';
import { UserProfile, UserProfileStatus, UserRole } from '../types';
import {
  MusalaActivityLog,
  MusalaAssignment,
  MusalaClientAccess,
  MusalaClientView,
  MusalaNotification,
  MusalaOrder,
  MusalaPermission,
  MusalaProgressReport,
  MusalaProject,
  MusalaTask,
  MusalaTeam,
  MusalaUserPermissionsDoc,
  MusalaWorker,
  MusalaWorkerReview,
  MissionStatus,
} from '../types/musala';
import { generateSecretAccessToken, sha256Hex } from './musalaHelpers';
import { omitUndefined } from './firestoreClean';

const VALID_AUDIT_ROLES = new Set([
  'owner',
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
  const { user, isAdmin, sessionStatus } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userPermissions, setUserPermissions] = useState<Record<string, MusalaUserPermissionsDoc>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user || !isAdmin) {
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
  }, [enabled, sessionStatus, user?.uid, isAdmin]);

  const updateUserRoleAndStatus = async (
    targetUid: string,
    updates: { displayName: string; role: UserRole; status: UserProfileStatus; workerId: string | null }
  ) => {
    await updateDoc(doc(db, 'users', targetUid), {
      displayName: updates.displayName,
      role: updates.role,
      status: updates.status,
      workerId: updates.workerId,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'user.update_role_status',
      resourceType: 'users',
      resourceId: targetUid,
      details: `Rôle=${updates.role}, Statut=${updates.status}, WorkerId=${updates.workerId || 'aucun'}`,
      actorRole: 'admin',
    });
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

  return { users, userPermissions, loading, error, updateUserRoleAndStatus, saveUserPermissions };
}

// ============================================================================
// COMMERCIAL ORDERS (MusalaOrder + Constat Mardi/Jeudi/Samedi + Client Token)
// ============================================================================
export function useMusalaOrders(enabled = true) {
  const { user, sessionStatus } = useAuth();
  const [orders, setOrders] = useState<MusalaOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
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
  }, [enabled, sessionStatus, user?.uid]);

  const saveOrder = async (order: MusalaOrder, actionLabel = 'order.save') => {
    const docId = order.id || `ord_${Date.now()}`;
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
      actorRole: user?.uid === PRIMARY_OWNER_UID ? 'owner' : 'customer_manager',
    });
    return docId;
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
      actorRole: 'admin',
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

  return {
    orders,
    loading,
    error,
    saveOrder,
    markOrderConverted,
    deleteOrder,
    issueClientAccessToken,
    revokeClientAccessToken,
    publishToClientView,
  };
}

// ============================================================================
// PROJECTS (Role-scoped)
// ============================================================================
export function useMusalaProjects(enabled = true) {
  const { user, userProfile, isAdmin, sessionStatus } = useAuth();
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

  return { projects, loading, error, saveProject, deleteProject };
}

// ============================================================================
// WORKERS (Role-scoped: worker reads ONLY own profile)
// ============================================================================
export function useMusalaWorkers(enabled = true) {
  const { user, userProfile, isAdmin, sessionStatus } = useAuth();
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

  const deleteWorker = async (workerId: string) => {
    await deleteDoc(doc(db, 'musala_workers', workerId));
    await logMusalaActivity({
      action: 'worker.delete',
      resourceType: 'musala_workers',
      resourceId: workerId,
      details: `Suppression travailleur ${workerId}`,
    });
  };

  return { workers, loading, error, saveWorker, deleteWorker };
}

// ============================================================================
// TEAMS (Model BOTH: permanent & temporary teams)
// ============================================================================
export function useMusalaTeams(enabled = true) {
  const { user, userProfile, isAdmin, hasPermission, sessionStatus } = useAuth();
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

  const deleteTeam = async (teamId: string) => {
    await deleteDoc(doc(db, 'musala_teams', teamId));
    await logMusalaActivity({
      action: 'team.delete',
      resourceType: 'musala_teams',
      resourceId: teamId,
      details: `Suppression équipe ${teamId}`,
      actorRole: 'admin',
    });
  };

  return { teams, loading, error, saveTeam, deleteTeam };
}

// ============================================================================
// MISSIONS & ASSIGNMENTS (ICDD-M-XXXX — Role-scoped)
// ============================================================================
export function useMusalaAssignments(enabled = true) {
  const { user, userProfile, isAdmin, sessionStatus } = useAuth();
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

  const updateAssignmentStatus = async (assignmentId: string, status: MissionStatus) => {
    await updateDoc(doc(db, 'musala_assignments', assignmentId), {
      status,
      eligibleForClientReview: status === 'validated' || status === 'closed',
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'assignment.status',
      resourceType: 'musala_assignments',
      resourceId: assignmentId,
      details: `Statut mission passé à ${status}`,
    });
  };

  return { assignments, loading, error, saveAssignment, updateAssignmentStatus };
}

// ============================================================================
// TASKS (Role-scoped, no self-approval)
// ============================================================================
export function useMusalaTasks(enabled = true) {
  const { user, userProfile, isAdmin, sessionStatus } = useAuth();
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

    const canListAll = isAdmin || userProfile?.role === 'project_manager';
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

  const updateTaskStatus = async (
    taskId: string,
    status: MusalaTask['status'],
    blockerReason?: string
  ) => {
    const payload: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
    if (blockerReason !== undefined) payload.blockerReason = blockerReason;
    await updateDoc(doc(db, 'musala_tasks', taskId), payload);
  };

  return { tasks, loading, error, saveTask, updateTaskStatus };
}

// ============================================================================
// PROGRESS REPORTS (Distinct Team Lead verify vs PM validate; NO self-approval)
// ============================================================================
export function useMusalaReports(enabled = true) {
  const { user, userProfile, isAdmin, sessionStatus } = useAuth();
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

    const canListAll = isAdmin || userProfile?.role === 'project_manager';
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
// AFTER_MISSION WORKER REVIEWS
// ============================================================================
export function useMusalaReviews(enabled = true) {
  const { user, userProfile, isAdmin, sessionStatus } = useAuth();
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
      userProfile?.role === 'project_manager' ||
      userProfile?.role === 'customer_manager';

    if (!canListAll && !userProfile?.workerId) {
      setReviews([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const colRef = collection(db, 'musala_worker_reviews');
    const q = canListAll
      ? query(colRef, limit(200))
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

  return { reviews, loading, error, moderateReview };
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
  const { user, isAdmin, hasPermission, sessionStatus } = useAuth();
  const [logs, setLogs] = useState<MusalaActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user || (!isAdmin && !hasPermission('activity_logs.read'))) {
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
  }, [enabled, sessionStatus, user?.uid, isAdmin]);

  return { logs, loading };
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
