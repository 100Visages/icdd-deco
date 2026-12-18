import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Briefcase,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Edit3,
  Eye,
  FileCheck2,
  Globe,
  Inbox,
  Layers,
  Phone,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  DEFAULT_SEED_TRADES,
  MusalaAssignment,
  MusalaConstat,
  MusalaOrder,
  MusalaProgressReport,
  MusalaProject,
  MusalaStaffDirectoryEntry,
  MusalaStage,
  MusalaTeam,
  MusalaTeamRequest,
  MusalaTrade,
  MusalaWorker,
  ProjectStatus,
  TeamType,
  WorkerAvailability,
} from '../../types/musala';
import {
  useMusalaAssignments,
  useMusalaCashRegister,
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
import { useDirectOrders, useQuotes } from '../../utils/useAppData';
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
  CONSTAT_STATUS_LABELS,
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
  BadgeTone,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SearchFilterBar,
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
  MentorOption,
  ProjectClientPortalModal,
  ProjectDetailModal,
  WorkerDetailModal,
} from './PMModals';
import { PMOrdersAndAccessTab } from './PMOrdersAndAccessTab';
import { PMCashRegisterTab } from './PMCashRegisterTab';

interface ProjectManagerWorkspaceProps {
  onNotify: (msg: string) => void;
}

const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; tone: BadgeTone }> = {
  planning: { label: 'Planification', tone: 'neutral' },
  prep: { label: 'Préparation', tone: 'info' },
  in_progress: { label: 'En cours', tone: 'accent' },
  inspection: { label: 'Contrôle qualité', tone: 'info' },
  delayed: { label: 'En retard', tone: 'danger' },
  completed: { label: 'Terminé', tone: 'success' },
  archived: { label: 'Archivé', tone: 'neutral' },
};

const STAGE_STATUS_META: Record<MusalaStage['status'], { label: string; tone: BadgeTone }> = {
  pending: { label: 'À faire', tone: 'neutral' },
  in_progress: { label: 'En cours', tone: 'info' },
  completed_internal: { label: 'Terminée (interne)', tone: 'success' },
  completed: { label: 'Terminée', tone: 'success' },
};

const CONSTAT_STATUS_TONES: Record<MusalaConstat['status'], BadgeTone> = {
  proposed: 'warning',
  assigned: 'info',
  rescheduled: 'warning',
  completed: 'accent',
  validated: 'success',
  cancelled: 'danger',
};

export const ProjectManagerWorkspace: React.FC<ProjectManagerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, canDerogateD2, hasPermission } = useAuth();
  const {
    orders,
    saveOrder,
    deleteOrder,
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
  const { constats, assignConstatTechnician, validateConstat } = useMusalaConstats(true);
  const { teamRequests, reviewTeamRequest } = useMusalaTeamRequests(true);
  const {
    orders: directOrders,
    loading: directOrdersLoading,
    transferOrderToMusala: transferDirectOrderToMusala,
  } = useDirectOrders(true);
  const {
    quotes,
    loading: quotesLoading,
    createAdminQuote,
    updateQuoteFull,
    transferQuoteToMusala,
  } = useQuotes(true);
  const {
    entries: cashEntries,
    config: cashConfig,
    loading: cashLoading,
    error: cashError,
    addCashEntry,
    deleteCashEntry,
    saveCashConfig,
  } = useMusalaCashRegister(true);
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
  const canManageClientAccess =
    isAdmin ||
    isPrimaryOwner ||
    isDG ||
    userProfile?.role === 'project_manager' ||
    hasPermission('client_portal.manage');

  const activeTrades = useMemo(() => {
    const src = trades.length > 0 ? trades : (DEFAULT_SEED_TRADES as unknown as MusalaTrade[]);
    return src.filter((t) => t.status === 'active');
  }, [trades]);

  // Primary Workspace Navigation
  const [tab, setTab] = useState<
    'dashboard' | 'orders' | 'projects' | 'cash' | 'constats' | 'missions' | 'teams' | 'workers' | 'reports'
  >('dashboard');

  // Filter & Master-Detail States
  const [inboxFilter, setInboxFilter] = useState<
    'all' | 'deletions' | 'conversions' | 'team_requests' | 'reports'
  >('all');
  const [projectSearch, setProjectSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState<'active' | 'delayed' | 'completed' | 'archived' | 'all'>('active');
  const [selectedProjectId, setSelectedProjectId] = useState('');

  const [constatSearch, setConstatSearch] = useState('');
  const [constatFilter, setConstatFilter] = useState<'to_handle' | 'assigned' | 'validated' | 'all'>('to_handle');
  const [selectedConstatId, setSelectedConstatId] = useState('');

  const [missionSearch, setMissionSearch] = useState('');
  const [missionFilter, setMissionFilter] = useState<'active' | 'to_validate' | 'done' | 'all'>('active');

  const [teamSearch, setTeamSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<'active' | 'requests' | 'permanent' | 'temporary' | 'archived'>('active');

  const [workerSearch, setWorkerSearch] = useState('');
  const [workerFilter, setWorkerFilter] = useState<'available' | 'busy' | 'inactive' | 'all'>('all');

  const [reportSearch, setReportSearch] = useState('');
  const [reportFilter, setReportFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');

  // Decision Modals State (replacing cluttered inline input walls)
  const [previewOrder, setPreviewOrder] = useState<MusalaOrder | null>(null);
  const [conversionStep, setConversionStep] = useState(0);
  const [conversionReason, setConversionReason] = useState('Validation manuelle Project Manager');
  const [derogationOrders, setDerogationOrders] = useState<Record<string, boolean>>({});
  const [convertingOrderId, setConvertingOrderId] = useState<string | null>(null);

  const [deletionReviewOrder, setDeletionReviewOrder] = useState<MusalaOrder | null>(null);
  const [deletionDecisionNote, setDeletionDecisionNote] = useState('');
  const [processingDeletionId, setProcessingDeletionId] = useState<string | null>(null);

  const [assignConstatTarget, setAssignConstatTarget] = useState<MusalaConstat | null>(null);
  const [assignConstatStep, setAssignConstatStep] = useState(0);
  const [assignConstatWorkerId, setAssignConstatWorkerId] = useState('');
  const [assignConstatReason, setAssignConstatReason] = useState('');
  const [assignConstatOverride, setAssignConstatOverride] = useState('');
  const [assigningConstat, setAssigningConstat] = useState(false);

  const [validateConstatTarget, setValidateConstatTarget] = useState<MusalaConstat | null>(null);
  const [validateConstatNote, setValidateConstatNote] = useState('');
  const [validatingConstat, setValidatingConstat] = useState(false);

  const [reviewRequestTarget, setReviewRequestTarget] = useState<MusalaTeamRequest | null>(null);
  const [reviewRequestNote, setReviewRequestNote] = useState('');
  const [reviewingRequest, setReviewingRequest] = useState(false);

  const [reviewReportTarget, setReviewReportTarget] = useState<MusalaProgressReport | null>(null);
  const [reviewReportNote, setReviewReportNote] = useState('');
  const [reviewingReport, setReviewingReport] = useState(false);

  // External Modals from PMModals.tsx
  const [editingProject, setEditingProject] = useState<MusalaProject | null>(null);
  const [portalProject, setPortalProject] = useState<MusalaProject | null>(null);
  const [detailProject, setDetailProject] = useState<MusalaProject | null>(null);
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
  const [newProjMentorKey, setNewProjMentorKey] = useState('');
  const [newProjMentorCustom, setNewProjMentorCustom] = useState('');
  const [newProjApptDate, setNewProjApptDate] = useState('');
  const [newProjApptSlot, setNewProjApptSlot] = useState('');

  // Order -> Project conversion mentor assignment state
  const [convMentorKey, setConvMentorKey] = useState('');
  const [convMentorCustom, setConvMentorCustom] = useState('');
  const [convApptDate, setConvApptDate] = useState('');
  const [convApptSlot, setConvApptSlot] = useState('');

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

  // Assign Constat Modal Ranked Matching
  const assignConstatRanked = useMemo(() => {
    if (!assignConstatTarget) return [];
    return rankWorkersForOperation({
      workers,
      criteria: {
        operationType: 'constat',
        targetDate: assignConstatTarget.proposedDate,
        timeSlot: assignConstatTarget.timeSlot,
        serviceType: assignConstatTarget.serviceType,
        requiredTradeId: assignConstatTarget.requiredTradeId,
        requiredTradeName: assignConstatTarget.requiredTradeName,
        requiredSkills: assignConstatTarget.requiredSkills,
        requireLinkedUid: true,
        ignoreConstatId: assignConstatTarget.id,
      },
      allAssignments: assignments,
      allConstats: constats,
      allTeams: teams,
    });
  }, [assignConstatTarget, workers, assignments, constats, teams]);

  const assignConstatSelectedEval = useMemo(
    () => assignConstatRanked.find((ev) => ev.workerId === assignConstatWorkerId),
    [assignConstatRanked, assignConstatWorkerId]
  );

  const kpis = useMemo(() => {
    const activeWorkerIds = new Set(
      assignments
        .filter((a) => !['validated', 'closed'].includes(a.status))
        .map((a) => a.workerId)
    );
    const activeWorkersTotal = workers.filter((w) => w.status === 'active').length;
    const availableWorkersTotal = workers.filter(
      (w) => w.status === 'active' && (w.availability || 'available') === 'available'
    ).length;
    return {
      activeProjects: projects.filter((p) => !['completed', 'archived'].includes(p.status)).length,
      completedProjects: projects.filter((p) => p.status === 'completed').length,
      delayedProjects: projects.filter((p) => p.status === 'delayed').length,
      missionsInProgress: assignments.filter((a) => a.status === 'in_progress' || a.status === 'assigned').length,
      missionsToValidate: assignments.filter((a) => a.status === 'verified' || a.status === 'submitted_for_verification').length,
      workersAssigned: activeWorkerIds.size,
      workersAvailable: availableWorkersTotal,
      activeWorkersTotal,
      reportsPending: reports.filter((r) => r.status === 'pending' || r.status === 'verified').length,
    };
  }, [projects, assignments, workers, reports]);

  const convertibleOrders = useMemo(
    () => orders.filter((o) => !o.convertedProjectId && o.status !== 'cancelled' && o.status !== 'project_created'),
    [orders]
  );

  const deletionPendingOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          Boolean(o.deletionRequested) &&
          !o.deletionAuthorizedByPm &&
          !o.convertedProjectId &&
          o.status !== 'project_created'
      ),
    [orders]
  );

  const pendingConstatsCount = useMemo(
    () => constats.filter((c) => c.status === 'proposed' || c.status === 'completed').length,
    [constats]
  );

  const pendingTeamRequestsCount = useMemo(
    () => teamRequests.filter((r) => r.status === 'pending').length,
    [teamRequests]
  );

  const pendingReports = useMemo(
    () => reports.filter((r) => r.status === 'pending' || r.status === 'verified'),
    [reports]
  );

  const inboxTotalCount =
    deletionPendingOrders.length +
    convertibleOrders.length +
    pendingTeamRequestsCount +
    kpis.reportsPending;

  // Filtered Projects & Selection
  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (projectFilter === 'active' && ['completed', 'archived'].includes(p.status)) return false;
      if (projectFilter === 'delayed' && p.status !== 'delayed') return false;
      if (projectFilter === 'completed' && p.status !== 'completed') return false;
      if (projectFilter === 'archived' && p.status !== 'archived') return false;
      if (!q) return true;
      return (
        (p.projectCode || '').toLowerCase().includes(q) ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.clientName || '').toLowerCase().includes(q) ||
        (p.location || '').toLowerCase().includes(q) ||
        (p.sourceOrderCode || '').toLowerCase().includes(q)
      );
    });
  }, [projects, projectFilter, projectSearch]);

  const selectedProject =
    filteredProjects.find((p) => p.id === selectedProjectId) ||
    projects.find((p) => p.id === selectedProjectId) ||
    filteredProjects[0] ||
    null;

  // Filtered Constats & Selection
  const filteredConstats = useMemo(() => {
    const q = constatSearch.trim().toLowerCase();
    return constats.filter((c) => {
      if (constatFilter === 'to_handle' && c.status !== 'proposed' && c.status !== 'completed') return false;
      if (constatFilter === 'assigned' && c.status !== 'assigned' && c.status !== 'rescheduled') return false;
      if (constatFilter === 'validated' && c.status !== 'validated') return false;
      if (!q) return true;
      return (
        (c.constatCode || '').toLowerCase().includes(q) ||
        (c.orderCode || '').toLowerCase().includes(q) ||
        (c.serviceType || '').toLowerCase().includes(q) ||
        (c.siteLocation || '').toLowerCase().includes(q) ||
        (c.assignedWorkerName || '').toLowerCase().includes(q)
      );
    });
  }, [constats, constatFilter, constatSearch]);

  const selectedConstat =
    filteredConstats.find((c) => c.id === selectedConstatId) ||
    constats.find((c) => c.id === selectedConstatId) ||
    filteredConstats[0] ||
    null;

  // Filtered Missions
  const filteredMissions = useMemo(() => {
    const q = missionSearch.trim().toLowerCase();
    return assignments.filter((a) => {
      if (missionFilter === 'active' && ['validated', 'closed'].includes(a.status)) return false;
      if (missionFilter === 'to_validate' && a.status !== 'verified' && a.status !== 'submitted_for_verification') {
        return false;
      }
      if (missionFilter === 'done' && a.status !== 'validated' && a.status !== 'closed') return false;
      if (!q) return true;
      return (
        (a.missionCode || '').toLowerCase().includes(q) ||
        (a.title || '').toLowerCase().includes(q) ||
        (a.projectName || '').toLowerCase().includes(q) ||
        (a.workerName || '').toLowerCase().includes(q) ||
        (a.workerProfessionalId || '').toLowerCase().includes(q)
      );
    });
  }, [assignments, missionFilter, missionSearch]);

  // Filtered Teams
  const filteredTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return teams.filter((t) => {
      if (teamFilter === 'active' && t.status === 'archived') return false;
      if (teamFilter === 'permanent' && (t.type !== 'permanent' || t.status === 'archived')) return false;
      if (teamFilter === 'temporary' && (t.type !== 'temporary' || t.status === 'archived')) return false;
      if (teamFilter === 'archived' && t.status !== 'archived') return false;
      if (!q) return true;
      return (
        (t.teamCode || '').toLowerCase().includes(q) ||
        (t.name || '').toLowerCase().includes(q) ||
        (t.department || '').toLowerCase().includes(q) ||
        (t.leadName || '').toLowerCase().includes(q)
      );
    });
  }, [teams, teamFilter, teamSearch]);

  // Filtered Workers
  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    return workers.filter((w) => {
      const avail = w.availability || 'available';
      if (workerFilter === 'available' && (w.status !== 'active' || avail !== 'available')) return false;
      if (workerFilter === 'busy' && (w.status !== 'active' || avail !== 'busy')) return false;
      if (workerFilter === 'inactive' && w.status === 'active' && avail === 'available') return false;
      if (!q) return true;
      return (
        (w.professionalId || '').toLowerCase().includes(q) ||
        (w.fullName || '').toLowerCase().includes(q) ||
        (w.primaryTradeName || w.functionTitle || '').toLowerCase().includes(q) ||
        (w.specialty || '').toLowerCase().includes(q) ||
        (w.primaryTeamName || '').toLowerCase().includes(q)
      );
    });
  }, [workers, workerFilter, workerSearch]);

  // Filtered Reports
  const filteredReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return reports.filter((r) => {
      if (reportFilter === 'pending' && r.status !== 'pending' && r.status !== 'verified') return false;
      if (reportFilter === 'approved' && r.status !== 'approved') return false;
      if (reportFilter === 'rejected' && r.status !== 'rejected' && r.status !== 'returned_for_correction') {
        return false;
      }
      if (!q) return true;
      return (
        (r.workerName || '').toLowerCase().includes(q) ||
        (r.projectName || r.projectId || '').toLowerCase().includes(q) ||
        (r.text || '').toLowerCase().includes(q)
      );
    });
  }, [reports, reportFilter, reportSearch]);

  const mentorOptions = useMemo<MentorOption[]>(() => {
    const list: MentorOption[] = [];
    const seen = new Set<string>();
    for (const s of staffDirectory) {
      if (s.status !== 'active') continue;
      const key = `uid:${s.uid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        uid: s.uid,
        workerId: s.workerId || undefined,
        name: s.displayName || s.uid,
        label: `${s.displayName || s.uid} (${ROLE_LABELS[s.role] || s.role})`,
      });
    }
    for (const w of workers) {
      if (w.status !== 'active' || isTestWorkerRecord(w)) continue;
      if (w.userId && seen.has(`uid:${w.userId}`)) {
        const existing = list.find((item) => item.uid === w.userId);
        if (existing) {
          existing.workerId = existing.workerId || w.id;
          existing.phone = existing.phone || w.phone;
        }
        continue;
      }
      const key = `wrk:${w.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        uid: w.userId || undefined,
        workerId: w.id,
        name: w.fullName,
        phone: w.phone,
        label: `${w.fullName} — ${w.functionTitle || 'Technicien'}`,
      });
    }
    return list;
  }, [staffDirectory, workers]);

  const incomingSitePendingCount = useMemo(() => {
    const pendingDirect = directOrders.filter((d) => !d.musalaOrderId && d.status !== 'archived' && d.status !== 'cancelled').length;
    const pendingQt = quotes.filter((q) => !q.musalaOrderId && q.status !== 'archived').length;
    return pendingDirect + pendingQt;
  }, [directOrders, quotes]);

  const cashConsolidatedBalance = useMemo(() => {
    return Math.round(
      cashEntries.reduce((sum, e) => sum + (e.type === 'in' ? e.baseAmount : -e.baseAmount), 0) * 100
    ) / 100;
  }, [cashEntries]);

  // Action Handlers
  const handleConvertOrder = async (ord: MusalaOrder) => {
    if (!user || convertingOrderId) return;
    setConvertingOrderId(ord.id);
    try {
      const orderConstatIds = constats.filter((c) => c.orderId === ord.id).map((c) => c.id);
      const chosenMentor = mentorOptions.find((m) => m.key === convMentorKey);
      const mentorName = chosenMentor?.name || convMentorCustom.trim() || undefined;
      const res = await convertOrderToProjectAtomic({
        orderId: ord.id,
        reason: conversionReason,
        allowDerogation: Boolean(derogationOrders[ord.id]),
        constatIds: orderConstatIds,
        mentor:
          mentorName || convApptDate
            ? {
                mentorUid: chosenMentor?.uid,
                mentorWorkerId: chosenMentor?.workerId,
                mentorName,
                mentorPhone: chosenMentor?.phone,
                appointmentDate: convApptDate || undefined,
                appointmentTimeSlot: convApptSlot.trim() || undefined,
              }
            : undefined,
      });
      onNotify(
        `Commande ${ord.orderCode} convertie en projet ${res.projectCode}${mentorName ? ` · Mentor : ${mentorName}` : ''}${res.derogationUsed ? ' (avec dérogation motivée)' : ''}.`
      );
      setPreviewOrder(null);
      setConversionStep(0);
      setConvMentorKey('');
      setConvMentorCustom('');
      setConvApptDate('');
      setConvApptSlot('');
      setSelectedProjectId(res.projectId);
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
      const pId = `proj_${Date.now()}`;
      const chosenMentor = mentorOptions.find((m) => m.key === newProjMentorKey);
      const mentorName = chosenMentor?.name || newProjMentorCustom.trim() || undefined;
      await saveProject({
        id: pId,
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
        ...(chosenMentor?.uid ? { mentorUid: chosenMentor.uid } : {}),
        ...(chosenMentor?.workerId ? { mentorWorkerId: chosenMentor.workerId } : {}),
        ...(mentorName ? { mentorName } : {}),
        ...(chosenMentor?.phone ? { mentorPhone: chosenMentor.phone } : {}),
        ...(newProjApptDate ? { appointmentDate: newProjApptDate } : {}),
        ...(newProjApptSlot.trim() ? { appointmentTimeSlot: newProjApptSlot.trim() } : {}),
        teamIds: [],
        assignedUids: Array.from(
          new Set([user.uid, ...(chosenMentor?.uid ? [chosenMentor.uid] : [])])
        ),
        stages: [
          {
            id: 'st_1',
            order: 1,
            name: 'Préparation & Étude',
            description: 'Plans et matériaux',
            status: 'completed_internal',
            publishedToClient: false,
            dueDate: new Date().toISOString().split('T')[0],
          },
          {
            id: 'st_2',
            order: 2,
            name: 'Exécution',
            description: 'Travaux principaux',
            status: 'in_progress',
            publishedToClient: false,
            dueDate: newProjDue,
          },
          {
            id: 'st_3',
            order: 3,
            name: 'Finitions & Contrôle',
            description: 'Réception technique',
            status: 'pending',
            publishedToClient: false,
            dueDate: newProjDue,
          },
        ],
        activeStageId: 'st_2',
        progressPercentage: 30,
      });
      setNewProjName('');
      setNewProjClient('');
      setNewProjMentorKey('');
      setNewProjMentorCustom('');
      setNewProjApptDate('');
      setNewProjApptSlot('');
      setIsCreateProjectOpen(false);
      setProjectStep(0);
      setSelectedProjectId(pId);
      setTab('projects');
      onNotify(`Projet ${pCode} créé${mentorName ? ` · Mentor : ${mentorName}` : ''}.`);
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
        ? {
            ...s,
            status:
              s.status === 'completed_internal'
                ? ('in_progress' as const)
                : ('completed_internal' as const),
          }
        : s
    );
    const done = stages.filter(
      (s) => s.status === 'completed_internal' || s.status === 'completed'
    ).length;
    const progressPercentage = stages.length
      ? Math.round((done / stages.length) * 100)
      : proj.progressPercentage;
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
        description:
          tType === 'permanent' ? 'Équipe habituelle permanente ICDD' : 'Équipe temporaire de chantier',
        ...(tType === 'temporary' && tProjectId ? { projectId: tProjectId } : {}),
      };
      const createdId = await saveTeamWithMemberSync(team, [], workers, teams);
      setTName('');
      setTLeadUid('');
      setTProjectId('');
      setIsCreateTeamOpen(false);
      setTeamStep(0);
      setEditingTeam({ ...team, id: createdId });
      onNotify(`Équipe ${code} créée — sélectionnez maintenant les membres.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la création de l’équipe.');
    } finally {
      setCreatingTeam(false);
    }
  };

  const openMissionModalForProject = (projectId?: string) => {
    setMTitle('');
    setMInstructions('');
    setMOverrideReason('');
    setMWorkerRef('');
    setMProjectId(projectId || '');
    const proj = projects.find((p) => p.id === projectId);
    setMStageId(proj?.activeStageId || proj?.stages?.[0]?.id || '');
    setMissionStep(0);
    setIsCreateMissionOpen(true);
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

  const openAssignConstatModal = (cst: MusalaConstat) => {
    setAssignConstatTarget(cst);
    setAssignConstatWorkerId(cst.assignedWorkerId || '');
    setAssignConstatReason('');
    setAssignConstatOverride('');
    setAssignConstatStep(0);
  };

  const handleConfirmAssignConstat = async () => {
    if (!assignConstatTarget) return;
    const worker = workers.find((w) => w.id === assignConstatWorkerId);
    if (!worker) {
      onNotify('Sélectionnez un technicien actif lié à un compte utilisateur.');
      return;
    }
    setAssigningConstat(true);
    try {
      await assignConstatTechnician({
        constat: assignConstatTarget,
        worker,
        reason: assignConstatReason,
        evaluation: assignConstatSelectedEval,
        conflictOverrideReason: assignConstatOverride,
      });
      onNotify(`Technicien ${worker.fullName} affecté au constat ${assignConstatTarget.constatCode}.`);
      setAssignConstatTarget(null);
      setAssignConstatStep(0);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’affectation du constat.');
    } finally {
      setAssigningConstat(false);
    }
  };

  const handleConfirmValidateConstat = async () => {
    if (!validateConstatTarget) return;
    setValidatingConstat(true);
    try {
      await validateConstat({
        constat: validateConstatTarget,
        note: validateConstatNote,
      });
      onNotify(`Constat ${validateConstatTarget.constatCode} validé.`);
      setValidateConstatTarget(null);
      setValidateConstatNote('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    } finally {
      setValidatingConstat(false);
    }
  };

  const assignConstatCanProceed =
    assignConstatStep === 0
      ? Boolean(assignConstatWorkerId && assignConstatSelectedEval) &&
        (!assignConstatSelectedEval ||
          assignConstatSelectedEval.eligible ||
          assignConstatSelectedEval.canOverrideWithJustification)
      : !assignConstatSelectedEval ||
        assignConstatSelectedEval.eligible ||
        (assignConstatSelectedEval.canOverrideWithJustification &&
          assignConstatOverride.trim().length >= 10);

  const assignConstatValidationMessage =
    assignConstatStep === 0 && !assignConstatWorkerId
      ? 'Sélectionnez un technicien dans la liste classée ci-dessus.'
      : assignConstatStep === 1 &&
          assignConstatSelectedEval &&
          !assignConstatSelectedEval.eligible &&
          assignConstatSelectedEval.canOverrideWithJustification &&
          assignConstatOverride.trim().length < 10
        ? 'Un motif explicite (≥ 10 caractères) est requis pour forcer malgré le conflit détecté.'
        : null;

  return (
    <div className="space-y-6">
      {/* SIMPLIFIED HEADER + 4 FOCUSED KPI CARDS (MATCHING COMMERCIAL WORKSPACE) */}
      <SectionCard
        kicker="Espace Project Manager · ICDD"
        title="Pilotage Chantiers & Équipes"
        subtitle="Traitez vos validations prioritaires, affectez les constats D1 et pilotez vos projets étape par étape."
        accent="indigo"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openMissionModalForProject(selectedProject?.id)}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-950/80 hover:bg-slate-900 text-slate-200 text-xs font-bold border border-white/15 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-4 h-4 text-indigo-300" />
              <span>Nouvelle Mission</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProjectStep(0);
                setIsCreateProjectOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold border border-indigo-400/40 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-[0_10px_25px_rgba(79,70,229,0.3)]"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau Projet</span>
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            accent="indigo"
            label="Commandes & Devis site"
            value={incomingSitePendingCount}
            hint={`${directOrders.length} cmd · ${quotes.length} devis · ${orders.length} dossiers`}
            tone={incomingSitePendingCount > 0 ? 'warning' : 'default'}
            icon={<ShoppingBag className="w-4 h-4" />}
            onClick={() => setTab('orders')}
          />
          <StatCard
            accent="indigo"
            label="Projets actifs"
            value={kpis.activeProjects}
            hint={
              kpis.delayedProjects > 0
                ? `${kpis.delayedProjects} chantier(s) en retard`
                : `${projects.filter((p) => p.mentorName).length} avec mentor`
            }
            tone={kpis.delayedProjects > 0 ? 'danger' : 'default'}
            icon={<Briefcase className="w-4 h-4" />}
            onClick={() => setTab('projects')}
          />
          <StatCard
            accent="indigo"
            label={`Solde caisse (${cashConfig.baseCurrency})`}
            value={`${cashConsolidatedBalance.toLocaleString('fr-FR')} ${cashConfig.currencies.find((c) => c.code === cashConfig.baseCurrency)?.symbol || cashConfig.baseCurrency}`}
            hint={`${cashEntries.length} mouvement(s) · ${cashConfig.currencies.length} devise(s)`}
            tone={cashConsolidatedBalance < 0 ? 'danger' : 'success'}
            icon={<Wallet className="w-4 h-4" />}
            onClick={() => setTab('cash')}
          />
          <StatCard
            accent="indigo"
            label="Actions à traiter"
            value={inboxTotalCount}
            hint={`${convertibleOrders.length} D2 · ${pendingConstatsCount} constat(s) · ${kpis.reportsPending} rap.`}
            tone={inboxTotalCount > 0 ? 'accent' : 'default'}
            icon={<Inbox className="w-4 h-4" />}
            onClick={() => {
              setTab('dashboard');
              setInboxFilter('all');
            }}
          />
        </div>
      </SectionCard>

      {/* CLEAN NAVIGATION STRIP */}
      <TabStrip
        ariaLabel="Navigation Project Manager"
        activeId={tab}
        accent="indigo"
        onSelect={(id) => setTab(id as typeof tab)}
        items={[
          { id: 'dashboard', label: 'À traiter', icon: Inbox, badge: inboxTotalCount || undefined },
          {
            id: 'orders',
            label: 'Commandes & Codes',
            icon: ShoppingBag,
            badge: incomingSitePendingCount || undefined,
          },
          { id: 'projects', label: 'Projets & Mentors', icon: Briefcase, badge: projects.length || undefined },
          { id: 'cash', label: 'Caisse & Devises', icon: Wallet, badge: cashEntries.length || undefined },
          {
            id: 'constats',
            label: 'Constats / RDV',
            icon: CalendarCheck2,
            badge: pendingConstatsCount || undefined,
          },
          { id: 'missions', label: 'Missions', icon: Compass, badge: assignments.length || undefined },
          {
            id: 'teams',
            label: 'Équipes',
            icon: Layers,
            badge: pendingTeamRequestsCount || undefined,
          },
          { id: 'workers', label: 'Travailleurs', icon: Users, badge: workers.length || undefined },
          {
            id: 'reports',
            label: 'Rapports',
            icon: FileCheck2,
            badge: kpis.reportsPending || undefined,
          },
        ]}
      />

      {/* =================================================================== */}
      {/* TAB · COMMANDES DU SITE, DEVIS & CODES CLIENTS                      */}
      {/* =================================================================== */}
      {tab === 'orders' && (
        <PMOrdersAndAccessTab
          directOrders={directOrders}
          directOrdersLoading={directOrdersLoading}
          quotes={quotes}
          quotesLoading={quotesLoading}
          orders={orders}
          currencies={cashConfig.currencies}
          actorUid={user?.uid || ''}
          actorName={userProfile?.displayName || user?.displayName || 'Project Manager'}
          onTransferDirectOrder={transferDirectOrderToMusala}
          onTransferQuote={transferQuoteToMusala}
          onSaveMusalaOrder={saveOrder}
          onDeleteMusalaOrder={(ord) =>
            setConfirmDelete({
              title: 'Supprimer le dossier',
              itemName: `${ord.orderCode} — ${ord.clientName}`,
              message: 'Voulez-vous supprimer définitivement ce dossier non converti en projet ?',
              severity: 'danger',
              action: async () => {
                await deleteOrder(ord.id);
                onNotify(`Dossier ${ord.orderCode} supprimé.`);
              },
            })
          }
          onOpenConvertOrder={(ord) => {
            setPreviewOrder(ord);
            setConversionStep(0);
            setConversionReason('Validation manuelle Project Manager');
            setConvMentorKey('');
            setConvMentorCustom('');
            setConvApptDate('');
            setConvApptSlot('');
          }}
          onIssueClientToken={async (order, validityDays) => {
            const issuer = userProfile?.displayName || user?.displayName || 'ICDD';
            const { token } = await issueClientAccessToken(order, validityDays, issuer);
            const url = `${window.location.origin}/musala/client?order=${encodeURIComponent(order.orderCode)}`;
            return { token, url };
          }}
          onRevokeClientToken={revokeClientAccessToken}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* TAB · CAISSE & DEVISES                                              */}
      {/* =================================================================== */}
      {tab === 'cash' && (
        <PMCashRegisterTab
          entries={cashEntries}
          config={cashConfig}
          loading={cashLoading}
          error={cashError}
          orders={orders}
          projects={projects}
          onAddEntry={addCashEntry}
          onDeleteEntry={(entry) =>
            new Promise<void>((resolve) => {
              setConfirmDelete({
                title: 'Supprimer le mouvement de caisse',
                itemName: `${entry.entryCode} — ${entry.amount} ${entry.currency}`,
                message: 'Ce mouvement sera retiré définitivement du journal de caisse.',
                severity: 'danger',
                action: async () => {
                  await deleteCashEntry(entry);
                  onNotify(`Mouvement ${entry.entryCode} supprimé.`);
                  resolve();
                },
              });
            })
          }
          onSaveConfig={saveCashConfig}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 1 · À TRAITER (UNIFIED PRIORITY INBOX)                          */}
      {/* =================================================================== */}
      {tab === 'dashboard' && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `Tout voir (${inboxTotalCount})` },
                { id: 'deletions', label: `Suppressions (${deletionPendingOrders.length})` },
                { id: 'conversions', label: `Conversions D2 (${convertibleOrders.length})` },
                { id: 'team_requests', label: `Demandes équipes (${pendingTeamRequestsCount})` },
                { id: 'reports', label: `Rapports (${kpis.reportsPending})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setInboxFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  inboxFilter === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-400/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {inboxTotalCount === 0 && inboxFilter === 'all' && (
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5" />}
              title="Aucune action urgente en attente"
              description="Toutes les conversions D2, demandes de suppression, escalades d’équipes et rapports sont à jour."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('projects')}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                  >
                    Voir les projets
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('constats')}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-bold cursor-pointer"
                  >
                    Constats D1
                  </button>
                </div>
              }
            />
          )}

          {/* DELETION REQUESTS FROM COMMERCIAL */}
          {(inboxFilter === 'all' || inboxFilter === 'deletions') &&
            (deletionPendingOrders.length > 0 || inboxFilter === 'deletions') && (
              <SectionCard
                kicker="Autorisation PM requise"
                title={`Demandes de suppression commerciale (${deletionPendingOrders.length})`}
                subtitle="Le Responsable Commercial ne peut supprimer une commande qu’après votre accord explicite."
                accent="indigo"
              >
                {deletionPendingOrders.length === 0 ? (
                  <p className="text-slate-400">Aucune demande de suppression en attente.</p>
                ) : (
                  <div className="divide-y divide-white/10 -mx-2">
                    {deletionPendingOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="px-2 py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[#00D7FF] font-bold">{ord.orderCode}</span>
                            <span className="font-display font-bold text-white">{ord.clientName}</span>
                            <StatusBadge tone="warning">Accord PM requis</StatusBadge>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Demandée par{' '}
                            <strong className="text-slate-200">
                              {ord.deletionRequestedByName || ord.ownerName || 'Commercial'}
                            </strong>
                            {ord.siteLocation ? ` · ${ord.siteLocation}` : ''}
                            {ord.deletionReason ? ` — « ${ord.deletionReason} »` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDeletionReviewOrder(ord);
                            setDeletionDecisionNote('');
                          }}
                          className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Examiner &amp; Décider
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            )}

          {/* TEAM LEAD REQUESTS */}
          {(inboxFilter === 'all' || inboxFilter === 'team_requests') &&
            (pendingTeamRequestsCount > 0 || inboxFilter === 'team_requests') && (
              <SectionCard
                kicker="Escalade terrain"
                title={`Demandes des chefs d’équipe (${pendingTeamRequestsCount})`}
                subtitle="Renforts, ressources matérielles ou remplacements demandés sur chantier."
                accent="amber"
              >
                {pendingTeamRequestsCount === 0 ? (
                  <p className="text-slate-400">Aucune demande de chef d’équipe en attente.</p>
                ) : (
                  <div className="divide-y divide-white/10 -mx-2">
                    {teamRequests
                      .filter((r) => r.status === 'pending')
                      .map((req) => (
                        <div
                          key={req.id}
                          className="px-2 py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[#00D7FF] font-bold">
                                {req.projectCode || req.projectId}
                              </span>
                              <span className="font-bold text-white">{req.projectName}</span>
                              <StatusBadge tone="info">
                                {req.type === 'help_resource'
                                  ? 'Aide / ressources'
                                  : req.type === 'add_worker'
                                    ? 'Ajout travailleur'
                                    : 'Remplacement'}
                              </StatusBadge>
                            </div>
                            <div className="text-[11px] text-slate-300">
                              Par {req.requestedByName}
                              {req.teamName ? ` (${req.teamName})` : ''} · {req.reason}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewRequestTarget(req);
                              setReviewRequestNote('');
                            }}
                            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Répondre
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </SectionCard>
            )}

          {/* DECISION D2: CONVERSION COMMANDES -> PROJETS */}
          {(inboxFilter === 'all' || inboxFilter === 'conversions') &&
            (convertibleOrders.length > 0 || inboxFilter === 'conversions') && (
              <SectionCard
                kicker="Décision D2 · Conversion atomique"
                title={`Commandes prêtes ou en attente de conversion (${convertibleOrders.length})`}
                subtitle={
                  settings.orderToProjectRule === 'deposit_required_manual'
                    ? 'Acompte requis + validation PM (ou dérogation motivée si nécessaire).'
                    : 'Validation manuelle par le Project Manager.'
                }
                accent="indigo"
              >
                {convertibleOrders.length === 0 ? (
                  <p className="text-slate-400">Aucune commande en attente de conversion en projet.</p>
                ) : (
                  <div className="divide-y divide-white/10 -mx-2">
                    {convertibleOrders.map((ord) => {
                      const readiness = evaluateOrderConversionReadiness(ord, settings, constats);
                      return (
                        <div
                          key={ord.id}
                          className="px-2 py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[#00D7FF] font-bold">{ord.orderCode}</span>
                              <span className="font-display font-bold text-white">{ord.clientName}</span>
                              <StatusBadge tone={readiness.eligibleWithoutDerogation ? 'success' : 'warning'}>
                                {readiness.eligibleWithoutDerogation ? 'Prête D2' : 'Prérequis / Dérogation'}
                              </StatusBadge>
                            </div>
                            <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>{ord.serviceType} · {ord.siteLocation}</span>
                              <span>·</span>
                              <span className={readiness.constatCompleted ? 'text-emerald-300' : 'text-slate-400'}>
                                Constat {readiness.constatCompleted ? '✓' : '—'}
                              </span>
                              <span className={readiness.quoteAccepted ? 'text-emerald-300' : 'text-slate-400'}>
                                Devis {readiness.quoteAccepted ? '✓' : '—'}
                              </span>
                              <span className={readiness.depositPaid ? 'text-emerald-300' : 'text-amber-300'}>
                                Acompte{' '}
                                {readiness.depositPaid
                                  ? `✓ (${readiness.requiredDepositPercent}%)`
                                  : `${readiness.recordedPaymentTotal}/${readiness.requiredDepositAmount}`}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewOrder(ord);
                              setConversionStep(0);
                            }}
                            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Convertir en projet</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SectionCard>
            )}

          {/* PENDING TECHNICAL REPORTS */}
          {(inboxFilter === 'all' || inboxFilter === 'reports') &&
            (pendingReports.length > 0 || inboxFilter === 'reports') && (
              <SectionCard
                kicker="Validation technique"
                title={`Rapports terrain à valider (${pendingReports.length})`}
                subtitle="Contrôlez les comptes-rendus et photos avant validation finale."
                accent="indigo"
              >
                {pendingReports.length === 0 ? (
                  <p className="text-slate-400">Aucun rapport en attente de validation.</p>
                ) : (
                  <div className="divide-y divide-white/10 -mx-2">
                    {pendingReports.map((rep) => {
                      const isOwn = rep.workerUid === user?.uid && !isPrimaryOwner && !isDG;
                      return (
                        <div
                          key={rep.id}
                          className="px-2 py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-display font-bold text-white">{rep.workerName}</span>
                              <span className="font-mono text-[11px] text-[#00D7FF] tabular-nums">
                                {rep.progressPercentage}%
                              </span>
                              <StatusBadge tone="info">{REPORT_STATUS_LABELS[rep.status]}</StatusBadge>
                            </div>
                            <div className="text-[11px] text-slate-400 line-clamp-1">
                              {rep.projectName || rep.projectId} · {rep.text}
                            </div>
                          </div>
                          {isOwn ? (
                            <StatusBadge tone="neutral">Auto-validation bloquée</StatusBadge>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewReportTarget(rep);
                                setReviewReportNote('');
                              }}
                              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Évaluer
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </SectionCard>
            )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2 · PROJETS (MASTER-DETAIL LAYOUT)                              */}
      {/* =================================================================== */}
      {tab === 'projects' && (
        <div className="space-y-4 text-xs">
          <SearchFilterBar
            value={projectSearch}
            onChange={setProjectSearch}
            placeholder="Rechercher un projet (code ICDD-P, chantier, client, commune)..."
            ariaLabel="Rechercher un projet"
          >
            {(
              [
                { id: 'active', label: `Actifs (${kpis.activeProjects})` },
                { id: 'delayed', label: `En retard (${kpis.delayedProjects})` },
                { id: 'completed', label: `Terminés (${kpis.completedProjects})` },
                { id: 'archived', label: 'Archivés' },
                { id: 'all', label: `Tous (${projects.length})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setProjectFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  projectFilter === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-400/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </SearchFilterBar>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* LEFT: PROJECT LIST */}
            <div className="space-y-2.5">
              {filteredProjects.length === 0 ? (
                <EmptyState
                  icon={<Briefcase className="w-5 h-5" />}
                  title="Aucun projet dans cette vue"
                  description="Créez un nouveau chantier ou convertissez une commande acceptée."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setProjectStep(0);
                        setIsCreateProjectOpen(true);
                      }}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Nouveau Projet
                    </button>
                  }
                />
              ) : (
                filteredProjects.map((p) => {
                  const isSelected = selectedProject?.id === p.id;
                  const meta = PROJECT_STATUS_META[p.status] || { label: p.status, tone: 'neutral' as BadgeTone };
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedProjectId(p.id)}
                      className={`w-full text-left p-4 rounded-[20px] border transition-all cursor-pointer space-y-2 ${
                        isSelected
                          ? 'bg-indigo-600/20 border-indigo-400/55 shadow-[0_10px_28px_rgba(79,70,229,0.22)]'
                          : 'bg-slate-950/75 border-white/12 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#00D7FF] tabular-nums truncate">
                          {p.projectCode || p.id}
                        </span>
                        <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                      </div>
                      <div className="font-display text-sm font-bold text-white truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {p.clientName} · {p.location}
                      </div>
                      <div className="text-[11px] flex items-center gap-1.5 truncate">
                        <UserCheck className={`w-3.5 h-3.5 shrink-0 ${p.mentorName ? 'text-emerald-300' : 'text-amber-300'}`} />
                        <span className={p.mentorName ? 'text-emerald-200 font-semibold' : 'text-amber-200/80'}>
                          {p.mentorName ? `Mentor : ${p.mentorName}` : 'Mentor RDV non assigné'}
                        </span>
                        {p.appointmentDate && (
                          <span className="font-mono text-[#00D7FF] shrink-0">· {p.appointmentDate}</span>
                        )}
                      </div>
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">Avancement</span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {p.progressPercentage}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-[#00D7FF]"
                            style={{ width: `${Math.min(100, Math.max(0, p.progressPercentage || 0))}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* RIGHT: SELECTED PROJECT DETAIL */}
            <div className="lg:col-span-2 space-y-4">
              {!selectedProject ? (
                <EmptyState
                  icon={<Briefcase className="w-5 h-5" />}
                  title="Sélectionnez un chantier"
                  description="Consultez les étapes d’avancement, associez un devis et pilotez les publications client."
                />
              ) : (
                <SectionCard
                  kicker={`Chantier · ${selectedProject.projectCode || selectedProject.id}${
                    selectedProject.sourceOrderCode ? ` · Cmd ${selectedProject.sourceOrderCode}` : ''
                  }`}
                  title={selectedProject.name}
                  subtitle={`${selectedProject.clientName} · ${selectedProject.location} · Chef : ${selectedProject.managerName}`}
                  accent="indigo"
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPortalProject(selectedProject)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>Devis &amp; Client</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingProject(selectedProject)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Modifier</span>
                      </button>
                    </div>
                  }
                >
                  <div className="space-y-5">
                    <dl className="grid grid-cols-2 sm:grid-cols-4 border border-white/10 rounded-2xl bg-white/[0.02] overflow-hidden">
                      <div className="p-3.5 border-b sm:border-b-0 sm:border-r border-white/10">
                        <dt className="text-[10px] font-mono uppercase text-slate-400">Statut</dt>
                        <dd className="font-bold text-white mt-1">
                          {PROJECT_STATUS_META[selectedProject.status]?.label || selectedProject.status}
                        </dd>
                      </div>
                      <div className="p-3.5 border-b sm:border-b-0 sm:border-r border-white/10">
                        <dt className="text-[10px] font-mono uppercase text-slate-400">Avancement</dt>
                        <dd className="font-mono font-extrabold text-[#00D7FF] text-base tabular-nums mt-0.5">
                          {selectedProject.progressPercentage}%
                        </dd>
                      </div>
                      <div className="p-3.5 border-r border-white/10">
                        <dt className="text-[10px] font-mono uppercase text-slate-400">Mentor (RDV)</dt>
                        <dd className={`font-semibold mt-1 truncate ${selectedProject.mentorName ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {selectedProject.mentorName || 'À assigner'}
                        </dd>
                        {selectedProject.appointmentDate && (
                          <div className="font-mono text-[10px] text-[#00D7FF] mt-0.5">
                            {selectedProject.appointmentDate}
                            {selectedProject.appointmentTimeSlot ? ` · ${selectedProject.appointmentTimeSlot}` : ''}
                          </div>
                        )}
                      </div>
                      <div className="p-3.5">
                        <dt className="text-[10px] font-mono uppercase text-slate-400">Échéance</dt>
                        <dd className="font-mono font-semibold text-white tabular-nums mt-1">
                          {selectedProject.targetEndDate}
                        </dd>
                      </div>
                    </dl>

                    {/* STAGES INTERACTIVE LIST */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase font-bold tracking-[0.14em] text-slate-400">
                          Étapes du chantier (cliquer pour basculer l’état interne)
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Publication client gérée dans « Devis &amp; Client »
                        </span>
                      </div>
                      <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10 overflow-hidden">
                        {selectedProject.stages.map((st) => {
                          const stageMeta = STAGE_STATUS_META[st.status] || {
                            label: st.status,
                            tone: 'neutral' as BadgeTone,
                          };
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => handleMarkStageInternalComplete(selectedProject, st.id)}
                              className="w-full px-4 py-3 hover:bg-white/[0.04] flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer min-h-[48px] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-white">
                                  {st.order}. {st.name}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {st.description} · Échéance : {st.dueDate}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <StatusBadge tone={stageMeta.tone}>{stageMeta.label}</StatusBadge>
                                <StatusBadge tone={st.publishedToClient ? 'info' : 'neutral'}>
                                  {st.publishedToClient ? 'Publié client' : 'Interne'}
                                </StatusBadge>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* SECONDARY ACTIONS BAR */}
                    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailProject(selectedProject)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Détail complet (Missions &amp; Rapports)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openMissionModalForProject(selectedProject.id)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#005EA6]/25 hover:bg-[#005EA6]/40 border border-[#00D7FF]/25 text-sky-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Affecter une mission</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            saveProject({
                              ...selectedProject,
                              status: selectedProject.status === 'archived' ? 'in_progress' : 'archived',
                            }).then(() =>
                              onNotify(
                                selectedProject.status === 'archived'
                                  ? 'Projet restauré.'
                                  : 'Projet archivé (historique préservé).'
                              )
                            )
                          }
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-amber-500/20 border border-white/12 text-slate-300 hover:text-amber-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>{selectedProject.status === 'archived' ? 'Restaurer' : 'Archiver'}</span>
                        </button>
                        {isBusinessOperator && (
                          <button
                            type="button"
                            onClick={() => {
                              const linkedMissions = assignments.filter(
                                (a) => a.projectId === selectedProject.id
                              ).length;
                              const linkedTasks = tasks.filter(
                                (t) => t.projectId === selectedProject.id
                              ).length;
                              const linkedReports = reports.filter(
                                (r) => r.projectId === selectedProject.id
                              ).length;
                              if (linkedMissions > 0 || linkedTasks > 0 || linkedReports > 0) {
                                onNotify(
                                  `Suppression bloquée : ${linkedMissions} mission(s), ${linkedTasks} tâche(s) et ${linkedReports} rapport(s) liés. Utilisez « Archiver ».`
                                );
                                return;
                              }
                              setConfirmDelete({
                                title: 'Supprimer définitivement le projet',
                                itemName: `${selectedProject.projectCode || selectedProject.id} — ${selectedProject.name}`,
                                message:
                                  'Aucune donnée liée détectée. Cette suppression efface définitivement le projet dans Firestore.',
                                action: async () => {
                                  await deleteProject(selectedProject.id);
                                  setSelectedProjectId('');
                                  onNotify('Projet supprimé.');
                                },
                              });
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/25 text-rose-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Supprimer</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </SectionCard>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3 · CONSTATS D1 (MASTER-DETAIL + 2-STEP ASSIGNMENT MODAL)       */}
      {/* =================================================================== */}
      {tab === 'constats' && (
        <div className="space-y-4 text-xs">
          <SearchFilterBar
            value={constatSearch}
            onChange={setConstatSearch}
            placeholder="Rechercher un constat (code ICDD-CST, commande, prestation, commune, technicien)..."
            ariaLabel="Rechercher un constat D1"
          >
            {(
              [
                { id: 'to_handle', label: `À traiter (${pendingConstatsCount})` },
                { id: 'assigned', label: 'Planifiés' },
                { id: 'validated', label: 'Validés' },
                { id: 'all', label: `Tous (${constats.length})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setConstatFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  constatFilter === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-400/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </SearchFilterBar>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* LEFT: CONSTATS LIST */}
            <div className="space-y-2.5">
              {filteredConstats.length === 0 ? (
                <EmptyState
                  icon={<CalendarCheck2 className="w-5 h-5" />}
                  title="Aucun constat dans cette vue"
                  description="Les visites terrain proposées par l’Espace Commercial apparaîtront ici."
                />
              ) : (
                filteredConstats.map((cst) => {
                  const isSelected = selectedConstat?.id === cst.id;
                  return (
                    <button
                      key={cst.id}
                      type="button"
                      onClick={() => setSelectedConstatId(cst.id)}
                      className={`w-full text-left p-4 rounded-[20px] border transition-all cursor-pointer space-y-1.5 ${
                        isSelected
                          ? 'bg-indigo-600/20 border-indigo-400/55 shadow-[0_10px_28px_rgba(79,70,229,0.22)]'
                          : 'bg-slate-950/75 border-white/12 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#00D7FF]">
                          {cst.constatCode}
                        </span>
                        <StatusBadge tone={CONSTAT_STATUS_TONES[cst.status]}>
                          {CONSTAT_STATUS_LABELS[cst.status] || cst.status}
                        </StatusBadge>
                      </div>
                      <div className="font-display text-sm font-bold text-white truncate">
                        {cst.serviceType}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        Cmd {cst.orderCode} · {cst.siteLocation}
                      </div>
                      <div className="text-[11px] text-slate-300 pt-1 border-t border-white/10 flex items-center justify-between gap-2">
                        <span>{cst.dayLabel} {cst.proposedDate} · {cst.timeSlot}</span>
                        {cst.assignedWorkerName && (
                          <span className="text-sky-300 font-semibold truncate">{cst.assignedWorkerName}</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* RIGHT: SELECTED CONSTAT DETAIL */}
            <div className="lg:col-span-2">
              {!selectedConstat ? (
                <EmptyState
                  icon={<CalendarCheck2 className="w-5 h-5" />}
                  title="Sélectionnez un constat"
                  description="Affectez un technicien optimal grâce au matching automatique ou validez le compte-rendu terrain."
                />
              ) : (
                <SectionCard
                  kicker={`Constat D1 · ${selectedConstat.constatCode}`}
                  title={`${selectedConstat.serviceType} — ${selectedConstat.siteLocation}`}
                  subtitle={`Commande ${selectedConstat.orderCode} · Proposé par ${selectedConstat.proposedByName}`}
                  accent="indigo"
                  action={
                    <StatusBadge tone={CONSTAT_STATUS_TONES[selectedConstat.status]}>
                      {CONSTAT_STATUS_LABELS[selectedConstat.status] || selectedConstat.status}
                    </StatusBadge>
                  }
                >
                  <div className="space-y-4">
                    <dl className="grid grid-cols-1 sm:grid-cols-2 border border-white/10 rounded-2xl bg-white/[0.02] overflow-hidden">
                      <div className="p-3.5 border-b sm:border-r border-white/10">
                        <dt className="text-[10px] font-mono uppercase text-slate-400">Créneau demandé</dt>
                        <dd className="font-semibold text-white mt-1">
                          {selectedConstat.dayLabel} {selectedConstat.proposedDate} · {selectedConstat.timeSlot}
                        </dd>
                      </div>
                      <div className="p-3.5 border-b border-white/10">
                        <dt className="text-[10px] font-mono uppercase text-slate-400">Technicien affecté</dt>
                        <dd className="font-semibold text-white mt-1">
                          {selectedConstat.assignedWorkerName
                            ? `${selectedConstat.assignedWorkerName} (${selectedConstat.assignedWorkerProfessionalId || ''})`
                            : 'Aucun technicien affecté'}
                        </dd>
                      </div>
                      <div className="p-3.5 sm:col-span-2">
                        <dt className="text-[10px] font-mono uppercase text-slate-400">Brief technique</dt>
                        <dd className="text-slate-200 leading-relaxed mt-1">
                          {selectedConstat.technicalBrief}
                        </dd>
                      </div>
                    </dl>

                    {(selectedConstat.measurements || selectedConstat.observations) && (
                      <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-400/25 space-y-1.5 text-emerald-100">
                        <div className="font-mono text-[10px] uppercase font-bold text-emerald-300">
                          Compte-rendu terrain soumis
                        </div>
                        {selectedConstat.measurements && (
                          <div>
                            <strong>Mesures :</strong> {selectedConstat.measurements}
                          </div>
                        )}
                        {selectedConstat.observations && (
                          <div>
                            <strong>Observations :</strong> {selectedConstat.observations}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                      {selectedConstat.status !== 'validated' && selectedConstat.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => openAssignConstatModal(selectedConstat)}
                          className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>
                            {selectedConstat.assignedWorkerId
                              ? 'Réaffecter le technicien'
                              : 'Choisir & Affecter un technicien'}
                          </span>
                        </button>
                      )}
                      {selectedConstat.status === 'completed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setValidateConstatTarget(selectedConstat);
                            setValidateConstatNote('');
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          <span>Valider le constat D1</span>
                        </button>
                      )}
                    </div>
                  </div>
                </SectionCard>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4 · MISSIONS & AFFECTATIONS                                     */}
      {/* =================================================================== */}
      {tab === 'missions' && (
        <div className="space-y-4 text-xs">
          <SearchFilterBar
            value={missionSearch}
            onChange={setMissionSearch}
            placeholder="Rechercher une mission (code ICDD-M, titre, projet, travailleur)..."
            ariaLabel="Rechercher une mission"
          >
            {(
              [
                { id: 'active', label: 'Actives' },
                { id: 'to_validate', label: `À valider (${kpis.missionsToValidate})` },
                { id: 'done', label: 'Validées / Clôturées' },
                { id: 'all', label: `Toutes (${assignments.length})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setMissionFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  missionFilter === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-400/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => openMissionModalForProject(selectedProject?.id)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Nouvelle Mission
            </button>
          </SearchFilterBar>

          <SectionCard accent="indigo">
            {filteredMissions.length === 0 ? (
              <EmptyState
                icon={<Compass className="w-5 h-5" />}
                title="Aucune mission dans cette vue"
                description="Créez une mission pour affecter un travailleur optimal sur un chantier."
                action={
                  <button
                    type="button"
                    onClick={() => openMissionModalForProject()}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Créer une mission
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-white/10 -mx-2">
                {filteredMissions.map((a) => {
                  const linkedWorker = workers.find((w) => w.id === a.workerId);
                  return (
                    <div
                      key={a.id}
                      className="px-2 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[#00D7FF] font-bold">{a.missionCode}</span>
                          <span className="font-display font-bold text-white">{a.title}</span>
                          <StatusBadge tone={a.status === 'validated' || a.status === 'closed' ? 'success' : 'info'}>
                            {MISSION_STATUS_LABELS[a.status]}
                          </StatusBadge>
                          {typeof a.matchingScore === 'number' && (
                            <span className="font-mono text-[10px] text-slate-400">
                              · {a.matchingScore} pts
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 text-[11px]">
                          {a.projectName} · <strong className="text-white">{a.workerName}</strong> (
                          {a.workerProfessionalId})
                          {a.temporaryTeamName ? ` · Équipe ${a.temporaryTeamName}` : ''} · Échéance :{' '}
                          {a.dueDate}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingMission(a)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-sky-500/25 text-slate-200 hover:text-sky-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Modifier</span>
                        </button>
                        {a.status !== 'validated' && a.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateAssignmentStatus(a.id, 'validated', linkedWorker).then(() =>
                                onNotify(
                                  `Mission ${a.missionCode} validée (éligible à l’évaluation client AFTER_MISSION).`
                                )
                              )
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer whitespace-nowrap"
                          >
                            Valider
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

      {/* =================================================================== */}
      {/* TAB 5 · ÉQUIPES & DEMANDES                                          */}
      {/* =================================================================== */}
      {tab === 'teams' && (
        <div className="space-y-4 text-xs">
          <SearchFilterBar
            value={teamSearch}
            onChange={setTeamSearch}
            placeholder="Rechercher une équipe (code ICDD-T, nom, métier, chef)..."
            ariaLabel="Rechercher une équipe"
          >
            {(
              [
                { id: 'active', label: 'Actives' },
                { id: 'requests', label: `Demandes (${pendingTeamRequestsCount})` },
                { id: 'permanent', label: 'Permanentes' },
                { id: 'temporary', label: 'Temporaires' },
                { id: 'archived', label: 'Archivées' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTeamFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  teamFilter === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-400/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setTeamStep(0);
                setIsCreateTeamOpen(true);
              }}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Nouvelle Équipe
            </button>
          </SearchFilterBar>

          {unlinkedWorkerUsers.length > 0 && (
            <AlertBanner
              tone="success"
              action={
                <button
                  type="button"
                  onClick={() => setTab('workers')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-100 font-bold cursor-pointer whitespace-nowrap"
                >
                  Activer les comptes
                </button>
              }
            >
              <strong>{unlinkedWorkerUsers.length} compte(s) Travailleur</strong> prêt(s) à être ajoutés dans une équipe.
            </AlertBanner>
          )}

          {(teamFilter === 'requests' || (teamFilter === 'active' && pendingTeamRequestsCount > 0)) &&
            teamRequests.length > 0 && (
              <SectionCard
                kicker="Escalade terrain"
                title={`Demandes des chefs d’équipe (${teamRequests.length})`}
                accent="amber"
              >
                <div className="divide-y divide-white/10 -mx-2">
                  {teamRequests.map((req) => (
                    <div
                      key={req.id}
                      className="px-2 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[#00D7FF] font-bold">
                            {req.projectCode || req.projectId}
                          </span>
                          <span className="font-bold text-white">{req.projectName}</span>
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
                        <p className="text-slate-300">
                          {req.requestedByName}
                          {req.teamName ? ` (${req.teamName})` : ''} · {req.reason}
                        </p>
                      </div>
                      {req.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewRequestTarget(req);
                            setReviewRequestNote('');
                          }}
                          className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer whitespace-nowrap"
                        >
                          Répondre
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}

          {teamFilter !== 'requests' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTeams.map((t) => {
                const memberNames = (t.memberIds || [])
                  .map((mid) => workers.find((w) => w.id === mid)?.fullName || mid)
                  .filter(Boolean);
                return (
                  <SectionCard
                    key={t.id}
                    accent="indigo"
                    className={t.status === 'archived' ? 'opacity-65' : ''}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[#00D7FF] font-bold">
                          {t.teamCode || t.id}
                        </span>
                        <StatusBadge tone={t.type === 'temporary' ? 'warning' : 'success'}>
                          {t.type === 'temporary' ? 'Temporaire' : 'Permanente'}
                        </StatusBadge>
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-extrabold text-white">{t.name}</h3>
                        <p className="text-slate-400 mt-0.5">
                          {t.department} · Chef : <span className="text-slate-200">{t.leadName}</span>
                        </p>
                      </div>
                      <div className="text-[11px] text-slate-400 pt-2 border-t border-white/10 space-y-1">
                        <div>
                          Membres :{' '}
                          <strong className="font-mono text-[#00D7FF] tabular-nums">
                            {t.memberIds?.length || 0}
                          </strong>
                        </div>
                        {memberNames.length > 0 && (
                          <div className="text-slate-300 truncate" title={memberNames.join(', ')}>
                            {memberNames.join(', ')}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingTeam(t)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/30 text-indigo-100 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Gérer membres</span>
                        </button>
                        <div className="flex items-center gap-1">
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
                            className="min-h-[38px] min-w-[38px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-amber-500/20 text-slate-300 flex items-center justify-center cursor-pointer"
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
                                  onNotify(
                                    'Suppression bloquée : équipe avec membres ou missions liées. Utilisez « Archiver ».'
                                  );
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
                              className="min-h-[38px] min-w-[38px] p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                              title="Supprimer (si vide)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </SectionCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 6 · TRAVAILLEURS (DIRECTORY & ACTIVATION)                       */}
      {/* =================================================================== */}
      {tab === 'workers' && (
        <div className="space-y-4 text-xs">
          {unlinkedWorkerUsers.length > 0 && (
            <SectionCard
              kicker="Activation rapide"
              title={`Comptes Travailleurs en attente d’activation (${unlinkedWorkerUsers.length})`}
              accent="emerald"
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
                        Assistant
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
                              onNotify(
                                `Travailleur ${pw.professionalId} (${pw.fullName}) activé et prêt à être affecté.`
                              )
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

          <SearchFilterBar
            value={workerSearch}
            onChange={setWorkerSearch}
            placeholder="Rechercher un travailleur (ID ICDD-W, nom, métier, spécialité, équipe)..."
            ariaLabel="Rechercher un travailleur"
          >
            {(
              [
                { id: 'all', label: `Tous (${workers.length})` },
                { id: 'available', label: `Disponibles (${kpis.workersAvailable})` },
                { id: 'busy', label: 'Occupés' },
                { id: 'inactive', label: 'Congé / Inactifs' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setWorkerFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  workerFilter === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-400/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setWorkerStep(0);
                setIsCreateWorkerOpen(true);
              }}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Nouveau Travailleur
            </button>
          </SearchFilterBar>

          {filteredWorkers.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="Aucun travailleur trouvé"
              description="Ajustez votre filtre ou créez une nouvelle fiche travailleur."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredWorkers.map((w) => {
                const availKey = w.availability || 'available';
                return (
                  <SectionCard key={w.id} accent="indigo">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[#00D7FF] font-bold">
                          {w.professionalId || w.id}
                        </span>
                        <StatusBadge
                          tone={
                            availKey === 'available'
                              ? 'success'
                              : availKey === 'busy'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {WORKER_AVAILABILITY_LABELS[availKey]}
                        </StatusBadge>
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-extrabold text-white text-sm">
                            {w.fullName}
                          </span>
                          {isTestWorkerRecord(w) && <StatusBadge tone="warning">Test</StatusBadge>}
                        </div>
                        <div className="text-slate-300 mt-0.5">
                          {w.primaryTradeCode ? `[${w.primaryTradeCode}] ` : ''}
                          {w.primaryTradeName || w.functionTitle} · {w.specialty}
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-400 space-y-1 pt-2 border-t border-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-mono text-slate-200 tabular-nums">
                            <Phone className="w-3 h-3 text-slate-400" /> {w.phone}
                          </span>
                          <span className="font-mono text-emerald-300 font-semibold tabular-nums">
                            {(w.verifiedSkills || []).length} comp. validée(s)
                          </span>
                        </div>
                        <div className="truncate">
                          Équipe : <span className="text-slate-200">{w.primaryTeamName || 'Non rattaché'}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailWorker(w)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Profil</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingWorker(w)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/30 text-indigo-100 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Modifier</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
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
                                .catch((err) =>
                                  onNotify(err instanceof Error ? err.message : 'Erreur statut.')
                                )
                            }
                            className="min-h-[38px] min-w-[38px] p-1.5 rounded-xl bg-white/[0.05] hover:bg-amber-500/20 text-slate-300 flex items-center justify-center cursor-pointer"
                            title={w.status === 'inactive' ? 'Réactiver' : 'Désactiver / Archiver'}
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          {isBusinessOperator && (
                            <button
                              type="button"
                              onClick={() => {
                                const linkedMissions = assignments.filter(
                                  (a) => a.workerId === w.id
                                ).length;
                                const linkedReviews = reviews.filter(
                                  (r) => r.workerId === w.id
                                ).length;
                                if (linkedMissions > 0 || linkedReviews > 0) {
                                  onNotify(
                                    `Suppression bloquée : ${linkedMissions} mission(s) et ${linkedReviews} évaluation(s) liées. Utilisez « Désactiver / Archiver ».`
                                  );
                                  return;
                                }
                                setConfirmDelete({
                                  title: 'Supprimer définitivement le travailleur',
                                  itemName: `${w.professionalId || w.id} — ${w.fullName}`,
                                  message:
                                    'Aucune mission ni évaluation liée. Cette suppression efface définitivement la fiche dans Firestore.',
                                  action: async () => {
                                    await deleteWorker(w.id);
                                    onNotify('Travailleur supprimé.');
                                  },
                                });
                              }}
                              className="min-h-[38px] min-w-[38px] p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                              title="Supprimer (bloqué si dépendances)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </SectionCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 7 · RAPPORTS TECHNIQUES                                         */}
      {/* =================================================================== */}
      {tab === 'reports' && (
        <div className="space-y-4 text-xs">
          <SearchFilterBar
            value={reportSearch}
            onChange={setReportSearch}
            placeholder="Rechercher un rapport (travailleur, projet, contenu)..."
            ariaLabel="Rechercher un rapport"
          >
            {(
              [
                { id: 'pending', label: `À valider (${kpis.reportsPending})` },
                { id: 'approved', label: 'Validés' },
                { id: 'rejected', label: 'À corriger / Refusés' },
                { id: 'all', label: `Tous (${reports.length})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setReportFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  reportFilter === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-400/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </SearchFilterBar>

          <SectionCard
            kicker="Contrôle qualité PM"
            title="Validation technique des rapports"
            subtitle="Validation finale par le Project Manager (distincte de la vérification Team Lead)."
            accent="indigo"
          >
            {filteredReports.length === 0 ? (
              <EmptyState
                icon={<FileCheck2 className="w-5 h-5" />}
                title="Aucun rapport dans cette vue"
                description="Les rapports terrain soumis par les travailleurs apparaîtront ici."
              />
            ) : (
              <div className="divide-y divide-white/10 -mx-2">
                {filteredReports.map((rep) => {
                  const isOwn = rep.workerUid === user?.uid && !isPrimaryOwner && !isDG;
                  return (
                    <div key={rep.id} className="px-2 py-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-display font-bold text-white">{rep.workerName}</span>
                          <span className="text-slate-400 ml-2 font-mono tabular-nums">
                            · {rep.projectName || rep.projectId} · {rep.progressPercentage}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge
                            tone={
                              rep.status === 'approved'
                                ? 'success'
                                : rep.status === 'rejected'
                                  ? 'danger'
                                  : 'info'
                            }
                          >
                            {REPORT_STATUS_LABELS[rep.status]}
                          </StatusBadge>
                          {rep.status !== 'approved' && !isOwn && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewReportTarget(rep);
                                setReviewReportNote('');
                              }}
                              className="min-h-[38px] px-3.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer whitespace-nowrap"
                            >
                              Évaluer &amp; Décider
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-slate-200 leading-relaxed">{rep.text}</p>
                      {rep.issuesReported && (
                        <AlertBanner tone="danger">Difficultés : {rep.issuesReported}</AlertBanner>
                      )}
                      {rep.verifierName && (
                        <div className="text-[11px] text-emerald-300">
                          Vérifié par Team Lead : <strong>{rep.verifierName}</strong>
                          {rep.verificationNotes ? ` — « ${rep.verificationNotes} »` : ''}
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

      {/* =================================================================== */}
      {/* FOCUSED DECISION MODALS (D1, D2, DELETION, REQUESTS, REPORTS)       */}
      {/* =================================================================== */}

      {/* MODAL: 2-STEP CONSTAT D1 TECHNICIAN ASSIGNMENT */}
      {assignConstatTarget && (
        <ModalShell
          kicker={`Décision D1 · ${assignConstatTarget.constatCode}`}
          title="Affecter un technicien au constat"
          subtitle={`${assignConstatTarget.dayLabel} ${assignConstatTarget.proposedDate} · ${assignConstatTarget.timeSlot} · ${assignConstatTarget.siteLocation}`}
          onClose={() => setAssignConstatTarget(null)}
          maxWidth="2xl"
        >
          <StepFormWizard
            steps={[
              { id: 'worker', label: 'Choix technicien' },
              { id: 'confirm', label: 'Note & Validation' },
            ]}
            currentStep={assignConstatStep}
            onStepChange={setAssignConstatStep}
            canProceed={assignConstatCanProceed}
            validationMessage={assignConstatValidationMessage}
            submitting={assigningConstat}
            submitLabel={
              assignConstatTarget.assignedWorkerId ? 'Confirmer réaffectation' : 'Valider & Affecter'
            }
            onSubmit={handleConfirmAssignConstat}
            onCancel={() => setAssignConstatTarget(null)}
          >
            {assignConstatStep === 0 && (
              <div className="space-y-2.5 text-xs max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
                {assignConstatRanked.length === 0 ? (
                  <AlertBanner tone="warning">
                    Aucun technicien actif lié à un compte utilisateur n’est disponible. Activez un travailleur dans l’onglet Travailleurs.
                  </AlertBanner>
                ) : (
                  assignConstatRanked.map((ev) => {
                    const hardBlocked = !ev.eligible && !ev.canOverrideWithJustification;
                    const selected = assignConstatWorkerId === ev.workerId;
                    return (
                      <button
                        key={ev.workerId}
                        type="button"
                        disabled={hardBlocked}
                        onClick={() => setAssignConstatWorkerId(ev.workerId)}
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all flex flex-wrap items-start justify-between gap-2 ${
                          hardBlocked
                            ? 'bg-slate-950/40 border-white/5 opacity-45 cursor-not-allowed'
                            : selected
                              ? 'bg-indigo-600/25 border-indigo-400/60 cursor-pointer'
                              : 'bg-white/[0.03] border-white/10 hover:border-white/25 cursor-pointer'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[#00D7FF] font-bold">
                              {ev.workerProfessionalId || ev.workerId}
                            </span>
                            <span className="font-display font-bold text-white">{ev.workerName}</span>
                            <span className="text-slate-400">· {ev.functionTitle}</span>
                          </div>
                          <div className="text-[11px] text-slate-300">
                            {ev.justifications.join(' · ') || `${ev.activeMissionCount} mission(s) active(s)`}
                          </div>
                          {!ev.eligible && (
                            <div className="text-[11px] text-amber-300 font-semibold">
                              {ev.blockingReasons.map((b) => b.message).join(' · ')}
                            </div>
                          )}
                        </div>
                        <StatusBadge tone={ev.eligible ? 'success' : 'warning'} mono>
                          ★ {ev.score} pts
                        </StatusBadge>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {assignConstatStep === 1 && assignConstatSelectedEval && (
              <div className="space-y-3 text-xs">
                <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
                  <div className="px-4 py-2.5 flex justify-between gap-2">
                    <dt className="text-slate-400">Technicien choisi</dt>
                    <dd className="font-bold text-white">
                      {assignConstatSelectedEval.workerName} (★ {assignConstatSelectedEval.score} pts)
                    </dd>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between gap-2">
                    <dt className="text-slate-400">Créneau</dt>
                    <dd className="text-slate-200">
                      {assignConstatTarget.dayLabel} {assignConstatTarget.proposedDate} ·{' '}
                      {assignConstatTarget.timeSlot}
                    </dd>
                  </div>
                </dl>

                {!assignConstatSelectedEval.eligible &&
                  assignConstatSelectedEval.canOverrideWithJustification && (
                    <div className="space-y-1.5">
                      <AlertBanner tone="warning">
                        Conflit détecté : {assignConstatSelectedEval.blockingReasons.map((b) => b.message).join(' · ')}
                      </AlertBanner>
                      <label className={ICDD_LABEL_CLASS}>
                        Motif obligatoire de dérogation horaire (≥ 10 caractères) *
                      </label>
                      <input
                        value={assignConstatOverride}
                        onChange={(e) => setAssignConstatOverride(e.target.value)}
                        placeholder="Expliquez pourquoi ce technicien est affecté malgré le conflit..."
                        className={ICDD_INPUT_CLASS}
                      />
                    </div>
                  )}

                <div>
                  <label className={ICDD_LABEL_CLASS}>Note / instruction pour le technicien (optionnel)</label>
                  <textarea
                    rows={2}
                    value={assignConstatReason}
                    onChange={(e) => setAssignConstatReason(e.target.value)}
                    placeholder="Points spécifiques à relever sur place..."
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* MODAL: CONSTAT VALIDATION */}
      {validateConstatTarget && (
        <ModalShell
          kicker={`Validation D1 · ${validateConstatTarget.constatCode}`}
          title="Valider le constat terrain"
          subtitle={`${validateConstatTarget.serviceType} · ${validateConstatTarget.siteLocation}`}
          onClose={() => setValidateConstatTarget(null)}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs">
            {(validateConstatTarget.measurements || validateConstatTarget.observations) && (
              <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-400/25 space-y-1 text-emerald-100">
                <div className="font-bold text-emerald-300">Compte-rendu du technicien</div>
                {validateConstatTarget.measurements && (
                  <div>Mesures : {validateConstatTarget.measurements}</div>
                )}
                {validateConstatTarget.observations && (
                  <div>Observations : {validateConstatTarget.observations}</div>
                )}
              </div>
            )}
            <div>
              <label className={ICDD_LABEL_CLASS}>Note de validation PM (optionnel)</label>
              <textarea
                rows={3}
                value={validateConstatNote}
                onChange={(e) => setValidateConstatNote(e.target.value)}
                placeholder="Ex. Mesures conformes, feu vert pour chiffrage devis définitif..."
                className={ICDD_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setValidateConstatTarget(null)}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] text-slate-300 font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={validatingConstat}
                onClick={handleConfirmValidateConstat}
                className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>{validatingConstat ? 'Validation...' : 'Valider le constat'}</span>
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* MODAL: DELETION AUTHORIZATION REVIEW */}
      {deletionReviewOrder && (
        <ModalShell
          kicker={`Suppression commande · ${deletionReviewOrder.orderCode}`}
          title="Autoriser ou refuser la suppression"
          subtitle={`${deletionReviewOrder.clientName} · ${deletionReviewOrder.serviceType}`}
          onClose={() => setDeletionReviewOrder(null)}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs">
            <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
              <div className="px-4 py-2.5 flex justify-between gap-2">
                <dt className="text-slate-400">Demandé par</dt>
                <dd className="font-bold text-white">
                  {deletionReviewOrder.deletionRequestedByName || deletionReviewOrder.ownerName || 'Commercial'}
                </dd>
              </div>
              <div className="px-4 py-2.5">
                <dt className="text-slate-400 mb-1">Motif indiqué</dt>
                <dd className="text-slate-200">{deletionReviewOrder.deletionReason || 'Aucun motif précisé.'}</dd>
              </div>
            </dl>
            <div>
              <label className={ICDD_LABEL_CLASS}>Note de décision PM (recommandée en cas de refus)</label>
              <textarea
                rows={2}
                value={deletionDecisionNote}
                onChange={(e) => setDeletionDecisionNote(e.target.value)}
                placeholder="Ex. Accordé pour doublon, ou Refusé car constat déjà réalisé..."
                className={ICDD_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={processingDeletionId === deletionReviewOrder.id}
                onClick={async () => {
                  setProcessingDeletionId(deletionReviewOrder.id);
                  try {
                    await authorizeOrderDeletion(deletionReviewOrder, false, deletionDecisionNote);
                    onNotify(`Suppression refusée pour ${deletionReviewOrder.orderCode}.`);
                    setDeletionReviewOrder(null);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Erreur lors du refus.');
                  } finally {
                    setProcessingDeletionId(null);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600/90 hover:bg-rose-600 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>Refuser</span>
              </button>
              <button
                type="button"
                disabled={processingDeletionId === deletionReviewOrder.id}
                onClick={async () => {
                  setProcessingDeletionId(deletionReviewOrder.id);
                  try {
                    await authorizeOrderDeletion(deletionReviewOrder, true, deletionDecisionNote);
                    onNotify(`Suppression autorisée pour ${deletionReviewOrder.orderCode}.`);
                    setDeletionReviewOrder(null);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Erreur lors de l’autorisation.');
                  } finally {
                    setProcessingDeletionId(null);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Autoriser suppression</span>
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* MODAL: TEAM REQUEST REVIEW */}
      {reviewRequestTarget && (
        <ModalShell
          kicker={`Escalade terrain · ${reviewRequestTarget.projectCode || reviewRequestTarget.projectId}`}
          title="Répondre à la demande du chef d’équipe"
          subtitle={`${reviewRequestTarget.projectName} · Par ${reviewRequestTarget.requestedByName}`}
          onClose={() => setReviewRequestTarget(null)}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
              <div className="font-mono text-[10px] uppercase text-slate-400">Motif de la demande</div>
              <p className="text-slate-200 leading-relaxed">{reviewRequestTarget.reason}</p>
              {(reviewRequestTarget.targetWorkerName || reviewRequestTarget.suggestedWorkerName) && (
                <p className="text-[11px] text-[#00D7FF] pt-1">
                  {reviewRequestTarget.targetWorkerName
                    ? `Remplacé : ${reviewRequestTarget.targetWorkerName} · `
                    : ''}
                  {reviewRequestTarget.suggestedWorkerName
                    ? `Candidat proposé : ${reviewRequestTarget.suggestedWorkerName}`
                    : ''}
                </p>
              )}
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Réponse / Consigne PM</label>
              <textarea
                rows={2}
                value={reviewRequestNote}
                onChange={(e) => setReviewRequestNote(e.target.value)}
                placeholder="Ex. Renfort validé pour demain matin..."
                className={ICDD_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={reviewingRequest}
                onClick={async () => {
                  setReviewingRequest(true);
                  try {
                    await reviewTeamRequest(reviewRequestTarget, 'rejected', reviewRequestNote);
                    onNotify('Demande refusée.');
                    setReviewRequestTarget(null);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Erreur refus.');
                  } finally {
                    setReviewingRequest(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600/90 hover:bg-rose-600 text-white font-bold cursor-pointer"
              >
                Refuser
              </button>
              <button
                type="button"
                disabled={reviewingRequest}
                onClick={async () => {
                  setReviewingRequest(true);
                  try {
                    await reviewTeamRequest(reviewRequestTarget, 'approved', reviewRequestNote);
                    onNotify('Demande chef d’équipe approuvée.');
                    setReviewRequestTarget(null);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Erreur approbation.');
                  } finally {
                    setReviewingRequest(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold cursor-pointer"
              >
                Approuver
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* MODAL: REPORT VALIDATION */}
      {reviewReportTarget && (
        <ModalShell
          kicker="Validation technique PM"
          title={`Rapport de ${reviewReportTarget.workerName}`}
          subtitle={`${reviewReportTarget.projectName || reviewReportTarget.projectId} · Avancement ${reviewReportTarget.progressPercentage}%`}
          onClose={() => setReviewReportTarget(null)}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
              <p className="text-slate-200 leading-relaxed">{reviewReportTarget.text}</p>
              {reviewReportTarget.issuesReported && (
                <AlertBanner tone="danger">Difficultés : {reviewReportTarget.issuesReported}</AlertBanner>
              )}
              {reviewReportTarget.verifierName && (
                <div className="text-[11px] text-emerald-300">
                  Vérifié par Team Lead : <strong>{reviewReportTarget.verifierName}</strong>
                  {reviewReportTarget.verificationNotes ? ` — « ${reviewReportTarget.verificationNotes} »` : ''}
                </div>
              )}
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Note de validation technique</label>
              <textarea
                rows={2}
                value={reviewReportNote}
                onChange={(e) => setReviewReportNote(e.target.value)}
                placeholder="Observations qualité, remarques..."
                className={ICDD_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={reviewingReport}
                onClick={async () => {
                  setReviewingReport(true);
                  try {
                    await validateReport(
                      reviewReportTarget,
                      'rejected',
                      userProfile?.displayName || 'PM',
                      reviewReportNote
                    );
                    onNotify('Rapport refusé.');
                    setReviewReportTarget(null);
                  } finally {
                    setReviewingReport(false);
                  }
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" /> Refuser
              </button>
              <button
                type="button"
                disabled={reviewingReport}
                onClick={async () => {
                  setReviewingReport(true);
                  try {
                    await validateReport(
                      reviewReportTarget,
                      'returned_for_correction',
                      userProfile?.displayName || 'PM',
                      reviewReportNote
                    );
                    onNotify('Rapport retourné pour correction.');
                    setReviewReportTarget(null);
                  } finally {
                    setReviewingReport(false);
                  }
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Corriger
              </button>
              <button
                type="button"
                disabled={reviewingReport}
                onClick={async () => {
                  setReviewingReport(true);
                  try {
                    await validateReport(
                      reviewReportTarget,
                      'approved',
                      userProfile?.displayName || 'PM',
                      reviewReportNote
                    );
                    onNotify('Rapport validé techniquement.');
                    setReviewReportTarget(null);
                  } finally {
                    setReviewingReport(false);
                  }
                }}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Valider (PM)
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* =================================================================== */}
      {/* CREATION WIZARDS (3 STEPS EACH)                                     */}
      {/* =================================================================== */}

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
            validationMessage={
              projectStep === 0 && !newProjName.trim()
                ? 'Le nom du chantier est obligatoire.'
                : null
            }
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Mentor du projet (pour le RDV)</label>
                    <select
                      value={newProjMentorKey}
                      onChange={(e) => {
                        setNewProjMentorKey(e.target.value);
                        if (e.target.value) setNewProjMentorCustom('');
                      }}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">— Choisir un mentor —</option>
                      {mentorOptions.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Ou saisir un nom</label>
                    <input
                      placeholder="Nom du mentor..."
                      value={newProjMentorCustom}
                      onChange={(e) => {
                        setNewProjMentorCustom(e.target.value);
                        if (e.target.value) setNewProjMentorKey('');
                      }}
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Date du rendez-vous</label>
                    <input
                      type="date"
                      value={newProjApptDate}
                      onChange={(e) => setNewProjApptDate(e.target.value)}
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Créneau horaire</label>
                    <input
                      placeholder="Ex. 09:00 - 11:00"
                      value={newProjApptSlot}
                      onChange={(e) => setNewProjApptSlot(e.target.value)}
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                </div>
                <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Chantier</dt>
                    <dd className="font-semibold text-white">{newProjName}</dd>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Client · Lieu</dt>
                    <dd className="text-slate-200">
                      {newProjClient || 'Client ICDD'} · {newProjLoc || 'Kinshasa'}
                    </dd>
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
                      (matchedMissionEval.canOverrideWithJustification &&
                        mOverrideReason.trim().length >= 10))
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
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.projectCode || p.id} · {p.name}
                        </option>
                      ))}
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
                          ★{ev.score} · {ev.workerName} (
                          {ev.eligible ? 'Éligible' : ev.blockingReasons[0]?.message})
                        </option>
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Équipe temporaire (optionnel)</label>
                    <select
                      value={mTempTeamId}
                      onChange={(e) => setMTempTeamId(e.target.value)}
                      className={ICDD_SELECT_CLASS}
                    >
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
                        <Sparkles className="w-3 h-3" /> Score {matchedMissionEval.score} pts ·{' '}
                        {matchedMissionEval.workerName}
                      </StatusBadge>
                      <span className="text-slate-300">
                        {matchedMissionEval.justifications.join(' · ') ||
                          `${matchedMissionEval.activeMissionCount} mission(s) active(s)`}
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
                  <input
                    type="date"
                    value={mDue}
                    onChange={(e) => setMDue(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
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
              teamStep === 0 ? Boolean(tName.trim()) : teamStep === 1 ? Boolean(tLeadUid) : true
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
                  <select
                    value={tType}
                    onChange={(e) => setTType(e.target.value as TeamType)}
                    className={ICDD_SELECT_CLASS}
                  >
                    <option value="permanent">Équipe habituelle (permanente)</option>
                    <option value="temporary">Équipe temporaire (chantier)</option>
                  </select>
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Spécialité / département</label>
                  <input
                    value={tDept}
                    onChange={(e) => setTDept(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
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
                    <select
                      value={tProjectId}
                      onChange={(e) => setTProjectId(e.target.value)}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Aucun projet --</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.projectCode || p.id} · {p.name}
                        </option>
                      ))}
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
                      <option value="">
                        -- Créer sans compte lié ou sélectionner un utilisateur --
                      </option>
                      {unlinkedWorkerUsers.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName}
                          {u.email ? ` (${u.email})` : ''} — Rôle Travailleur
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
                  <input
                    value={wTitle}
                    onChange={(e) => setWTitle(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Spécialité</label>
                  <input
                    value={wSpec}
                    onChange={(e) => setWSpec(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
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
                  <input
                    value={wSecondarySpecs}
                    onChange={(e) => setWSecondarySpecs(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Compétences (virgules)</label>
                  <input
                    value={wSkills}
                    onChange={(e) => setWSkills(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}

            {workerStep === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Téléphone pro</label>
                  <input
                    placeholder="+243 ..."
                    value={wPhone}
                    onChange={(e) => setWPhone(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Email pro</label>
                  <input
                    type="email"
                    placeholder="email@..."
                    value={wEmail}
                    onChange={(e) => setWEmail(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Équipe habituelle (permanente)</label>
                  <select
                    value={wTeamId}
                    onChange={(e) => setWTeamId(e.target.value)}
                    className={ICDD_SELECT_CLASS}
                  >
                    <option value="">-- Non rattaché --</option>
                    {teams
                      .filter((t) => t.type !== 'temporary')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.teamCode} · {t.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* EXTERNAL PM MODALS */}
      {editingProject && (
        <EditProjectModal
          project={editingProject}
          mentorOptions={mentorOptions}
          onSave={async (updated) => {
            await saveProject(updated);
            onNotify(`Projet ${updated.projectCode || updated.name} mis à jour.`);
          }}
          onClose={() => setEditingProject(null)}
        />
      )}

      {portalProject &&
        (() => {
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

      {/* 2-STEP ORDER -> PROJECT CONVERSION MODAL (D2) */}
      {previewOrder &&
        (() => {
          const previewReadiness = evaluateOrderConversionReadiness(previewOrder, settings, constats);
          const previewNeedsDerog = !previewReadiness.eligibleWithoutDerogation;
          const previewAllowDerog = Boolean(derogationOrders[previewOrder.id]);
          const currency = previewOrder.currency || 'USD';
          const canConfirmConversion =
            (!previewNeedsDerog || (canDerogateD2 && previewAllowDerog)) &&
            conversionReason.trim().length >= (previewNeedsDerog ? 10 : 3);
          return (
            <ModalShell
              kicker={`Conversion D2 · ${previewOrder.orderCode}`}
              title="Convertir la commande en projet"
              subtitle={`${previewOrder.clientName} · ${previewOrder.siteLocation}`}
              onClose={() => {
                setPreviewOrder(null);
                setConversionStep(0);
              }}
              maxWidth="xl"
            >
              <StepFormWizard
                steps={[
                  { id: 'review', label: 'Vérification D2' },
                  { id: 'decision', label: 'Décision & Lancement' },
                ]}
                currentStep={conversionStep}
                onStepChange={setConversionStep}
                canProceed={conversionStep === 0 ? true : canConfirmConversion}
                validationMessage={
                  conversionStep === 1 && !canConfirmConversion
                    ? previewNeedsDerog && !canDerogateD2
                      ? 'Dérogation D2 réservée au DG, Propriétaire ou Project Manager.'
                      : previewNeedsDerog && !previewAllowDerog
                        ? 'Cochez la dérogation D2 tracée ci-dessus pour autoriser la conversion.'
                        : 'Saisissez un motif de décision explicite (≥ 10 car. si dérogation).'
                    : null
                }
                submitting={convertingOrderId === previewOrder.id}
                submitLabel="Convertir en projet"
                onSubmit={() => handleConvertOrder(previewOrder)}
                onCancel={() => {
                  setPreviewOrder(null);
                  setConversionStep(0);
                }}
              >
                {conversionStep === 0 && (
                  <div className="space-y-3 text-xs">
                    <dl className="grid grid-cols-1 sm:grid-cols-2 border border-white/10 rounded-2xl bg-white/[0.03] overflow-hidden">
                      <div className="p-3.5 border-b sm:border-b-0 sm:border-r border-white/10">
                        <dt className="text-[10px] font-mono text-slate-400 uppercase">
                          Prestation &amp; Catégorie
                        </dt>
                        <dd className="font-bold text-white mt-0.5">
                          {previewOrder.serviceType} ({previewOrder.category})
                        </dd>
                      </div>
                      <div className="p-3.5">
                        <dt className="text-[10px] font-mono text-slate-400 uppercase">
                          Statut &amp; Référence devis
                        </dt>
                        <dd className="font-bold text-[#00D7FF] mt-0.5">
                          {ORDER_STATUS_LABELS[previewOrder.status]}
                          {previewOrder.quoteReference ? ` · ${previewOrder.quoteReference}` : ''}
                        </dd>
                      </div>
                    </dl>

                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-amber-300 uppercase font-bold">
                          Synthèse financière (lecture seule PM)
                        </span>
                        <StatusBadge tone={previewReadiness.depositPaid ? 'success' : 'warning'}>
                          Seuil {previewReadiness.requiredDepositPercent}% :{' '}
                          {previewReadiness.depositPaid ? 'Atteint' : 'Insuffisant'}
                        </StatusBadge>
                      </div>
                      <dl className="grid grid-cols-2 sm:grid-cols-4 border border-white/10 rounded-xl bg-slate-950/70 overflow-hidden text-[11px]">
                        <div className="p-2.5 border-b sm:border-b-0 border-r border-white/10">
                          <dt className="text-slate-400">Estimatif</dt>
                          <dd className="font-mono font-bold text-white tabular-nums mt-0.5">
                            {previewOrder.estimatedAmount ?? 0} {currency}
                          </dd>
                        </div>
                        <div className="p-2.5 border-b sm:border-b-0 sm:border-r border-white/10">
                          <dt className="text-slate-400">Devis accepté</dt>
                          <dd className="font-mono font-bold text-white tabular-nums mt-0.5">
                            {previewOrder.acceptedAmount ?? 0} {currency}
                          </dd>
                        </div>
                        <div className="p-2.5 border-r border-white/10">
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
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10">
                      <div className="font-mono text-[10px] text-slate-400 uppercase mb-1">
                        Description technique
                      </div>
                      <p className="text-slate-200 leading-relaxed">{previewOrder.description || '—'}</p>
                    </div>
                  </div>
                )}

                {conversionStep === 1 && (
                  <div className="space-y-3 text-xs">
                    {previewNeedsDerog ? (
                      <AlertBanner tone="warning">
                        <div className="space-y-2">
                          <div className="font-bold">Prérequis D2 non atteints :</div>
                          {previewReadiness.blockingReasons.map((reason, idx) => (
                            <div key={idx}>• {reason}</div>
                          ))}
                          {canDerogateD2 && (
                            <label className="flex items-center gap-2 cursor-pointer text-amber-100 font-semibold pt-1">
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
                              <span>Autoriser une dérogation D2 tracée (motif ≥ 10 car. requis)</span>
                            </label>
                          )}
                        </div>
                      </AlertBanner>
                    ) : (
                      <AlertBanner tone="success">
                        Tous les prérequis D2 (constat, devis accepté et acompte) sont validés.
                      </AlertBanner>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/10">
                      <div className="sm:col-span-2 font-mono text-[10px] uppercase font-bold text-emerald-300">
                        Mentor du projet (qui ira au rendez-vous)
                      </div>
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Choisir un mentor</label>
                        <select
                          value={convMentorKey}
                          onChange={(e) => {
                            setConvMentorKey(e.target.value);
                            if (e.target.value) setConvMentorCustom('');
                          }}
                          className={ICDD_SELECT_CLASS}
                        >
                          <option value="">— Assigner plus tard —</option>
                          {mentorOptions.map((m) => (
                            <option key={m.key} value={m.key}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Ou saisir un nom</label>
                        <input
                          value={convMentorCustom}
                          onChange={(e) => {
                            setConvMentorCustom(e.target.value);
                            if (e.target.value) setConvMentorKey('');
                          }}
                          placeholder="Nom du mentor..."
                          className={ICDD_INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Date du rendez-vous</label>
                        <input
                          type="date"
                          value={convApptDate}
                          onChange={(e) => setConvApptDate(e.target.value)}
                          className={ICDD_INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Créneau horaire</label>
                        <input
                          value={convApptSlot}
                          onChange={(e) => setConvApptSlot(e.target.value)}
                          placeholder="Ex. 09:00 - 11:00"
                          className={ICDD_INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={ICDD_LABEL_CLASS}>Motif de la décision de conversion *</label>
                      <textarea
                        rows={2}
                        value={conversionReason}
                        onChange={(e) => setConversionReason(e.target.value)}
                        placeholder="Ex. Validation manuelle Project Manager suite au constat terrain..."
                        className={ICDD_TEXTAREA_CLASS}
                      />
                    </div>
                  </div>
                )}
              </StepFormWizard>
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
