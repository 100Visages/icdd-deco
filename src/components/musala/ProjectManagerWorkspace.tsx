import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Users,
  Layers,
  Compass,
  FileCheck2,
  Plus,
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Trash2,
  AlertTriangle,
  BarChart3,
  Archive,
  Edit3,
  Eye,
  CalendarCheck2,
  ClipboardCheck,
  ShieldAlert,
  Sparkles,
  Globe,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  DEFAULT_SEED_TRADES,
  MusalaAssignment,
  MusalaOrder,
  MusalaProject,
  MusalaStaffDirectoryEntry,
  MusalaTeam,
  MusalaTrade,
  MusalaWorker,
  TeamType,
  WorkerAvailability,
} from '../../types/musala';
import {
  useMusalaAssignments,
  useMusalaConstats,
  useMusalaOrders,
  useMusalaProjects,
  useMusalaReports,
  useMusalaReviews,
  useMusalaStaffDirectory,
  useMusalaTasks,
  useMusalaTeamRequests,
  useMusalaTeams,
  useMusalaTrades,
  useMusalaUsers,
  useMusalaWorkers,
} from '../../utils/useMusala';
import { useQuotes } from '../../utils/useAppData';
import { useMusalaSettings } from '../../utils/useAdminGovernance';
import {
  evaluateOrderConversionReadiness,
  isTestWorkerRecord,
  rankWorkersForOperation,
  resolveTeamWorkerCandidates,
  resolveWorkerTradeSelection,
  TeamLeadCandidate,
  TeamWorkerCandidate,
  validateTeamLeadCandidate,
} from '../../utils/musalaCoreLogic';
import {
  generateMissionCode,
  generateProjectCode,
  generateTeamCode,
  generateWorkerCode,
  MISSION_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  ROLE_LABELS,
  WORKER_AVAILABILITY_LABELS,
} from '../../utils/musalaHelpers';
import { ConfirmModal } from '../shared/ConfirmModal';
import {
  AlertBanner,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SectionCard,
  StatCard,
  StatusBadge,
  StepFormWizard,
  TabStrip,
} from '../shared/ui';
import {
  EditMissionModal,
  EditProjectModal,
  EditTeamModal,
  EditWorkerModal,
  ProjectClientPortalModal,
  ProjectDetailModal,
  WorkerDetailModal,
} from './PMModals';

interface ProjectManagerWorkspaceProps {
  onNotify: (msg: string) => void;
}

export const ProjectManagerWorkspace: React.FC<ProjectManagerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, canDerogateD2, hasPermission } = useAuth();
  const {
    orders,
    convertOrderToProjectAtomic,
    updateOrderTermsAsPm,
    authorizeOrderDeletion,
    issueClientAccessToken,
    revokeClientAccessToken,
  } = useMusalaOrders(true);
  const { projects, saveProject, deleteProject, publishProjectToClientPortal } = useMusalaProjects(true);
  const { workers, saveWorkerWithTeamSync, provisionWorkerFromUser, deleteWorker } = useMusalaWorkers(true);
  const { teams, saveTeamWithMemberSync, deleteTeam } = useMusalaTeams(true);
  const { trades } = useMusalaTrades(true);
  const { assignments, saveAssignmentWithSync, updateAssignmentStatus } = useMusalaAssignments(true);
  const { tasks } = useMusalaTasks(true);
  const { reports, validateReport } = useMusalaReports(true);
  const { reviews } = useMusalaReviews(true);
  const {
    constats,
    assignConstatTechnician,
    validateConstat,
  } = useMusalaConstats(true);
  const { teamRequests, reviewTeamRequest } = useMusalaTeamRequests(true);
  const { quotes, createAdminQuote, updateQuoteFull } = useQuotes(true);
  const { directory: staffDirectory } = useMusalaStaffDirectory(true);
  const canReadFullUsers = isAdmin || isPrimaryOwner || isDG;
  const { users: privilegedUsers, syncStaffDirectoryFromUsers } = useMusalaUsers(canReadFullUsers);
  const lastDirSyncRef = useRef<string>('');
  const { settings } = useMusalaSettings(true);

  useEffect(() => {
    if (!canReadFullUsers || privilegedUsers.length === 0) return;
    const dirByUid = new Map<string, MusalaStaffDirectoryEntry>(
      staffDirectory.map((d) => [d.uid, d])
    );
    const needsSync = privilegedUsers.some((u) => {
      const entry = dirByUid.get(u.uid);
      const expectedName = (u.displayName || u.email || 'Collaborateur ICDD').slice(0, 120);
      return (
        !entry ||
        entry.role !== u.role ||
        entry.status !== u.status ||
        (entry.workerId || null) !== (u.workerId || null) ||
        entry.displayName !== expectedName
      );
    });
    if (!needsSync) return;
    const signature = privilegedUsers
      .map((u) => `${u.uid}:${u.role}:${u.status}:${u.workerId || ''}:${u.displayName || ''}`)
      .join('|');
    if (lastDirSyncRef.current === signature) return;
    lastDirSyncRef.current = signature;
    syncStaffDirectoryFromUsers(privilegedUsers).catch(() => {
      lastDirSyncRef.current = '';
    });
  }, [canReadFullUsers, privilegedUsers, staffDirectory]);

  const isBusinessOperator =
    isPrimaryOwner ||
    isDG ||
    userProfile?.role === 'dg' ||
    userProfile?.role === 'project_manager';
  const canManageClientAccess = hasPermission('client_portal.manage');

  const activeTrades = useMemo(() => {
    const src = trades.length > 0 ? trades : (DEFAULT_SEED_TRADES as unknown as MusalaTrade[]);
    return src.filter((t) => t.status === 'active');
  }, [trades]);

  const [tab, setTab] = useState<
    'dashboard' | 'constats' | 'projects' | 'missions' | 'teams' | 'workers' | 'reports'
  >('dashboard');
  const [validationNote, setValidationNote] = useState<Record<string, string>>({});
  const [conversionReason, setConversionReason] = useState(
    'Validation manuelle propriétaire / Project Manager'
  );
  const [derogationOrders, setDerogationOrders] = useState<Record<string, boolean>>({});
  const [previewOrder, setPreviewOrder] = useState<MusalaOrder | null>(null);
  const [convertingOrderId, setConvertingOrderId] = useState<string | null>(null);

  // D1 Constat technician selection + conflict override state
  const [constatWorkerPick, setConstatWorkerPick] = useState<Record<string, string>>({});
  const [constatReasonInput, setConstatReasonInput] = useState<Record<string, string>>({});
  const [constatOverrideInput, setConstatOverrideInput] = useState<Record<string, string>>({});
  const [constatValNote, setConstatValNote] = useState<Record<string, string>>({});
  const [deletionNoteInput, setDeletionNoteInput] = useState<Record<string, string>>({});
  const [processingDeletionId, setProcessingDeletionId] = useState<string | null>(null);

  const [editingProject, setEditingProject] = useState<MusalaProject | null>(null);
  const [portalProject, setPortalProject] = useState<MusalaProject | null>(null);
  const [detailProject, setDetailProject] = useState<MusalaProject | null>(null);
  const [teamReqNotes, setTeamReqNotes] = useState<Record<string, string>>({});
  const [editingWorker, setEditingWorker] = useState<MusalaWorker | null>(null);
  const [detailWorker, setDetailWorker] = useState<MusalaWorker | null>(null);
  const [editingTeam, setEditingTeam] = useState<MusalaTeam | null>(null);
  const [editingMission, setEditingMission] = useState<MusalaAssignment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    itemName: string;
    message: string;
    consequences?: string[];
    requireText?: string;
    severity?: 'danger' | 'warning' | 'info';
    confirmLabel?: string;
    action: () => Promise<void>;
  } | null>(null);

  // Modal Creation Wizards state (3 steps each)
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [projectStep, setProjectStep] = useState(0);
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjLoc, setNewProjLoc] = useState('Kinshasa');
  const [newProjDue, setNewProjDue] = useState(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]);

  const [isCreateWorkerOpen, setIsCreateWorkerOpen] = useState(false);
  const [workerStep, setWorkerStep] = useState(0);
  const [creatingWorker, setCreatingWorker] = useState(false);
  const [wLinkedUid, setWLinkedUid] = useState('');
  const [wName, setWName] = useState('');
  const [wTradeId, setWTradeId] = useState('');
  const [wTitle, setWTitle] = useState('Maître Peintre');
  const [wSpec, setWSpec] = useState('Finition intérieure');
  const [wSecondarySpecs, setWSecondarySpecs] = useState('');
  const [wAvailability, setWAvailability] = useState<WorkerAvailability>('available');
  const [wPhone, setWPhone] = useState('');
  const [wEmail, setWEmail] = useState('');
  const [wSkills, setWSkills] = useState('Peinture, Staff');
  const [wTeamId, setWTeamId] = useState('');

  const [isCreateTeamOpen, setIsCreateTeamOpen] = useState(false);
  const [teamStep, setTeamStep] = useState(0);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [tName, setTName] = useState('');
  const [tType, setTType] = useState<TeamType>('permanent');
  const [tDept, setTDept] = useState('Décoration');
  const [tLeadUid, setTLeadUid] = useState('');
  const [tProjectId, setTProjectId] = useState('');

  const [isCreateMissionOpen, setIsCreateMissionOpen] = useState(false);
  const [missionStep, setMissionStep] = useState(0);
  const [creatingMission, setCreatingMission] = useState(false);
  const [mTitle, setMTitle] = useState('');
  const [mProjectId, setMProjectId] = useState('');
  const [mStageId, setMStageId] = useState('');
  const [mWorkerRef, setMWorkerRef] = useState('');
  const [mTempTeamId, setMTempTeamId] = useState('');
  const [mDue, setMDue] = useState(new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0]);
  const [mInstructions, setMInstructions] = useState('');
  const [mOverrideReason, setMOverrideReason] = useState('');

  // Authenticated Team Lead candidates
  const leadCandidates = useMemo<TeamLeadCandidate[]>(() => {
    const map = new Map<string, TeamLeadCandidate>();
    for (const s of staffDirectory) {
      if (
        s.status === 'active' &&
        ['owner', 'dg', 'project_manager', 'team_lead'].includes(s.role)
      ) {
        map.set(s.uid, {
          uid: s.uid,
          displayName: s.displayName || s.uid,
          role: s.role,
          status: s.status,
          workerId: s.workerId,
        });
      }
    }
    if (canReadFullUsers) {
      for (const u of privilegedUsers) {
        if (u.status === 'active' && ['owner', 'dg', 'project_manager', 'team_lead'].includes(u.role)) {
          map.set(u.uid, {
            uid: u.uid,
            displayName: u.displayName || u.email || u.uid,
            role: u.role,
            status: u.status,
            workerId: u.workerId ?? null,
          });
        } else if (map.has(u.uid)) {
          map.delete(u.uid);
        }
      }
    }
    if (user && isBusinessOperator && !map.has(user.uid)) {
      map.set(user.uid, {
        uid: user.uid,
        displayName: userProfile?.displayName || user.displayName || 'Project Manager',
        role: isPrimaryOwner ? 'owner' : isDG ? 'dg' : userProfile?.role || 'project_manager',
        status: userProfile?.status || 'active',
        workerId: userProfile?.workerId ?? null,
      });
    }
    return Array.from(map.values()).sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
  }, [staffDirectory, canReadFullUsers, privilegedUsers, user, userProfile, isBusinessOperator, isPrimaryOwner, isDG]);

  const unlinkedWorkerUsers = useMemo(
    () =>
      resolveTeamWorkerCandidates({
        workers,
        staffDirectory,
        users: canReadFullUsers ? privilegedUsers : [],
      }).filter(
        (c): c is TeamWorkerCandidate & { uid: string } =>
          c.kind === 'worker_user' && Boolean(c.uid)
      ),
    [workers, staffDirectory, canReadFullUsers, privilegedUsers]
  );

  const activeTemporaryTeams = useMemo(
    () => teams.filter((t) => t.type === 'temporary' && t.status === 'active'),
    [teams]
  );

  const selectedMissionProject = useMemo(
    () => projects.find((p) => p.id === mProjectId),
    [projects, mProjectId]
  );

  const missionRankedEvaluations = useMemo(
    () =>
      rankWorkersForOperation({
        workers,
        criteria: {
          operationType: 'mission',
          startDate: new Date().toISOString().split('T')[0],
          endDate: mDue,
          serviceType: selectedMissionProject?.serviceType,
          preferredTemporaryTeamId: mTempTeamId || undefined,
        },
        allAssignments: assignments,
        allConstats: constats,
        allTeams: teams,
      }),
    [workers, mDue, selectedMissionProject?.serviceType, mTempTeamId, assignments, constats, teams]
  );

  const matchedMissionWorker = useMemo(() => {
    const q = mWorkerRef.trim().toLowerCase();
    if (!q) return undefined;
    return workers.find(
      (w) =>
        w.id === mWorkerRef ||
        w.professionalId?.toLowerCase() === q ||
        w.fullName.toLowerCase().includes(q)
    );
  }, [workers, mWorkerRef]);

  const matchedMissionEval = useMemo(
    () =>
      matchedMissionWorker
        ? missionRankedEvaluations.find((ev) => ev.workerId === matchedMissionWorker.id)
        : undefined,
    [missionRankedEvaluations, matchedMissionWorker]
  );

  const kpis = useMemo(() => {
    const activeWorkerIds = new Set(
      assignments
        .filter((a) => !['validated', 'closed'].includes(a.status))
        .map((a) => a.workerId)
    );
    const activeWorkersTotal = workers.filter(
      (w) => w.status === 'active' && (w.availability || 'available') === 'available'
    ).length;
    return {
      activeProjects: projects.filter((p) => !['completed', 'archived'].includes(p.status)).length,
      completedProjects: projects.filter((p) => p.status === 'completed').length,
      pendingProjects: projects.filter((p) => p.status === 'planning' || p.status === 'prep').length,
      delayedProjects: projects.filter((p) => p.status === 'delayed').length,
      missionsInProgress: assignments.filter((a) => a.status === 'in_progress' || a.status === 'assigned').length,
      missionsToValidate: assignments.filter((a) => a.status === 'verified' || a.status === 'submitted_for_verification').length,
      workersAssigned: activeWorkerIds.size,
      workersAvailable: activeWorkersTotal,
      reportsPending: reports.filter((r) => r.status === 'pending' || r.status === 'verified').length,
      issuesReported:
        reports.filter((r) => Boolean(r.issuesReported && r.issuesReported.trim())).length +
        tasks.filter((t) => t.status === 'blocked').length,
    };
  }, [projects, assignments, workers, reports, tasks]);

  const convertibleOrders = orders.filter(
    (o) => !o.convertedProjectId && o.status !== 'cancelled' && o.status !== 'project_created'
  );
  const deletionPendingOrders = orders.filter(
    (o) =>
      Boolean(o.deletionRequested) &&
      !o.deletionAuthorizedByPm &&
      !o.convertedProjectId &&
      o.status !== 'project_created'
  );

  const handleConvertOrder = async (ord: MusalaOrder) => {
    if (!user || convertingOrderId) return;
    setConvertingOrderId(ord.id);
    try {
      const orderConstatIds = constats.filter((c) => c.orderId === ord.id).map((c) => c.id);
      const res = await convertOrderToProjectAtomic({
        orderId: ord.id,
        reason: conversionReason,
        allowDerogation: Boolean(derogationOrders[ord.id]),
        constatIds: orderConstatIds,
      });
      onNotify(
        `Commande ${ord.orderCode} convertie atomiquement en projet ${res.projectCode}${res.derogationUsed ? ' (avec dérogation motivée)' : ''}.`
      );
      setPreviewOrder(null);
      setTab('projects');
    } catch (err) {
      console.error(err);
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la conversion de la commande.');
    } finally {
      setConvertingOrderId(null);
    }
  };

  const handleCreateProject = async () => {
    if (!user || !newProjName.trim()) return;
    setCreatingProject(true);
    try {
      const pCode = generateProjectCode(projects.length);
      await saveProject({
        id: `proj_${Date.now()}`,
        projectCode: pCode,
        name: newProjName.trim(),
        description: 'Chantier suivi par Musala',
        clientId: 'internal',
        clientName: newProjClient.trim() || 'Client ICDD',
        location: newProjLoc.trim() || 'Kinshasa',
        serviceType: 'Aménagement intérieur',
        status: 'in_progress',
        priority: 'normal',
        startDate: new Date().toISOString().split('T')[0],
        targetEndDate: newProjDue,
        managerId: user.uid,
        managerName: userProfile?.displayName || user.displayName || 'Project Manager',
        teamIds: [],
        assignedUids: [user.uid],
        stages: [
          { id: 'st_1', order: 1, name: 'Préparation & Étude', description: 'Plans et matériaux', status: 'completed_internal', publishedToClient: false, dueDate: new Date().toISOString().split('T')[0] },
          { id: 'st_2', order: 2, name: 'Exécution', description: 'Travaux principaux', status: 'in_progress', publishedToClient: false, dueDate: newProjDue },
          { id: 'st_3', order: 3, name: 'Finitions & Contrôle', description: 'Réception technique', status: 'pending', publishedToClient: false, dueDate: newProjDue },
        ],
        activeStageId: 'st_2',
        progressPercentage: 30,
      });
      setNewProjName('');
      setNewProjClient('');
      setIsCreateProjectOpen(false);
      setProjectStep(0);
      onNotify(`Projet ${pCode} créé.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la création du projet.');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleMarkStageInternalComplete = async (proj: MusalaProject, stageId: string) => {
    const stages = proj.stages.map((s) =>
      s.id === stageId
        ? { ...s, status: s.status === 'completed_internal' ? ('in_progress' as const) : ('completed_internal' as const) }
        : s
    );
    const done = stages.filter((s) => s.status === 'completed_internal' || s.status === 'completed').length;
    const progressPercentage = stages.length ? Math.round((done / stages.length) * 100) : proj.progressPercentage;
    await saveProject({ ...proj, stages, progressPercentage });
    onNotify('Étape mise à jour en interne (non publiée automatiquement au client).');
  };

  const handleCreateWorker = async () => {
    if (!wName.trim() && !wLinkedUid) return;
    setCreatingWorker(true);
    try {
      const team = teams.find((t) => t.id === wTeamId);
      const resolvedTrade = resolveWorkerTradeSelection({
        primaryTradeId: wTradeId || undefined,
        functionTitle: wTitle.trim(),
        trades: activeTrades,
      });
      const secondarySpecialties = wSecondarySpecs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const skills = wSkills.split(',').map((s) => s.trim()).filter(Boolean);

      if (wLinkedUid) {
        const candidate = unlinkedWorkerUsers.find((c) => c.uid === wLinkedUid);
        const fullUser = canReadFullUsers
          ? privilegedUsers.find((u) => u.uid === wLinkedUid)
          : undefined;
        const provisioned = await provisionWorkerFromUser({
          uid: wLinkedUid,
          displayName: wName.trim() || fullUser?.displayName || candidate?.displayName,
          firstName: fullUser?.firstName,
          lastName: fullUser?.lastName,
          email: wEmail.trim() || fullUser?.email || candidate?.email || '',
          phone: wPhone.trim() || fullUser?.phone || candidate?.phone || '',
          photoUrl: fullUser?.photoUrl || candidate?.photoUrl || '',
          primaryTradeId: resolvedTrade.primaryTradeId,
          primaryTradeCode: resolvedTrade.primaryTradeCode,
          primaryTradeName: resolvedTrade.primaryTradeName,
          functionTitle: resolvedTrade.functionTitle || wTitle.trim(),
          specialty: wSpec.trim(),
          secondarySpecialties,
          skills,
          availability: wAvailability,
          teamId: team?.id,
          knownTeams: teams,
        });
        setWLinkedUid('');
        setWName('');
        setWTradeId('');
        setWSecondarySpecs('');
        setWPhone('');
        setWEmail('');
        setWTeamId('');
        setIsCreateWorkerOpen(false);
        setWorkerStep(0);
        onNotify(`Travailleur ${provisioned.professionalId} (${provisioned.fullName}) activé et lié.`);
        return;
      }

      const proId = generateWorkerCode(workers.length);
      const worker: MusalaWorker = {
        id: `w_${Date.now()}`,
        professionalId: proId,
        fullName: wName.trim(),
        photoUrl: '',
        functionTitle: resolvedTrade.functionTitle || wTitle.trim(),
        ...(resolvedTrade.primaryTradeId ? { primaryTradeId: resolvedTrade.primaryTradeId } : {}),
        ...(resolvedTrade.primaryTradeCode ? { primaryTradeCode: resolvedTrade.primaryTradeCode } : {}),
        ...(resolvedTrade.primaryTradeName ? { primaryTradeName: resolvedTrade.primaryTradeName } : {}),
        specialty: wSpec.trim(),
        secondarySpecialties,
        skills,
        verifiedSkills: [],
        skillLevel: 'intermediaire',
        availability: wAvailability,
        phone: wPhone.trim() || '+243',
        email: wEmail.trim() || '',
        status: wAvailability === 'on_leave' ? 'on_leave' : 'active',
        hireDate: new Date().toISOString().split('T')[0],
        ...(team ? { teamId: team.id } : {}),
        teamHistory: [],
      };
      await saveWorkerWithTeamSync(worker, null, teams);
      setWName('');
      setWTradeId('');
      setWSecondarySpecs('');
      setWPhone('');
      setWEmail('');
      setWTeamId('');
      setIsCreateWorkerOpen(false);
      setWorkerStep(0);
      onNotify(`Travailleur ${proId} enregistré et synchronisé.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la création du travailleur.');
    } finally {
      setCreatingWorker(false);
    }
  };

  const handleCreateTeam = async () => {
    if (!tName.trim()) return;
    const candidate = leadCandidates.find((c) => c.uid === (tLeadUid || user?.uid || ''));
    const check = validateTeamLeadCandidate(candidate);
    if (!check.ok) {
      onNotify('error' in check ? check.error : 'Sélectionnez un chef d’équipe authentifié valide.');
      return;
    }
    setCreatingTeam(true);
    try {
      const code = generateTeamCode(teams.length);
      const team: MusalaTeam = {
        id: `team_${Date.now()}`,
        teamCode: code,
        name: tName.trim(),
        type: tType,
        status: 'active',
        leadId: check.leadUid,
        leadUid: check.leadUid,
        leadName: check.leadName,
        memberIds: [],
        department: tDept.trim(),
        description: tType === 'permanent' ? 'Équipe habituelle permanente ICDD' : 'Équipe temporaire de chantier',
        ...(tType === 'temporary' && tProjectId ? { projectId: tProjectId } : {}),
      };
      const createdId = await saveTeamWithMemberSync(team, [], workers, teams);
      setTName('');
      setTLeadUid('');
      setTProjectId('');
      setIsCreateTeamOpen(false);
      setTeamStep(0);
      setEditingTeam({ ...team, id: createdId });
      onNotify(`Équipe ${code} créée — ajoutez maintenant les travailleurs membres.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la création de l’équipe.');
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleAssignMission = async () => {
    if (!user || !mTitle.trim() || !mProjectId || !mWorkerRef.trim()) return;
    const worker = matchedMissionWorker;
    if (!worker) {
      onNotify(`Aucun travailleur trouvé pour "${mWorkerRef}". Vérifiez son identifiant (ex: ICDD-W-0001).`);
      return;
    }
    if (worker.status !== 'active') {
      onNotify(`Impossible d'affecter ${worker.fullName} : statut actuel "${worker.status}".`);
      return;
    }
    const proj = projects.find((p) => p.id === mProjectId);
    const tempTeam = activeTemporaryTeams.find((t) => t.id === mTempTeamId);
    const missionCode = generateMissionCode();
    const assignment: MusalaAssignment = {
      id: `asg_${Date.now()}`,
      missionCode,
      title: mTitle.trim(),
      description: mInstructions.trim() || mTitle.trim(),
      instructions: mInstructions.trim(),
      projectId: mProjectId,
      projectCode: proj?.projectCode,
      projectName: proj?.name,
      ...(mStageId ? { stageId: mStageId } : {}),
      orderId: proj?.sourceOrderId,
      orderCode: proj?.sourceOrderCode,
      workerId: worker.id,
      workerProfessionalId: worker.professionalId || worker.id,
      workerName: worker.fullName,
      workerPhotoUrl: worker.photoUrl,
      userId: worker.userId || '',
      role: 'worker',
      temporaryTeamId: tempTeam?.id,
      temporaryTeamName: tempTeam?.name,
      teamLeadUid: tempTeam?.leadUid || user.uid,
      teamLeadName: tempTeam?.leadName || userProfile?.displayName || 'Chef d’équipe',
      startDate: new Date().toISOString().split('T')[0],
      dueDate: mDue,
      status: 'assigned',
      eligibleForClientReview: false,
      assignedBy: user.uid,
      assignedByName: userProfile?.displayName || user.displayName || 'Project Manager',
      ...(matchedMissionEval
        ? {
            matchingScore: matchedMissionEval.score,
            selectionJustification: matchedMissionEval.justifications.join(' • '),
          }
        : {}),
    };

    setCreatingMission(true);
    try {
      await saveAssignmentWithSync({
        assignment,
        worker,
        project: proj,
        tempTeam,
        allAssignments: assignments,
        allTeams: teams,
        evaluation: matchedMissionEval,
        conflictOverrideReason: mOverrideReason.trim() || undefined,
        isReassignment: false,
      });
      setMTitle('');
      setMInstructions('');
      setMStageId('');
      setMOverrideReason('');
      setIsCreateMissionOpen(false);
      setMissionStep(0);
      onNotify(`Mission ${missionCode} affectée à ${worker.professionalId} (${worker.fullName}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’affectation de la mission.');
    } finally {
      setCreatingMission(false);
    }
  };

  const pendingConstatsCount = constats.filter(
    (c) => c.status === 'proposed' || c.status === 'completed'
  ).length;
  const pendingTeamRequestsCount = teamRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Quick PM Priority Bar */}
      <SectionCard accent="indigo">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-200">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-300">
              Priorités d’exécution
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setTab('constats')}
              className="min-h-[36px] text-slate-200 hover:text-indigo-200 cursor-pointer tabular-nums"
            >
              <strong className="font-mono text-white">{pendingConstatsCount}</strong> constat(s) D1 à traiter
            </button>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setTab('teams')}
              className="min-h-[36px] text-slate-200 hover:text-indigo-200 cursor-pointer tabular-nums"
            >
              <strong className="font-mono text-white">{pendingTeamRequestsCount}</strong> demande(s) chef d’équipe
            </button>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setTab('reports')}
              className="min-h-[36px] text-slate-200 hover:text-indigo-200 cursor-pointer tabular-nums"
            >
              <strong className="font-mono text-white">{kpis.reportsPending}</strong> rapport(s) à valider
            </button>
          </div>
          <button
            type="button"
            onClick={() => setTab('projects')}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            Gérer les projets
          </button>
        </div>
      </SectionCard>

      {/* Sub-navigation */}
      <TabStrip
        ariaLabel="Navigation Project Manager"
        activeId={tab}
        accent="indigo"
        onSelect={(id) => setTab(id as typeof tab)}
        items={[
          { id: 'dashboard', label: 'Tableau de bord', icon: BarChart3 },
          { id: 'constats', label: 'Constats D1', icon: CalendarCheck2, badge: pendingConstatsCount || undefined },
          { id: 'projects', label: 'Projets', icon: Briefcase, badge: projects.length },
          { id: 'missions', label: 'Missions', icon: Compass, badge: assignments.length },
          {
            id: 'teams',
            label: 'Équipes & Demandes',
            icon: Layers,
            badge: pendingTeamRequestsCount || teams.length,
          },
          { id: 'workers', label: 'Travailleurs', icon: Users, badge: workers.length },
          { id: 'reports', label: 'Rapports', icon: FileCheck2, badge: kpis.reportsPending || undefined },
        ]}
      />

      {/* PM DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <StatCard accent="indigo" label="Projets actifs" value={kpis.activeProjects} onClick={() => setTab('projects')} />
            <StatCard accent="indigo" label="Projets terminés" value={kpis.completedProjects} tone="success" />
            <StatCard accent="indigo" label="En attente" value={kpis.pendingProjects} />
            <StatCard
              accent="indigo"
              label="Projets en retard"
              value={kpis.delayedProjects}
              tone={kpis.delayedProjects > 0 ? 'danger' : 'default'}
              icon={kpis.delayedProjects > 0 ? <AlertTriangle className="w-4 h-4 text-rose-400" /> : undefined}
            />
            <StatCard accent="indigo" label="Missions en cours" value={kpis.missionsInProgress} onClick={() => setTab('missions')} />
            <StatCard accent="indigo" label="Missions à valider" value={kpis.missionsToValidate} tone={kpis.missionsToValidate > 0 ? 'accent' : 'default'} onClick={() => setTab('missions')} />
            <StatCard accent="indigo" label="Travailleurs dispo." value={kpis.workersAvailable} onClick={() => setTab('workers')} />
            <StatCard accent="indigo" label="Travailleurs affectés" value={kpis.workersAssigned} />
            <StatCard accent="indigo" label="Rapports à valider" value={kpis.reportsPending} onClick={() => setTab('reports')} />
            <StatCard
              accent="indigo"
              label="Points signalés"
              value={kpis.issuesReported}
              tone={kpis.issuesReported > 0 ? 'danger' : 'default'}
              icon={kpis.issuesReported > 0 ? <AlertTriangle className="w-4 h-4 text-rose-400" /> : undefined}
            />
          </div>

          {pendingTeamRequestsCount > 0 && (
            <AlertBanner
              tone="warning"
              action={
                <button
                  type="button"
                  onClick={() => setTab('teams')}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
                >
                  Traiter dans Équipes
                </button>
              }
            >
              <strong>{pendingTeamRequestsCount} demande(s) de chef d’équipe</strong> en attente (renfort, ressources, ajout ou remplacement de travailleur).
            </AlertBanner>
          )}

          {deletionPendingOrders.length > 0 && (
            <SectionCard
              kicker="Autorisation PM requise · Suppression commande"
              title={`Demandes de suppression commerciale (${deletionPendingOrders.length})`}
              subtitle="Le Responsable Commercial ne peut supprimer une commande qu’après votre autorisation explicite."
              accent="indigo"
            >
              <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10 text-xs">
                {deletionPendingOrders.map((ord) => (
                  <div key={ord.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[#00D7FF] font-bold">{ord.orderCode}</span>
                          <StatusBadge tone="warning">Demande en attente</StatusBadge>
                        </div>
                        <div className="font-display font-bold text-white text-sm mt-1">
                          {ord.clientName} · {ord.serviceType}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Demandée par <strong className="text-slate-200">{ord.deletionRequestedByName || ord.ownerName || 'Commercial'}</strong>
                          {ord.siteLocation ? ` · ${ord.siteLocation}` : ''}
                        </div>
                      </div>
                    </div>
                    {ord.deletionReason && (
                      <p className="p-3 rounded-xl bg-slate-950/70 border border-white/10 text-slate-200">
                        <span className="font-mono text-[10px] uppercase text-slate-400 block mb-0.5">
                          Motif du commercial
                        </span>
                        {ord.deletionReason}
                      </p>
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Note PM (optionnel pour accord, recommandé si refus)..."
                        value={deletionNoteInput[ord.id] || ''}
                        onChange={(e) =>
                          setDeletionNoteInput((prev) => ({ ...prev, [ord.id]: e.target.value }))
                        }
                        className={ICDD_INPUT_CLASS}
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={processingDeletionId === ord.id}
                          onClick={async () => {
                            setProcessingDeletionId(ord.id);
                            try {
                              await authorizeOrderDeletion(ord, false, deletionNoteInput[ord.id]);
                              onNotify(`Suppression refusée pour ${ord.orderCode}.`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Erreur lors du refus.');
                            } finally {
                              setProcessingDeletionId(null);
                            }
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600/85 hover:bg-rose-600 disabled:opacity-45 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Refuser</span>
                        </button>
                        <button
                          type="button"
                          disabled={processingDeletionId === ord.id}
                          onClick={async () => {
                            setProcessingDeletionId(ord.id);
                            try {
                              await authorizeOrderDeletion(ord, true, deletionNoteInput[ord.id]);
                              onNotify(`Suppression autorisée pour ${ord.orderCode}.`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Erreur lors de l’autorisation.');
                            } finally {
                              setProcessingDeletionId(null);
                            }
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Autoriser suppression</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {/* Manual Order -> Project Conversion */}
          <SectionCard
            kicker="Décision D2 · Conversion atomique"
            title={`Conversion Commande → Projet (${convertibleOrders.length})`}
            subtitle={`Règle active : ${
              settings.orderToProjectRule === 'deposit_required_manual'
                ? 'Acompte requis + validation PM (ou dérogation motivée)'
                : 'Décision manuelle PM'
            }`}
            accent="indigo"
            action={
              <input
                type="text"
                aria-label="Motif de la décision de conversion"
                value={conversionReason}
                onChange={(e) => setConversionReason(e.target.value)}
                placeholder="Motif de la décision de conversion *"
                className={`${ICDD_INPUT_CLASS} sm:w-80`}
              />
            }
          >
            {convertibleOrders.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune commande en attente de conversion.</p>
            ) : (
              <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10 text-xs">
                {convertibleOrders.map((ord) => {
                  const readiness = evaluateOrderConversionReadiness(ord, settings, constats);
                  const needsDerogation = !readiness.eligibleWithoutDerogation;
                  const allowDerog = Boolean(derogationOrders[ord.id]);
                  return (
                    <div key={ord.id} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-[#00D7FF] font-bold mr-2">{ord.orderCode}</span>
                          <span className="font-bold text-white">{ord.clientName}</span>
                          <span className="text-slate-400 ml-2">
                            · {ord.serviceType} · {ord.siteLocation} · {ORDER_STATUS_LABELS[ord.status]}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={readiness.constatCompleted ? 'success' : 'neutral'}>
                            Constat {readiness.constatCompleted ? '✓' : '—'}
                          </StatusBadge>
                          <StatusBadge tone={readiness.quoteAccepted ? 'success' : 'neutral'}>
                            Devis {readiness.quoteAccepted ? '✓' : '—'}
                          </StatusBadge>
                          <StatusBadge tone={readiness.depositPaid ? 'success' : 'warning'}>
                            Acompte{' '}
                            {readiness.depositPaid
                              ? `✓ (${readiness.requiredDepositPercent}%)`
                              : readiness.referenceAmount > 0
                                ? `${readiness.recordedPaymentTotal}/${readiness.requiredDepositAmount} (${readiness.requiredDepositPercent}%)`
                                : 'En attente'}
                          </StatusBadge>
                          <button
                            type="button"
                            onClick={() => setPreviewOrder(ord)}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Détails
                          </button>
                          <button
                            type="button"
                            disabled={
                              convertingOrderId === ord.id || (needsDerogation && !allowDerog)
                            }
                            onClick={() => handleConvertOrder(ord)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold cursor-pointer"
                          >
                            {convertingOrderId === ord.id ? 'Conversion...' : 'Convertir en projet'}
                          </button>
                        </div>
                      </div>

                      {needsDerogation && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-amber-200">
                          <span className="flex items-center gap-1.5">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            {readiness.blockingReasons[0]}
                          </span>
                          {canDerogateD2 ? (
                            <label className="flex items-center gap-1.5 cursor-pointer text-amber-100 font-semibold">
                              <input
                                type="checkbox"
                                checked={allowDerog}
                                onChange={(e) =>
                                  setDerogationOrders((prev) => ({
                                    ...prev,
                                    [ord.id]: e.target.checked,
                                  }))
                                }
                              />
                              Autoriser une dérogation D2 tracée (motif ≥ 10 car. requis)
                            </label>
                          ) : (
                            <span className="text-rose-300 font-semibold">
                              Dérogation D2 réservée exclusivement au DG, Propriétaire ou Project Manager.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* DECISION D1: CONSTATS TERRAIN */}
      {tab === 'constats' && (
        <div className="space-y-4 text-xs">
          <SectionCard
            kicker="Décision D1 · Matching & Affectation"
            title="Visites de constat terrain"
            subtitle="Classement automatique par métier, compétences validées, disponibilité, charge active et détection des conflits horaires."
            accent="indigo"
          >
            {constats.length === 0 ? (
              <EmptyState
                icon={<CalendarCheck2 className="w-5 h-5" />}
                title="Aucun constat proposé"
                description="Les propositions de constat créées par le Responsable Clientèle apparaîtront ici."
              />
            ) : (
              <div className="space-y-4">
                {constats.map((cst) => {
                  const selectedWid = constatWorkerPick[cst.id] ?? cst.assignedWorkerId ?? '';
                  const ranked = rankWorkersForOperation({
                    workers,
                    criteria: {
                      operationType: 'constat',
                      targetDate: cst.proposedDate,
                      timeSlot: cst.timeSlot,
                      serviceType: cst.serviceType,
                      requiredTradeId: cst.requiredTradeId,
                      requiredTradeName: cst.requiredTradeName,
                      requiredSkills: cst.requiredSkills,
                      requireLinkedUid: true,
                      ignoreConstatId: cst.id,
                    },
                    allAssignments: assignments,
                    allConstats: constats,
                    allTeams: teams,
                  });
                  const selectedEval = ranked.find((r) => r.workerId === selectedWid);

                  return (
                    <div
                      key={cst.id}
                      className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[#00D7FF] font-bold">{cst.constatCode}</span>
                            <span className="font-mono text-[11px] text-slate-400">Cmd {cst.orderCode}</span>
                            <StatusBadge
                              tone={
                                cst.status === 'validated'
                                  ? 'success'
                                  : cst.status === 'completed'
                                    ? 'accent'
                                    : cst.status === 'proposed'
                                      ? 'warning'
                                      : 'info'
                              }
                            >
                              {cst.status}
                            </StatusBadge>
                            {typeof cst.matchingScore === 'number' && (
                              <StatusBadge tone="info">Score {cst.matchingScore} pts</StatusBadge>
                            )}
                          </div>
                          <div className="font-display font-bold text-white text-sm mt-1">
                            {cst.serviceType} · {cst.siteLocation}
                          </div>
                          <div className="text-slate-400 text-[11px]">
                            Créneau proposé : <strong className="text-slate-200">{cst.dayLabel} {cst.proposedDate}</strong> ({cst.timeSlot}) · Par {cst.proposedByName}
                          </div>
                        </div>
                        {cst.assignedWorkerName && (
                          <StatusBadge tone="info">
                            Technicien : {cst.assignedWorkerName} ({cst.assignedWorkerProfessionalId})
                          </StatusBadge>
                        )}
                      </div>

                      <p className="p-3 rounded-xl bg-slate-950/65 border border-white/10 text-slate-200">
                        {cst.technicalBrief}
                      </p>

                      {(cst.measurements || cst.observations) && (
                        <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-400/25 space-y-1 text-emerald-100">
                          <div className="font-bold text-emerald-300">Compte-rendu technicien :</div>
                          {cst.measurements && <div>Mesures : {cst.measurements}</div>}
                          {cst.observations && <div>Observations : {cst.observations}</div>}
                        </div>
                      )}

                      {cst.status !== 'validated' && cst.status !== 'cancelled' && (
                        <div className="space-y-2.5 pt-2 border-t border-white/10">
                          <div className="flex flex-col md:flex-row md:items-center gap-2">
                            <select
                              value={selectedWid}
                              onChange={(e) =>
                                setConstatWorkerPick((prev) => ({ ...prev, [cst.id]: e.target.value }))
                              }
                              className={`${ICDD_SELECT_CLASS} md:min-w-[260px]`}
                            >
                              <option value="">-- Choisir technicien (classés par matching) --</option>
                              {ranked.map((ev) => {
                                const hardBlocked = !ev.eligible && !ev.canOverrideWithJustification;
                                return (
                                  <option key={ev.workerId} value={ev.workerId} disabled={hardBlocked}>
                                    ★ {ev.score}pts · {ev.workerProfessionalId || ev.workerId} · {ev.workerName} ({ev.functionTitle} · {ev.activeMissionCount} m.)
                                    {!ev.eligible ? ` [BLOQUÉ: ${ev.blockingReasons[0]?.message}]` : ''}
                                  </option>
                                );
                              })}
                            </select>
                            <input
                              placeholder="Motif / note d’affectation..."
                              value={constatReasonInput[cst.id] || ''}
                              onChange={(e) =>
                                setConstatReasonInput((prev) => ({ ...prev, [cst.id]: e.target.value }))
                              }
                              className={ICDD_INPUT_CLASS}
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const w = workers.find((x) => x.id === selectedWid);
                                if (!w) {
                                  onNotify('Sélectionnez un technicien actif lié à un compte Firebase.');
                                  return;
                                }
                                try {
                                  await assignConstatTechnician({
                                    constat: cst,
                                    worker: w,
                                    reason: constatReasonInput[cst.id],
                                    evaluation: selectedEval,
                                    conflictOverrideReason: constatOverrideInput[cst.id],
                                  });
                                  onNotify(`Technicien ${w.fullName} affecté au constat ${cst.constatCode}.`);
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Erreur d’affectation.');
                                }
                              }}
                              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
                            >
                              {cst.assignedWorkerId ? 'Réaffecter' : 'Valider & affecter'}
                            </button>
                          </div>

                          {selectedEval && (
                            <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 space-y-1 text-[11px]">
                              <div className="flex flex-wrap items-center gap-2">
                                <StatusBadge tone={selectedEval.eligible ? 'success' : 'warning'}>
                                  <Sparkles className="w-3 h-3" /> Score {selectedEval.score} pts
                                </StatusBadge>
                                <span className="text-slate-300">
                                  {selectedEval.justifications.join(' · ') || 'Candidat actif'}
                                </span>
                              </div>
                              {selectedEval.warnings.map((w, i) => (
                                <div key={i} className="text-amber-300 flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" /> {w}
                                </div>
                              ))}
                              {!selectedEval.eligible && (
                                <div className="space-y-1.5 text-rose-200 pt-1">
                                  <div className="font-semibold flex items-center gap-1">
                                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                                    {selectedEval.blockingReasons.map((b) => b.message).join(' | ')}
                                  </div>
                                  {selectedEval.canOverrideWithJustification && (
                                    <input
                                      placeholder="Motif explicite obligatoire (≥ 10 car.) pour dérogation conflit horaire..."
                                      value={constatOverrideInput[cst.id] || ''}
                                      onChange={(e) =>
                                        setConstatOverrideInput((prev) => ({ ...prev, [cst.id]: e.target.value }))
                                      }
                                      className={ICDD_INPUT_CLASS}
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {cst.status === 'completed' && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-white/10">
                          <input
                            placeholder="Note de validation technique constat..."
                            value={constatValNote[cst.id] || ''}
                            onChange={(e) =>
                              setConstatValNote((prev) => ({ ...prev, [cst.id]: e.target.value }))
                            }
                            className={ICDD_INPUT_CLASS}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              validateConstat({
                                constat: cst,
                                note: constatValNote[cst.id],
                              })
                                .then(() => onNotify(`Constat ${cst.constatCode} validé.`))
                                .catch((err) => onNotify(err instanceof Error ? err.message : 'Erreur validation.'))
                            }
                            className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <ClipboardCheck className="w-4 h-4" /> Valider constat
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* PROJECTS & STAGES */}
      {tab === 'projects' && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">Chantiers & Projets ({projects.length})</h2>
              <p className="text-slate-400 mt-0.5">
                Pilotez l’avancement interne et publiez de manière sélective vers le portail client.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setProjectStep(0);
                setIsCreateProjectOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Nouveau Projet
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => (
              <SectionCard key={p.id} accent="indigo">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] text-[#00D7FF] font-bold">
                        {p.projectCode || p.id} {p.sourceOrderCode ? `· Cmd ${p.sourceOrderCode}` : ''}
                      </div>
                      <h3 className="font-display text-base font-extrabold text-white truncate">{p.name}</h3>
                      <p className="text-slate-400">{p.clientName} · {p.location}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                      <StatusBadge tone="info" mono>{p.progressPercentage}%</StatusBadge>
                      <button
                        type="button"
                        onClick={() => setPortalProject(p)}
                        className="min-h-[36px] px-2.5 py-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/25 text-emerald-200 font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Gérer devis, conditions d’avance & portail client"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>Devis & Client</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailProject(p)}
                        className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center cursor-pointer"
                        title="Voir détail projet"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingProject(p)}
                        className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 flex items-center justify-center cursor-pointer"
                        title="Modifier le projet"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          saveProject({
                            ...p,
                            status: p.status === 'archived' ? 'in_progress' : 'archived',
                          }).then(() =>
                            onNotify(p.status === 'archived' ? 'Projet restauré.' : 'Projet archivé (historique préservé).')
                          )
                        }
                        className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-amber-500/20 text-slate-300 hover:text-amber-200 flex items-center justify-center cursor-pointer"
                        title={p.status === 'archived' ? 'Restaurer' : 'Archiver'}
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      {isBusinessOperator && (
                        <button
                          type="button"
                          onClick={() => {
                            const linkedMissions = assignments.filter((a) => a.projectId === p.id).length;
                            const linkedTasks = tasks.filter((t) => t.projectId === p.id).length;
                            const linkedReports = reports.filter((r) => r.projectId === p.id).length;
                            if (linkedMissions > 0 || linkedTasks > 0 || linkedReports > 0) {
                              onNotify(
                                `Suppression bloquée : ${linkedMissions} mission(s), ${linkedTasks} tâche(s) et ${linkedReports} rapport(s) liés. Utilisez « Archiver ».`
                              );
                              return;
                            }
                            setConfirmDelete({
                              title: 'Supprimer définitivement le projet',
                              itemName: `${p.projectCode || p.id} — ${p.name}`,
                              message: 'Aucune donnée liée détectée. Cette suppression efface définitivement le projet dans Firestore.',
                              action: async () => {
                                await deleteProject(p.id);
                                onNotify('Projet supprimé.');
                              },
                            });
                          }}
                          className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                          title="Supprimer (bloqué si dépendances)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    <div className="font-mono text-[10px] uppercase font-bold text-slate-400">
                      Étapes (cliquer pour basculer completed_internal)
                    </div>
                    <div className="divide-y divide-white/10 rounded-xl bg-white/[0.02] border border-white/10">
                      {p.stages.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleMarkStageInternalComplete(p, st.id)}
                          className="w-full px-3 py-2 hover:bg-white/[0.04] flex items-center justify-between text-left cursor-pointer min-h-[40px]"
                        >
                          <span className="font-semibold text-white">{st.order}. {st.name}</span>
                          <div className="flex items-center gap-1.5 text-[10px] font-bold">
                            <span className={st.status === 'completed_internal' || st.status === 'completed' ? 'text-emerald-300' : 'text-amber-300'}>
                              {st.status}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className={st.publishedToClient ? 'text-[#00D7FF]' : 'text-slate-400'}>
                              {st.publishedToClient ? 'client' : 'interne'}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </SectionCard>
            ))}
          </div>
        </div>
      )}

      {/* MISSIONS & ASSIGNMENTS */}
      {tab === 'missions' && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">Missions & Affectations ({assignments.length})</h2>
              <p className="text-slate-400 mt-0.5">
                Matching intelligent par métier, disponibilité et charge active.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMissionStep(0);
                setIsCreateMissionOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Nouvelle Mission
            </button>
          </div>

          <SectionCard accent="indigo">
            {assignments.length === 0 ? (
              <EmptyState
                icon={<Compass className="w-5 h-5" />}
                title="Aucune mission affectée"
                description="Créez une mission pour affecter un travailleur sur un chantier."
              />
            ) : (
              <div className="divide-y divide-white/10 -mx-2">
                {assignments.map((a) => {
                  const linkedWorker = workers.find((w) => w.id === a.workerId);
                  return (
                    <div key={a.id} className="px-2 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[#00D7FF] font-bold">{a.missionCode}</span>
                          <span className="font-display font-bold text-white">{a.title}</span>
                          <StatusBadge tone={a.status === 'validated' || a.status === 'closed' ? 'success' : 'info'}>
                            {MISSION_STATUS_LABELS[a.status]}
                          </StatusBadge>
                          {typeof a.matchingScore === 'number' && (
                            <span className="font-mono text-[10px] text-slate-400">· {a.matchingScore} pts</span>
                          )}
                        </div>
                        <div className="text-slate-400 text-[11px] mt-1">
                          {a.projectName} · <strong className="text-white">{a.workerName}</strong> ({a.workerProfessionalId})
                          {a.temporaryTeamName ? ` · Équipe ${a.temporaryTeamName}` : ''} · Échéance : {a.dueDate}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingMission(a)}
                          className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-white/[0.05] hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 flex items-center justify-center cursor-pointer"
                          title="Modifier / Réaffecter la mission"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {a.status !== 'validated' && a.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateAssignmentStatus(a.id, 'validated', linkedWorker).then(() =>
                                onNotify(`Mission ${a.missionCode} validée (éligible à l’évaluation client AFTER_MISSION).`)
                              )
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer whitespace-nowrap"
                          >
                            Valider mission
                          </button>
                        )}
                        {a.status === 'validated' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateAssignmentStatus(a.id, 'closed', linkedWorker).then(() =>
                                onNotify(`Mission ${a.missionCode} clôturée.`)
                              )
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-slate-200 font-bold cursor-pointer whitespace-nowrap"
                          >
                            Clôturer
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* TEAMS & TEAM LEAD REQUESTS */}
      {tab === 'teams' && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">Équipes & Demandes ({teams.length})</h2>
              <p className="text-slate-400 mt-0.5">
                Modèle BOTH : équipes permanentes par métier et équipes temporaires par chantier.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTeamStep(0);
                setIsCreateTeamOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Nouvelle Équipe
            </button>
          </div>

          {teamRequests.length > 0 && (
            <SectionCard
              kicker="Escalade terrain"
              title={`Demandes des chefs d’équipe (${teamRequests.length})`}
              accent="amber"
              action={pendingTeamRequestsCount > 0 ? <StatusBadge tone="warning">{pendingTeamRequestsCount} en attente</StatusBadge> : undefined}
            >
              <div className="divide-y divide-white/10 max-h-80 overflow-y-auto custom-scrollbar -mx-2">
                {teamRequests.map((req) => (
                  <div key={req.id} className="px-2 py-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[#00D7FF] font-bold mr-2">
                          {req.projectCode || req.projectId}
                        </span>
                        <span className="font-bold text-white">{req.projectName}</span>
                        <span className="text-slate-400 ml-2">
                          · Par {req.requestedByName}
                          {req.teamName ? ` (${req.teamName})` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge tone="info">
                          {req.type === 'help_resource'
                            ? 'Aide / ressources'
                            : req.type === 'add_worker'
                              ? 'Ajout travailleur'
                              : 'Remplacement'}
                        </StatusBadge>
                        <StatusBadge
                          tone={
                            req.status === 'approved'
                              ? 'success'
                              : req.status === 'rejected'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {req.status === 'approved'
                            ? 'Approuvée'
                            : req.status === 'rejected'
                              ? 'Refusée'
                              : 'En attente'}
                        </StatusBadge>
                      </div>
                    </div>
                    <p className="text-slate-200">{req.reason}</p>
                    {(req.targetWorkerName || req.suggestedWorkerName) && (
                      <div className="text-[11px] text-[#00D7FF]">
                        {req.targetWorkerName ? `Remplacé : ${req.targetWorkerName} · ` : ''}
                        {req.suggestedWorkerName
                          ? `Candidat proposé : ${req.suggestedWorkerName}${req.suggestedWorkerCode ? ` (${req.suggestedWorkerCode})` : ''}`
                          : ''}
                      </div>
                    )}
                    {req.status === 'pending' ? (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1.5">
                        <input
                          value={teamReqNotes[req.id] || ''}
                          onChange={(e) =>
                            setTeamReqNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Réponse / décision du PM..."
                          className={ICDD_INPUT_CLASS}
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              reviewTeamRequest(req, 'approved', teamReqNotes[req.id] || '')
                                .then(() => onNotify('Demande chef d’équipe approuvée.'))
                                .catch((err) =>
                                  onNotify(err instanceof Error ? err.message : 'Erreur approbation.')
                                )
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                          >
                            Approuver
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              reviewTeamRequest(req, 'rejected', teamReqNotes[req.id] || '')
                                .then(() => onNotify('Demande refusée.'))
                                .catch((err) =>
                                  onNotify(err instanceof Error ? err.message : 'Erreur refus.')
                                )
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                          >
                            Refuser
                          </button>
                        </div>
                      </div>
                    ) : (
                      req.pmNote && (
                        <div className="text-[11px] text-slate-300">
                          Réponse PM ({req.reviewedByName || 'PM'}) : {req.pmNote}
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {unlinkedWorkerUsers.length > 0 && (
            <AlertBanner
              tone="success"
              action={
                <button
                  type="button"
                  onClick={() => setTab('workers')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-100 font-bold cursor-pointer whitespace-nowrap"
                >
                  Voir les comptes Travailleurs
                </button>
              }
            >
              <strong>{unlinkedWorkerUsers.length} utilisateur(s)</strong> au rôle Travailleur prêt(s) à être ajoutés dans une équipe via « Membres ».
            </AlertBanner>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((t) => {
              const memberNames = (t.memberIds || [])
                .map((mid) => workers.find((w) => w.id === mid)?.fullName || mid)
                .filter(Boolean);
              return (
                <SectionCard key={t.id} accent="indigo" className={t.status === 'archived' ? 'opacity-65' : ''}>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#00D7FF] font-bold">{t.teamCode || t.id}</span>
                      <div className="flex items-center gap-1">
                        <StatusBadge tone={t.type === 'temporary' ? 'warning' : 'success'}>
                          {t.type === 'temporary' ? 'Temporaire' : 'Habituelle'}
                        </StatusBadge>
                        <button
                          type="button"
                          onClick={() => setEditingTeam(t)}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl bg-sky-500/15 hover:bg-sky-500/30 text-sky-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Modifier / Gérer les membres"
                        >
                          <Edit3 className="w-3 h-3" /> Membres
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveTeamWithMemberSync(
                              { ...t, status: t.status === 'archived' ? 'active' : 'archived' },
                              t.memberIds || [],
                              workers,
                              teams
                            ).then(() =>
                              onNotify(t.status === 'archived' ? 'Équipe réactivée.' : 'Équipe archivée.')
                            )
                          }
                          className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-amber-500/20 text-slate-300 flex items-center justify-center cursor-pointer"
                          title={t.status === 'archived' ? 'Réactiver' : 'Archiver'}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        {isBusinessOperator && (
                          <button
                            type="button"
                            onClick={() => {
                              const linkedCount =
                                (t.memberIds?.length || 0) +
                                assignments.filter((a) => a.temporaryTeamId === t.id).length;
                              if (linkedCount > 0) {
                                onNotify('Suppression bloquée : équipe avec membres ou missions liées. Utilisez « Archiver ».');
                                return;
                              }
                              setConfirmDelete({
                                title: 'Supprimer définitivement l’équipe',
                                itemName: `${t.teamCode || t.id} — ${t.name}`,
                                message: 'Cette équipe est vide. Confirmer la suppression définitive ?',
                                action: async () => {
                                  await deleteTeam(t.id);
                                  onNotify('Équipe supprimée.');
                                },
                              });
                            }}
                            className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                            title="Supprimer (si vide)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <h3 className="font-display text-sm font-extrabold text-white">{t.name}</h3>
                    <div className="text-slate-400">
                      {t.department} · Chef : <span className="text-white">{t.leadName}</span>
                    </div>
                    <div className="text-slate-400 text-[11px] space-y-1 pt-1 border-t border-white/10">
                      <div>
                        Membres : <strong className="font-mono text-[#00D7FF] tabular-nums">{t.memberIds?.length || 0}</strong>
                        {t.status === 'archived' && <span className="ml-2 text-amber-300 font-bold">· Archivée</span>}
                      </div>
                      {memberNames.length > 0 && (
                        <div className="text-slate-300 truncate" title={memberNames.join(', ')}>
                          {memberNames.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                </SectionCard>
              );
            })}
          </div>
        </div>
      )}

      {/* WORKERS */}
      {tab === 'workers' && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">Répertoire Travailleurs ({workers.length})</h2>
              <p className="text-slate-400 mt-0.5">
                Fiches métiers, disponibilités, compétences validées et équipes permanentes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setWorkerStep(0);
                setIsCreateWorkerOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Nouveau Travailleur
            </button>
          </div>

          {unlinkedWorkerUsers.length > 0 && (
            <SectionCard
              kicker="Activation rapide"
              title={`Utilisateurs au rôle « Travailleur » en attente (${unlinkedWorkerUsers.length})`}
              accent="emerald"
              action={<StatusBadge tone="success">Comptes enregistrés</StatusBadge>}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {unlinkedWorkerUsers.map((u) => (
                  <div
                    key={u.uid}
                    className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{u.displayName}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {u.email || 'Rôle : Travailleur (actif)'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setWLinkedUid(u.uid);
                          setWName(u.displayName);
                          if (u.email) setWEmail(u.email);
                          if (u.phone) setWPhone(u.phone);
                          setWorkerStep(0);
                          setIsCreateWorkerOpen(true);
                        }}
                        className="min-h-[36px] px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-slate-100 font-semibold cursor-pointer"
                      >
                        Pré-remplir
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const fullUser = canReadFullUsers
                            ? privilegedUsers.find((pu) => pu.uid === u.uid)
                            : undefined;
                          provisionWorkerFromUser({
                            uid: u.uid,
                            displayName: u.displayName,
                            firstName: fullUser?.firstName,
                            lastName: fullUser?.lastName,
                            email: fullUser?.email || u.email || '',
                            phone: fullUser?.phone || u.phone || '',
                            photoUrl: fullUser?.photoUrl || u.photoUrl || '',
                          })
                            .then((pw) =>
                              onNotify(`Travailleur ${pw.professionalId} (${pw.fullName}) activé et prêt à être affecté.`)
                            )
                            .catch((err) =>
                              onNotify(err instanceof Error ? err.message : 'Erreur lors de l’activation.')
                            );
                        }}
                        className="min-h-[36px] px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                      >
                        Activer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workers.map((w) => {
              const availKey = w.availability || 'available';
              return (
                <SectionCard key={w.id} accent="indigo">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#00D7FF] font-bold">{w.professionalId || w.id}</span>
                      <div className="flex items-center gap-1">
                        <StatusBadge
                          tone={availKey === 'available' ? 'success' : availKey === 'busy' ? 'warning' : 'danger'}
                        >
                          {WORKER_AVAILABILITY_LABELS[availKey]}
                        </StatusBadge>
                        <button
                          type="button"
                          onClick={() => setDetailWorker(w)}
                          className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center cursor-pointer"
                          title="Profil, missions & avis"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingWorker(w)}
                          className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 flex items-center justify-center cursor-pointer"
                          title="Modifier"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveWorkerWithTeamSync(
                              {
                                ...w,
                                status: w.status === 'inactive' ? 'active' : 'inactive',
                                teamId: w.status === 'inactive' ? w.teamId : '',
                              },
                              w.teamId,
                              teams
                            )
                              .then(() =>
                                onNotify(
                                  w.status === 'inactive'
                                    ? 'Travailleur réactivé.'
                                    : 'Travailleur désactivé / archivé (historique préservé).'
                                )
                              )
                              .catch((err) => onNotify(err instanceof Error ? err.message : 'Erreur statut.'))
                          }
                          className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-amber-500/20 text-slate-300 flex items-center justify-center cursor-pointer"
                          title={w.status === 'inactive' ? 'Réactiver' : 'Désactiver / Archiver'}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        {isBusinessOperator && (
                          <button
                            type="button"
                            onClick={() => {
                              const linkedMissions = assignments.filter((a) => a.workerId === w.id).length;
                              const linkedReviews = reviews.filter((r) => r.workerId === w.id).length;
                              if (linkedMissions > 0 || linkedReviews > 0) {
                                onNotify(
                                  `Suppression bloquée : ${linkedMissions} mission(s) et ${linkedReviews} évaluation(s) liées. Utilisez « Désactiver / Archiver ».`
                                );
                                return;
                              }
                              setConfirmDelete({
                                title: 'Supprimer définitivement le travailleur',
                                itemName: `${w.professionalId || w.id} — ${w.fullName}`,
                                message: 'Aucune mission ni évaluation liée. Cette suppression efface définitivement la fiche dans Firestore.',
                                action: async () => {
                                  await deleteWorker(w.id);
                                  onNotify('Travailleur supprimé.');
                                },
                              });
                            }}
                            className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                            title="Supprimer (bloqué si dépendances)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-extrabold text-white text-sm">{w.fullName}</span>
                      {isTestWorkerRecord(w) && (
                        <StatusBadge tone="warning">Compte test</StatusBadge>
                      )}
                    </div>
                    <div className="text-slate-300">
                      {w.primaryTradeCode ? `[${w.primaryTradeCode}] ` : ''}
                      {w.primaryTradeName || w.functionTitle} · {w.specialty}
                    </div>
                    <div className="text-slate-400">
                      Équipe habituelle : <span className="text-white">{w.primaryTeamName || 'Non rattaché'}</span>
                    </div>
                    <div className="text-slate-400 flex flex-wrap justify-between gap-2 pt-1 border-t border-white/10">
                      <span>Tél : <span className="font-mono text-white">{w.phone}</span></span>
                      <span className="font-mono text-emerald-300 font-semibold tabular-nums">
                        {(w.verifiedSkills || []).length} comp. validée(s)
                      </span>
                    </div>
                  </div>
                </SectionCard>
              );
            })}
          </div>
        </div>
      )}

      {/* PM FINAL TECHNICAL REPORT VALIDATION */}
      {tab === 'reports' && (
        <SectionCard
          kicker="Étape 2 du workflow"
          title="Validation technique des rapports"
          subtitle="Validation finale par le Project Manager (distincte de la vérification Team Lead)."
          accent="indigo"
        >
          {reports.length === 0 ? (
            <EmptyState
              icon={<FileCheck2 className="w-5 h-5" />}
              title="Aucun rapport d’activité"
              description="Les rapports terrain soumis par les travailleurs apparaîtront ici."
            />
          ) : (
            <div className="divide-y divide-white/10 -mx-2 text-xs">
              {reports.map((rep) => {
                const isOwn = rep.workerUid === user?.uid && !isPrimaryOwner && !isDG;
                return (
                  <div key={rep.id} className="px-2 py-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-display font-bold text-white">{rep.workerName}</span>
                        <span className="text-slate-400 ml-2 font-mono tabular-nums">
                          · {rep.projectName || rep.projectId} · {rep.progressPercentage}%
                        </span>
                      </div>
                      <StatusBadge tone={rep.status === 'approved' ? 'success' : rep.status === 'rejected' ? 'danger' : 'info'}>
                        {REPORT_STATUS_LABELS[rep.status]}
                      </StatusBadge>
                    </div>
                    <p className="text-slate-200 leading-relaxed">{rep.text}</p>
                    {rep.issuesReported && (
                      <AlertBanner tone="danger">Difficultés : {rep.issuesReported}</AlertBanner>
                    )}
                    {rep.verifierName && (
                      <div className="text-[11px] text-emerald-300">
                        Vérifié par Team Lead : <strong>{rep.verifierName}</strong> {rep.verificationNotes ? `— "${rep.verificationNotes}"` : ''}
                      </div>
                    )}
                    {rep.status !== 'approved' && !isOwn && (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2">
                        <input
                          placeholder="Note de validation technique..."
                          value={validationNote[rep.id] || ''}
                          onChange={(e) => setValidationNote({ ...validationNote, [rep.id]: e.target.value })}
                          className={ICDD_INPUT_CLASS}
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => validateReport(rep, 'approved', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport validé techniquement.'))}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Valider (PM)
                          </button>
                          <button
                            type="button"
                            onClick={() => validateReport(rep, 'returned_for_correction', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport retourné pour correction.'))}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Corriger
                          </button>
                          <button
                            type="button"
                            onClick={() => validateReport(rep, 'rejected', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport refusé.'))}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Refuser
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      )}

      {/* CREATE PROJECT 3-STEP MODAL */}
      {isCreateProjectOpen && (
        <ModalShell
          kicker="Nouveau chantier · PM"
          title="Créer un projet Musala"
          subtitle="Définissez le chantier, le client et l’échéance cible."
          onClose={() => setIsCreateProjectOpen(false)}
          maxWidth="lg"
        >
          <StepFormWizard
            steps={[
              { id: 'name', label: 'Chantier' },
              { id: 'client', label: 'Client & Lieu' },
              { id: 'due', label: 'Échéance' },
            ]}
            currentStep={projectStep}
            onStepChange={setProjectStep}
            canProceed={projectStep === 0 ? Boolean(newProjName.trim()) : true}
            validationMessage={projectStep === 0 && !newProjName.trim() ? 'Le nom du chantier est obligatoire.' : null}
            submitting={creatingProject}
            submitLabel="Créer le projet"
            onSubmit={handleCreateProject}
            onCancel={() => setIsCreateProjectOpen(false)}
          >
            {projectStep === 0 && (
              <div className="space-y-3 text-xs">
                <label className={ICDD_LABEL_CLASS}>Nom du chantier *</label>
                <input
                  required
                  placeholder="Ex. Rénovation Villa Gombe"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  className={ICDD_INPUT_CLASS}
                />
              </div>
            )}
            {projectStep === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Client</label>
                  <input
                    placeholder="Nom du client"
                    value={newProjClient}
                    onChange={(e) => setNewProjClient(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Localisation</label>
                  <input
                    placeholder="Kinshasa"
                    value={newProjLoc}
                    onChange={(e) => setNewProjLoc(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}
            {projectStep === 2 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Date cible de fin</label>
                  <input
                    type="date"
                    value={newProjDue}
                    onChange={(e) => setNewProjDue(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Chantier</dt>
                    <dd className="font-semibold text-white">{newProjName}</dd>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Client · Lieu</dt>
                    <dd className="text-slate-200">{newProjClient || 'Client ICDD'} · {newProjLoc || 'Kinshasa'}</dd>
                  </div>
                </dl>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* CREATE MISSION 3-STEP MODAL */}
      {isCreateMissionOpen && (
        <ModalShell
          kicker="Affectation terrain · Matching"
          title="Créer une mission"
          subtitle="Sélectionnez le chantier, le travailleur optimal et les instructions."
          onClose={() => setIsCreateMissionOpen(false)}
          maxWidth="lg"
        >
          <StepFormWizard
            steps={[
              { id: 'project', label: 'Mission & Projet' },
              { id: 'worker', label: 'Travailleur' },
              { id: 'details', label: 'Instructions' },
            ]}
            currentStep={missionStep}
            onStepChange={setMissionStep}
            canProceed={
              missionStep === 0
                ? Boolean(mTitle.trim() && mProjectId)
                : missionStep === 1
                  ? Boolean(matchedMissionWorker) &&
                    (!matchedMissionEval ||
                      matchedMissionEval.eligible ||
                      (matchedMissionEval.canOverrideWithJustification && mOverrideReason.trim().length >= 10))
                  : true
            }
            validationMessage={
              missionStep === 0 && (!mTitle.trim() || !mProjectId)
                ? 'Indiquez un intitulé et sélectionnez un projet.'
                : missionStep === 1 && !matchedMissionWorker
                  ? 'Sélectionnez un travailleur valide.'
                  : missionStep === 1 &&
                      matchedMissionEval &&
                      !matchedMissionEval.eligible &&
                      matchedMissionEval.canOverrideWithJustification &&
                      mOverrideReason.trim().length < 10
                    ? 'Saisissez un motif (≥ 10 car.) pour forcer malgré le conflit.'
                    : null
            }
            submitting={creatingMission}
            submitLabel="Affecter la mission"
            onSubmit={handleAssignMission}
            onCancel={() => setIsCreateMissionOpen(false)}
          >
            {missionStep === 0 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Intitulé de la mission *</label>
                  <input
                    required
                    placeholder="Ex. Pose staff plafond salon"
                    value={mTitle}
                    onChange={(e) => setMTitle(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Projet *</label>
                    <select
                      required
                      value={mProjectId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setMProjectId(pid);
                        const proj = projects.find((p) => p.id === pid);
                        setMStageId(proj?.activeStageId || proj?.stages?.[0]?.id || '');
                      }}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Projet * --</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.projectCode || p.id} · {p.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Étape (optionnel)</label>
                    <select
                      value={mStageId}
                      onChange={(e) => setMStageId(e.target.value)}
                      disabled={!mProjectId}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Toute étape --</option>
                      {(projects.find((p) => p.id === mProjectId)?.stages || []).map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.order}. {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {missionStep === 1 && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Travailleur (ID pro ou nom) *</label>
                    <input
                      required
                      list="workers-datalist-modal"
                      placeholder="ICDD-W-... ou nom"
                      value={mWorkerRef}
                      onChange={(e) => setMWorkerRef(e.target.value)}
                      className={ICDD_INPUT_CLASS}
                    />
                    <datalist id="workers-datalist-modal">
                      {missionRankedEvaluations.map((ev) => (
                        <option key={ev.workerId} value={ev.workerProfessionalId || ev.workerId}>
                          ★{ev.score} · {ev.workerName} ({ev.eligible ? 'Éligible' : ev.blockingReasons[0]?.message})
                        </option>
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Équipe temporaire (optionnel)</label>
                    <select value={mTempTeamId} onChange={(e) => setMTempTeamId(e.target.value)} className={ICDD_SELECT_CLASS}>
                      <option value="">-- Aucune --</option>
                      {activeTemporaryTeams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.teamCode} · {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {matchedMissionEval && (
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={matchedMissionEval.eligible ? 'success' : 'warning'}>
                        <Sparkles className="w-3 h-3" /> Score {matchedMissionEval.score} pts · {matchedMissionEval.workerName}
                      </StatusBadge>
                      <span className="text-slate-300">
                        {matchedMissionEval.justifications.join(' · ') || `${matchedMissionEval.activeMissionCount} mission(s) active(s)`}
                      </span>
                    </div>
                    {matchedMissionEval.warnings.map((w, i) => (
                      <div key={i} className="text-amber-300 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> {w}
                      </div>
                    ))}
                    {!matchedMissionEval.eligible && (
                      <div className="space-y-1.5 text-rose-200 pt-1 border-t border-white/10">
                        <div className="font-semibold flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                          {matchedMissionEval.blockingReasons.map((b) => b.message).join(' | ')}
                        </div>
                        {matchedMissionEval.canOverrideWithJustification && (
                          <input
                            placeholder="Motif explicite obligatoire (≥ 10 car.) pour forcer malgré conflit..."
                            value={mOverrideReason}
                            onChange={(e) => setMOverrideReason(e.target.value)}
                            className={ICDD_INPUT_CLASS}
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {missionStep === 2 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Date d’échéance</label>
                  <input type="date" value={mDue} onChange={(e) => setMDue(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Instructions techniques</label>
                  <textarea
                    rows={3}
                    placeholder="Consignes, matériaux, normes de finition..."
                    value={mInstructions}
                    onChange={(e) => setMInstructions(e.target.value)}
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* CREATE TEAM 3-STEP MODAL */}
      {isCreateTeamOpen && (
        <ModalShell
          kicker="Modèle BOTH · PM"
          title="Créer une équipe"
          subtitle="Créez une équipe permanente ou temporaire puis sélectionnez ses membres."
          onClose={() => setIsCreateTeamOpen(false)}
          maxWidth="lg"
        >
          <StepFormWizard
            steps={[
              { id: 'identity', label: 'Identité' },
              { id: 'lead', label: 'Chef d’équipe' },
              { id: 'project', label: 'Projet & Validation' },
            ]}
            currentStep={teamStep}
            onStepChange={setTeamStep}
            canProceed={
              teamStep === 0
                ? Boolean(tName.trim())
                : teamStep === 1
                  ? Boolean(tLeadUid)
                  : true
            }
            validationMessage={
              teamStep === 0 && !tName.trim()
                ? 'Indiquez le nom de l’équipe.'
                : teamStep === 1 && !tLeadUid
                  ? 'Sélectionnez un chef d’équipe authentifié.'
                  : null
            }
            submitting={creatingTeam}
            submitLabel="Créer l’équipe"
            onSubmit={handleCreateTeam}
            onCancel={() => setIsCreateTeamOpen(false)}
          >
            {teamStep === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Nom de l’équipe *</label>
                  <input
                    required
                    placeholder="Ex. Équipe Staff & Peinture A"
                    value={tName}
                    onChange={(e) => setTName(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Type</label>
                  <select value={tType} onChange={(e) => setTType(e.target.value as TeamType)} className={ICDD_SELECT_CLASS}>
                    <option value="permanent">Équipe habituelle (permanente)</option>
                    <option value="temporary">Équipe temporaire (chantier)</option>
                  </select>
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Spécialité / département</label>
                  <input value={tDept} onChange={(e) => setTDept(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
              </div>
            )}

            {teamStep === 1 && (
              <div className="space-y-3 text-xs">
                <label className={ICDD_LABEL_CLASS}>Chef d’équipe (UID authentifié) *</label>
                <select
                  required
                  value={tLeadUid}
                  onChange={(e) => setTLeadUid(e.target.value)}
                  className={ICDD_SELECT_CLASS}
                >
                  <option value="">-- Chef d’équipe (UID) * --</option>
                  {leadCandidates.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {c.displayName} — {ROLE_LABELS[c.role] || c.role}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {teamStep === 2 && (
              <div className="space-y-3 text-xs">
                {tType === 'temporary' && (
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Associer à un projet (optionnel)</label>
                    <select value={tProjectId} onChange={(e) => setTProjectId(e.target.value)} className={ICDD_SELECT_CLASS}>
                      <option value="">-- Aucun projet --</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.projectCode || p.id} · {p.name}</option>)}
                    </select>
                  </div>
                )}
                <AlertBanner tone="info">
                  Après création, le sélecteur des membres s’ouvrira automatiquement pour ajouter vos travailleurs.
                </AlertBanner>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* CREATE WORKER 3-STEP MODAL */}
      {isCreateWorkerOpen && (
        <ModalShell
          kicker="Effectif ICDD · Fiche travailleur"
          title="Enregistrer un travailleur"
          subtitle="Activez un compte existant ou créez une fiche professionnelle."
          onClose={() => setIsCreateWorkerOpen(false)}
          maxWidth="lg"
        >
          <StepFormWizard
            steps={[
              { id: 'identity', label: 'Identité' },
              { id: 'trade', label: 'Métier & Dispo' },
              { id: 'contact', label: 'Contacts & Équipe' },
            ]}
            currentStep={workerStep}
            onStepChange={setWorkerStep}
            canProceed={workerStep === 0 ? Boolean(wName.trim() || wLinkedUid) : true}
            validationMessage={
              workerStep === 0 && !wName.trim() && !wLinkedUid
                ? 'Saisissez un nom complet ou sélectionnez un compte utilisateur.'
                : null
            }
            submitting={creatingWorker}
            submitLabel={wLinkedUid ? 'Activer & Enregistrer' : 'Enregistrer'}
            onSubmit={handleCreateWorker}
            onCancel={() => setIsCreateWorkerOpen(false)}
          >
            {workerStep === 0 && (
              <div className="space-y-3 text-xs">
                {unlinkedWorkerUsers.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-300 mb-1.5">
                      Lier un compte Travailleur en attente (optionnel)
                    </label>
                    <select
                      value={wLinkedUid}
                      onChange={(e) => {
                        const uid = e.target.value;
                        setWLinkedUid(uid);
                        const found = unlinkedWorkerUsers.find((c) => c.uid === uid);
                        if (found) {
                          setWName(found.displayName);
                          if (found.email) setWEmail(found.email);
                          if (found.phone) setWPhone(found.phone);
                        }
                      }}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Créer sans compte lié ou sélectionner un utilisateur --</option>
                      {unlinkedWorkerUsers.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName}{u.email ? ` (${u.email})` : ''} — Rôle Travailleur
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className={ICDD_LABEL_CLASS}>Nom complet *</label>
                  <input
                    required
                    placeholder="Nom et prénom"
                    value={wName}
                    onChange={(e) => setWName(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}

            {workerStep === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Métier principal (référentiel)</label>
                  <select
                    value={wTradeId}
                    onChange={(e) => {
                      const tid = e.target.value;
                      setWTradeId(tid);
                      const found = activeTrades.find((t) => t.id === tid);
                      if (found) setWTitle(found.name);
                    }}
                    className={ICDD_SELECT_CLASS}
                  >
                    <option value="">-- Métier principal --</option>
                    {activeTrades.map((t) => (
                      <option key={t.id} value={t.id}>
                        [{t.code}] {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Fonction principale</label>
                  <input value={wTitle} onChange={(e) => setWTitle(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Spécialité</label>
                  <input value={wSpec} onChange={(e) => setWSpec(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Disponibilité</label>
                  <select
                    value={wAvailability}
                    onChange={(e) => setWAvailability(e.target.value as WorkerAvailability)}
                    className={ICDD_SELECT_CLASS}
                  >
                    {Object.entries(WORKER_AVAILABILITY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Spécialités secondaires (virgules)</label>
                  <input value={wSecondarySpecs} onChange={(e) => setWSecondarySpecs(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Compétences (virgules)</label>
                  <input value={wSkills} onChange={(e) => setWSkills(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
              </div>
            )}

            {workerStep === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Téléphone pro</label>
                  <input placeholder="+243 ..." value={wPhone} onChange={(e) => setWPhone(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Email pro</label>
                  <input type="email" placeholder="email@..." value={wEmail} onChange={(e) => setWEmail(e.target.value)} className={ICDD_INPUT_CLASS} />
                </div>
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Équipe habituelle (permanente)</label>
                  <select value={wTeamId} onChange={(e) => setWTeamId(e.target.value)} className={ICDD_SELECT_CLASS}>
                    <option value="">-- Non rattaché --</option>
                    {teams.filter((t) => t.type !== 'temporary').map((t) => (
                      <option key={t.id} value={t.id}>{t.teamCode} · {t.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {editingProject && (
        <EditProjectModal
          project={editingProject}
          onSave={async (updated) => {
            await saveProject(updated);
            onNotify(`Projet ${updated.projectCode || updated.name} mis à jour.`);
          }}
          onClose={() => setEditingProject(null)}
        />
      )}

      {portalProject && (() => {
        const currentProj = projects.find((p) => p.id === portalProject.id) || portalProject;
        const linkedOrder = currentProj.sourceOrderId
          ? orders.find((o) => o.id === currentProj.sourceOrderId) || null
          : null;
        return (
          <ProjectClientPortalModal
            project={currentProj}
            linkedOrder={linkedOrder}
            quotes={quotes}
            defaultDepositPercent={settings.defaultDepositPercent ?? 50}
            canManageClientAccess={canManageClientAccess}
            onIssueClientToken={async (order, validityDays) => {
              const issuer = userProfile?.displayName || user?.displayName || 'ICDD';
              const { token } = await issueClientAccessToken(order, validityDays, issuer);
              const url = `${window.location.origin}/musala/client?order=${encodeURIComponent(order.orderCode)}`;
              onNotify(`Accès secret généré pour ${order.orderCode}.`);
              return { token, url };
            }}
            onRevokeClientToken={async (order) => {
              await revokeClientAccessToken(order);
              onNotify(`Accès portail révoqué pour ${order.orderCode}.`);
            }}
            onLinkQuote={async ({ quoteId, quoteCode, depositPercent }) => {
              await updateQuoteFull(quoteId, {
                projectId: currentProj.id,
                projectCode: currentProj.projectCode,
                depositRequiredPercent: depositPercent,
                ...(linkedOrder
                  ? { musalaOrderId: linkedOrder.id, musalaOrderCode: linkedOrder.orderCode }
                  : {}),
              });
              await saveProject({
                ...currentProj,
                quoteReference: quoteCode,
                depositRequiredPercent: depositPercent,
              });
              if (linkedOrder) {
                await updateOrderTermsAsPm(linkedOrder.id, {
                  quoteReference: quoteCode,
                  sourceQuoteId: quoteId,
                  depositRequiredPercent: depositPercent,
                });
              }
              onNotify(`Devis ${quoteCode} associé au projet.`);
            }}
            onCreateQuote={async ({
              selectedOffer,
              totalAmount,
              wallArea,
              roomType,
              depositPercent,
              notes,
            }) => {
              const qCode = `ICDD-D-${new Date().getFullYear()}-${String(Date.now()).slice(-3)}`;
              const qId = await createAdminQuote({
                quoteCode: qCode,
                clientName: currentProj.clientName,
                clientPhone: linkedOrder?.clientPhone || '',
                clientEmail: linkedOrder?.clientEmail || '',
                siteLocation: currentProj.location,
                selectedOffer,
                wallArea,
                roomType,
                totalAmount,
                subtotal: totalAmount,
                currency: linkedOrder?.currency || 'USD',
                status: 'sent',
                internalNotes: notes || undefined,
                projectId: currentProj.id,
                projectCode: currentProj.projectCode,
                depositRequiredPercent: depositPercent,
                ...(linkedOrder
                  ? { musalaOrderId: linkedOrder.id, musalaOrderCode: linkedOrder.orderCode }
                  : {}),
              });
              await saveProject({
                ...currentProj,
                quoteReference: qCode,
                depositRequiredPercent: depositPercent,
              });
              if (linkedOrder) {
                await updateOrderTermsAsPm(linkedOrder.id, {
                  quoteReference: qCode,
                  sourceQuoteId: qId,
                  depositRequiredPercent: depositPercent,
                });
              }
              onNotify(`Devis ${qCode} créé et associé au projet.`);
            }}
            onSaveAndPublish={async ({
              updatedProject,
              depositPercent,
              message,
              photo,
              showFinancials,
            }) => {
              if (linkedOrder) {
                await updateOrderTermsAsPm(linkedOrder.id, {
                  quoteReference: updatedProject.quoteReference,
                  depositRequiredPercent: depositPercent,
                });
              }
              const res = await publishProjectToClientPortal({
                project: updatedProject,
                order: linkedOrder,
                assignments,
                message,
                photo,
                showFinancials,
                defaultDepositPercent: depositPercent,
              });
              onNotify(
                res.portalSynced
                  ? `Projet ${updatedProject.projectCode || updatedProject.name} publié sur le portail client.`
                  : `Projet ${updatedProject.projectCode || updatedProject.name} enregistré.`
              );
              return res;
            }}
            onClose={() => setPortalProject(null)}
          />
        );
      })()}

      {detailProject && (
        <ProjectDetailModal
          project={projects.find((p) => p.id === detailProject.id) || detailProject}
          assignments={assignments}
          tasks={tasks}
          reports={reports}
          onToggleStage={handleMarkStageInternalComplete}
          onClose={() => setDetailProject(null)}
        />
      )}

      {editingWorker && (
        <EditWorkerModal
          worker={editingWorker}
          permanentTeams={teams.filter((t) => t.type !== 'temporary' && t.status !== 'archived')}
          trades={trades}
          onSave={async (updated) => {
            await saveWorkerWithTeamSync(updated, editingWorker.teamId, teams);
            onNotify(`Fiche ${updated.professionalId || updated.fullName} mise à jour et synchronisée.`);
          }}
          onClose={() => setEditingWorker(null)}
        />
      )}

      {detailWorker && (
        <WorkerDetailModal
          worker={detailWorker}
          assignments={assignments}
          reviews={reviews}
          onClose={() => setDetailWorker(null)}
        />
      )}

      {editingTeam && (
        <EditTeamModal
          team={editingTeam}
          workers={workers}
          assignments={assignments}
          projects={projects}
          leadCandidates={leadCandidates}
          staffDirectory={staffDirectory}
          users={canReadFullUsers ? privilegedUsers : undefined}
          onSave={async (updated, prevIds, pendingUserAdditions = []) => {
            const provisionedWorkers: MusalaWorker[] = [];
            for (const cand of pendingUserAdditions) {
              if (!cand.uid) continue;
              const fullUser = canReadFullUsers
                ? privilegedUsers.find((pu) => pu.uid === cand.uid)
                : undefined;
              const pw = await provisionWorkerFromUser({
                uid: cand.uid,
                displayName: fullUser?.displayName || cand.displayName,
                firstName: fullUser?.firstName,
                lastName: fullUser?.lastName,
                email: fullUser?.email || cand.email || '',
                phone: fullUser?.phone || cand.phone || '',
                photoUrl: fullUser?.photoUrl || cand.photoUrl || '',
              });
              provisionedWorkers.push(pw);
            }
            const combinedWorkers = [
              ...workers,
              ...provisionedWorkers.filter((pw) => !workers.some((w) => w.id === pw.id)),
            ];
            const finalMemberIds = Array.from(
              new Set([...(updated.memberIds || []), ...provisionedWorkers.map((pw) => pw.id)])
            );
            await saveTeamWithMemberSync(
              { ...updated, memberIds: finalMemberIds },
              prevIds,
              combinedWorkers,
              teams
            );
            onNotify(
              provisionedWorkers.length > 0
                ? `Équipe ${updated.teamCode || updated.name} mise à jour (${provisionedWorkers.length} travailleur(s) activé(s) et synchronisé(s)).`
                : `Équipe ${updated.teamCode || updated.name} mise à jour et synchronisée.`
            );
          }}
          onClose={() => setEditingTeam(null)}
        />
      )}

      {editingMission && (
        <EditMissionModal
          mission={editingMission}
          workers={workers}
          teams={teams}
          allAssignments={assignments}
          allConstats={constats}
          project={projects.find((p) => p.id === editingMission.projectId)}
          onSave={async ({
            updated,
            nextWorker,
            nextTempTeam,
            isReassignment,
            reason,
            evaluation,
            conflictOverrideReason,
          }) => {
            await saveAssignmentWithSync({
              assignment: updated,
              worker: nextWorker,
              project: projects.find((p) => p.id === updated.projectId),
              tempTeam: nextTempTeam,
              allAssignments: assignments,
              allTeams: teams,
              evaluation,
              conflictOverrideReason,
              isReassignment,
              reason,
            });
            onNotify(
              isReassignment
                ? `Mission ${updated.missionCode} réaffectée à ${nextWorker.fullName}.`
                : `Mission ${updated.missionCode} mise à jour.`
            );
          }}
          onClose={() => setEditingMission(null)}
        />
      )}

      {previewOrder && (() => {
        const previewReadiness = evaluateOrderConversionReadiness(previewOrder, settings, constats);
        const previewNeedsDerog = !previewReadiness.eligibleWithoutDerogation;
        const previewAllowDerog = Boolean(derogationOrders[previewOrder.id]);
        const currency = previewOrder.currency || 'USD';
        return (
          <ModalShell
            kicker={`Pré-conversion · ${previewOrder.orderCode}`}
            title="Détail de la commande client"
            subtitle={`${previewOrder.clientName} · ${previewOrder.siteLocation}`}
            onClose={() => setPreviewOrder(null)}
            maxWidth="xl"
          >
            <div className="space-y-3 text-xs">
              <dl className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
                <div className="p-3.5">
                  <dt className="text-[10px] font-mono text-slate-400 uppercase">Prestation & Catégorie</dt>
                  <dd className="font-bold text-white mt-0.5">
                    {previewOrder.serviceType} ({previewOrder.category})
                  </dd>
                </div>
                <div className="p-3.5">
                  <dt className="text-[10px] font-mono text-slate-400 uppercase">Statut & Référence devis</dt>
                  <dd className="font-bold text-[#00D7FF] mt-0.5">
                    {ORDER_STATUS_LABELS[previewOrder.status]}{' '}
                    {previewOrder.quoteReference ? `· ${previewOrder.quoteReference}` : ''}
                  </dd>
                </div>
              </dl>

              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-amber-300 uppercase font-bold">
                    Synthèse financière & prérequis D2 (lecture seule PM)
                  </span>
                  <StatusBadge tone={previewReadiness.depositPaid ? 'success' : 'warning'}>
                    Seuil {previewReadiness.requiredDepositPercent}% :{' '}
                    {previewReadiness.depositPaid ? 'Atteint' : 'Insuffisant'}
                  </StatusBadge>
                </div>
                <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-xl bg-slate-950/70 border border-white/10 overflow-hidden text-[11px]">
                  <div className="p-2.5">
                    <dt className="text-slate-400">Estimatif</dt>
                    <dd className="font-mono font-bold text-white tabular-nums mt-0.5">
                      {previewOrder.estimatedAmount ?? 0} {currency}
                    </dd>
                  </div>
                  <div className="p-2.5">
                    <dt className="text-slate-400">Devis accepté</dt>
                    <dd className="font-mono font-bold text-white tabular-nums mt-0.5">
                      {previewOrder.acceptedAmount ?? 0} {currency}
                    </dd>
                  </div>
                  <div className="p-2.5">
                    <dt className="text-slate-400">Acompte requis</dt>
                    <dd className="font-mono font-bold text-amber-300 tabular-nums mt-0.5">
                      {previewReadiness.requiredDepositAmount} {currency}
                    </dd>
                  </div>
                  <div className="p-2.5">
                    <dt className="text-slate-400">Total encaissé</dt>
                    <dd className="font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
                      {previewReadiness.recordedPaymentTotal} {currency}
                    </dd>
                  </div>
                </dl>
                {Array.isArray(previewOrder.paymentHistory) && previewOrder.paymentHistory.length > 0 && (
                  <div className="divide-y divide-white/10 pt-1 border-t border-white/10 text-[11px] text-slate-300">
                    {previewOrder.paymentHistory.map((p) => (
                      <div key={p.id} className="py-1.5 flex flex-wrap justify-between gap-2">
                        <span>
                          {p.date} · {p.method}
                          {p.reference ? ` (${p.reference})` : ''}
                        </span>
                        <span className="font-mono font-bold text-emerald-300 tabular-nums">
                          {p.amount} {p.currency || currency}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {previewNeedsDerog && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5 text-[11px] text-amber-200">
                    {previewReadiness.blockingReasons.map((reason, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{reason}</span>
                      </div>
                    ))}
                    <label className="flex items-center gap-1.5 cursor-pointer text-amber-100 font-semibold pt-1">
                      <input
                        type="checkbox"
                        checked={previewAllowDerog}
                        onChange={(e) =>
                          setDerogationOrders((prev) => ({
                            ...prev,
                            [previewOrder.id]: e.target.checked,
                          }))
                        }
                      />
                      Autoriser une dérogation tracée (motif ≥ 10 car. requis)
                    </label>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10">
                <div className="font-mono text-[10px] text-slate-400 uppercase mb-1">Description technique</div>
                <p className="text-slate-200 leading-relaxed">{previewOrder.description || '—'}</p>
              </div>

              {constats.filter((c) => c.orderId === previewOrder.id).length > 0 && (
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
                  <div className="font-mono text-[10px] text-[#00D7FF] uppercase font-bold">Constats terrain liés</div>
                  {constats
                    .filter((c) => c.orderId === previewOrder.id)
                    .map((c) => (
                      <div key={c.id} className="text-slate-300">
                        <span className="font-mono text-[#00D7FF]">{c.constatCode}</span> · {c.dayLabel} {c.proposedDate} ·{' '}
                        <strong>{c.status}</strong> {c.measurements ? `— Mesures : ${c.measurements}` : ''}
                      </div>
                    ))}
                </div>
              )}

              <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewOrder(null)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.05] text-slate-300 font-semibold cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={() => handleConvertOrder(previewOrder)}
                  disabled={convertingOrderId === previewOrder.id || (previewNeedsDerog && !previewAllowDerog)}
                  className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold cursor-pointer"
                >
                  Convertir en projet
                </button>
              </div>
            </div>
          </ModalShell>
        );
      })()}

      <ConfirmModal
        isOpen={Boolean(confirmDelete)}
        title={confirmDelete?.title || ''}
        itemName={confirmDelete?.itemName}
        message={confirmDelete?.message || ''}
        consequences={confirmDelete?.consequences}
        requireConfirmText={confirmDelete?.requireText}
        severity={confirmDelete?.severity || 'danger'}
        confirmLabel={confirmDelete?.confirmLabel || 'Supprimer définitivement'}
        onConfirm={async () => {
          if (confirmDelete) await confirmDelete.action();
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};
