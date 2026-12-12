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
import { ModalShell, StatusBadge, TabStrip } from '../shared/ui';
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
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, canDerogateD2 } = useAuth();
  const { orders, convertOrderToProjectAtomic, updateOrderTermsAsPm } = useMusalaOrders(true);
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

  // New project form
  const [newProjName, setNewProjName] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjLoc, setNewProjLoc] = useState('Kinshasa');
  const [newProjDue, setNewProjDue] = useState(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]);

  // New worker form (Trade + Availability + Secondary specialties + optional linked worker-role user)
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

  // New team form (Model BOTH — real Team Lead UID selector)
  const [tName, setTName] = useState('');
  const [tType, setTType] = useState<TeamType>('permanent');
  const [tDept, setTDept] = useState('Décoration');
  const [tLeadUid, setTLeadUid] = useState('');
  const [tProjectId, setTProjectId] = useState('');

  // New mission assignment form (by professional ID + ranked matching + optional project stage)
  const [mTitle, setMTitle] = useState('');
  const [mProjectId, setMProjectId] = useState('');
  const [mStageId, setMStageId] = useState('');
  const [mWorkerRef, setMWorkerRef] = useState('');
  const [mTempTeamId, setMTempTeamId] = useState('');
  const [mDue, setMDue] = useState(new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0]);
  const [mInstructions, setMInstructions] = useState('');
  const [mOverrideReason, setMOverrideReason] = useState('');

  // Authenticated Team Lead candidates (Business/Op roles ONLY — excludes technical secondary admin)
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

  // Active users with role 'worker' who do not yet have a musala_workers card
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

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newProjName.trim()) return;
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
      onNotify(`Projet ${pCode} créé.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la création du projet.');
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

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wName.trim() && !wLinkedUid) return;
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
      onNotify(`Travailleur ${proId} enregistré et synchronisé.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la création du travailleur.');
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) return;
    const candidate = leadCandidates.find((c) => c.uid === (tLeadUid || user?.uid || ''));
    const check = validateTeamLeadCandidate(candidate);
    if (!check.ok) {
      onNotify('error' in check ? check.error : 'Sélectionnez un chef d’équipe authentifié valide.');
      return;
    }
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
      setEditingTeam({ ...team, id: createdId });
      onNotify(`Équipe ${code} créée — ajoutez maintenant les travailleurs membres.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la création de l’équipe.');
    }
  };

  const handleAssignMission = async (e: React.FormEvent) => {
    e.preventDefault();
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
      onNotify(`Mission ${missionCode} affectée à ${worker.professionalId} (${worker.fullName}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’affectation de la mission.');
    }
  };

  const pendingConstatsCount = constats.filter(
    (c) => c.status === 'proposed' || c.status === 'completed'
  ).length;
  const pendingTeamRequestsCount = teamRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Quick PM Priority Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-indigo-950/25 border border-indigo-400/25 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-slate-200">
          <span className="font-bold text-indigo-300">Priorités d’exécution</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setTab('constats')}
            className="text-slate-200 hover:text-indigo-200 cursor-pointer tabular-nums"
          >
            <strong className="text-white">{pendingConstatsCount}</strong> constat(s) D1 à traiter
          </button>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setTab('teams')}
            className="text-slate-200 hover:text-indigo-200 cursor-pointer tabular-nums"
          >
            <strong className="text-white">{pendingTeamRequestsCount}</strong> demande(s) chef d’équipe
          </button>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setTab('reports')}
            className="text-slate-200 hover:text-indigo-200 cursor-pointer tabular-nums"
          >
            <strong className="text-white">{kpis.reportsPending}</strong> rapport(s) à valider
          </button>
        </div>
        <button
          type="button"
          onClick={() => setTab('projects')}
          className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          Gérer les projets
        </button>
      </div>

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
            {[
              { label: 'Projets actifs', value: kpis.activeProjects },
              { label: 'Projets terminés', value: kpis.completedProjects },
              { label: 'Projets en attente', value: kpis.pendingProjects },
              { label: 'Projets en retard', value: kpis.delayedProjects, warn: kpis.delayedProjects > 0 },
              { label: 'Missions en cours', value: kpis.missionsInProgress },
              { label: 'Missions à valider', value: kpis.missionsToValidate },
              { label: 'Travailleurs dispo.', value: kpis.workersAvailable },
              { label: 'Travailleurs affectés', value: kpis.workersAssigned },
              { label: 'Rapports en attente', value: kpis.reportsPending },
              { label: 'Problèmes signalés', value: kpis.issuesReported, warn: kpis.issuesReported > 0 },
            ].map((k) => (
              <div
                key={k.label}
                className={`p-4 rounded-2xl border ${
                  k.warn
                    ? 'bg-rose-950/50 border-rose-500/40'
                    : 'bg-slate-950/80 border-white/15'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.label}</div>
                <div className="text-2xl font-black text-white mt-1 flex items-center gap-1.5">
                  {k.value}
                  {k.warn && <AlertTriangle className="w-4 h-4 text-rose-400" />}
                </div>
              </div>
            ))}
          </div>

          {pendingTeamRequestsCount > 0 && (
            <div className="p-4 rounded-2xl bg-amber-950/35 border border-amber-500/35 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-100">
                <UserPlus className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  <strong>{pendingTeamRequestsCount} demande(s) de chef d’équipe</strong> en attente (renfort, ressources, ajout ou remplacement de travailleur).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTab('teams')}
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
              >
                Traiter dans Équipes
              </button>
            </div>
          )}

          {/* Manual Order -> Project Conversion (Atomic & Rule-Enforced) */}
          <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-black text-white flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-sky-300" />
                  <span>Conversion manuelle Commande → Projet ({convertibleOrders.length})</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Règle active :{' '}
                  <strong className="text-sky-300">
                    {settings.orderToProjectRule === 'deposit_required_manual'
                      ? 'Acompte requis + validation PM (ou dérogation motivée)'
                      : 'Décision manuelle PM'}
                  </strong>
                </p>
              </div>
              <input
                type="text"
                value={conversionReason}
                onChange={(e) => setConversionReason(e.target.value)}
                placeholder="Motif de la décision de conversion *"
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white text-[11px] sm:w-80"
              />
            </div>
            {convertibleOrders.length === 0 ? (
              <p className="text-slate-400">Aucune commande en attente de conversion.</p>
            ) : (
              <div className="space-y-2.5">
                {convertibleOrders.map((ord) => {
                  const readiness = evaluateOrderConversionReadiness(ord, settings, constats);
                  const needsDerogation = !readiness.eligibleWithoutDerogation;
                  const allowDerog = Boolean(derogationOrders[ord.id]);
                  return (
                    <div
                      key={ord.id}
                      className="p-3.5 rounded-xl bg-slate-900/70 border border-white/10 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-sky-300 font-bold mr-2">{ord.orderCode}</span>
                          <span className="font-bold text-white">{ord.clientName}</span>
                          <span className="text-slate-400 ml-2">
                            • {ord.serviceType} • {ord.siteLocation} • {ORDER_STATUS_LABELS[ord.status]}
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
                            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Détails
                          </button>
                          <button
                            type="button"
                            disabled={
                              convertingOrderId === ord.id || (needsDerogation && !allowDerog)
                            }
                            onClick={() => handleConvertOrder(ord)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold cursor-pointer"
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
          </div>
        </div>
      )}

      {/* DECISION D1: CONSTATS TERRAIN (Ranked Matching & Conflict Guard) */}
      {tab === 'constats' && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-1">
            <h3 className="font-black text-white flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-sky-300" />
              <span>Visites de constat (Décision D1 — Matching & Affectation PM)</span>
            </h3>
            <p className="text-slate-400">
              Classement automatique par métier, compétences validées, disponibilité, charge active et détection des conflits horaires.
            </p>
          </div>

          {constats.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-slate-400">
              Aucun constat proposé pour le moment.
            </div>
          ) : (
            <div className="space-y-3">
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
                    className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sky-300 font-black">{cst.constatCode}</span>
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
                        <div className="font-bold text-white text-sm mt-1">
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

                    <p className="p-3 rounded-xl bg-slate-900/70 border border-white/10 text-slate-200">
                      {cst.technicalBrief}
                    </p>

                    {(cst.measurements || cst.observations) && (
                      <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 space-y-1 text-emerald-100">
                        <div className="font-bold text-emerald-300">Compte-rendu technicien :</div>
                        {cst.measurements && <div>Mesures : {cst.measurements}</div>}
                        {cst.observations && <div>Observations : {cst.observations}</div>}
                      </div>
                    )}

                    {cst.status !== 'validated' && cst.status !== 'cancelled' && (
                      <div className="space-y-2 pt-2 border-t border-white/10">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={selectedWid}
                            onChange={(e) =>
                              setConstatWorkerPick((prev) => ({ ...prev, [cst.id]: e.target.value }))
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white min-w-[260px]"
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
                            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white flex-1 min-w-[180px]"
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
                            className="px-3.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold cursor-pointer"
                          >
                            {cst.assignedWorkerId ? 'Réaffecter technicien' : 'Valider & affecter'}
                          </button>
                        </div>

                        {selectedEval && (
                          <div className="p-2.5 rounded-xl bg-slate-900/70 border border-white/10 space-y-1 text-[11px]">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge tone={selectedEval.eligible ? 'success' : 'warning'}>
                                <Sparkles className="w-3 h-3" /> Score {selectedEval.score} pts
                              </StatusBadge>
                              <span className="text-slate-300">
                                {selectedEval.justifications.join(' • ') || 'Candidat actif'}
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
                                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-amber-500/40 text-white"
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {cst.status === 'completed' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                        <input
                          placeholder="Note de validation technique constat..."
                          value={constatValNote[cst.id] || ''}
                          onChange={(e) =>
                            setConstatValNote((prev) => ({ ...prev, [cst.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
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
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" /> Valider constat
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PROJECTS & STAGES (completed_internal vs published_to_client) */}
      {tab === 'projects' && (
        <div className="space-y-5 text-xs">
          <form onSubmit={handleCreateProject} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input required placeholder="Nom du chantier *" value={newProjName} onChange={(e) => setNewProjName(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Client" value={newProjClient} onChange={(e) => setNewProjClient(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Lieu" value={newProjLoc} onChange={(e) => setNewProjLoc(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input type="date" value={newProjDue} onChange={(e) => setNewProjDue(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="w-4 h-4" /> Créer projet
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => (
              <div key={p.id} className="p-5 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] text-sky-300 font-bold">
                      {p.projectCode || p.id} {p.sourceOrderCode ? `• Cmd ${p.sourceOrderCode}` : ''}
                    </div>
                    <h3 className="text-base font-black text-white">{p.name}</h3>
                    <p className="text-slate-400">{p.clientName} • {p.location}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 font-bold">{p.progressPercentage}%</span>
                    <button
                      type="button"
                      onClick={() => setPortalProject(p)}
                      className="px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                      title="Gérer devis, conditions d’avance & portail client"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Devis & Client</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailProject(p)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
                      title="Voir détail projet"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingProject(p)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 cursor-pointer"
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
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 text-slate-300 hover:text-amber-200 cursor-pointer"
                      title={p.status === 'archived' ? 'Restaurer' : 'Archiver (recommandé)'}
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
                              `Suppression bloquée : ${linkedMissions} mission(s), ${linkedTasks} tâche(s) et ${linkedReports} rapport(s) liés. Utilisez « Archiver » pour préserver l'intégrité.`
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
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                        title="Supprimer (bloqué si dépendances)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Étapes (cliquer pour basculer completed_internal) :</div>
                  {p.stages.map((st) => (
                    <button
                      key={st.id}
                      onClick={() => handleMarkStageInternalComplete(p, st.id)}
                      className="w-full p-2 rounded-lg bg-slate-900/70 hover:bg-slate-900 border border-white/10 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="font-semibold text-white">{st.order}. {st.name}</span>
                      <div className="flex items-center gap-1.5 text-[10px] font-bold">
                        <span className={st.status === 'completed_internal' || st.status === 'completed' ? 'text-emerald-300' : 'text-amber-300'}>
                          {st.status}
                        </span>
                        <span className="text-slate-500">|</span>
                        <span className={st.publishedToClient ? 'text-sky-300' : 'text-slate-400'}>
                          {st.publishedToClient ? 'published_to_client' : 'interne'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MISSIONS & ASSIGNMENTS (by professional ID + Ranked Matching + Temp Team Filter) */}
      {tab === 'missions' && (
        <div className="space-y-5 text-xs">
          <form onSubmit={handleAssignMission} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
            <div className="font-black text-white">Créer une mission & affecter un travailleur (Matching intelligent + ID pro)</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <input required placeholder="Intitulé de la mission *" value={mTitle} onChange={(e) => setMTitle(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <select
                required
                value={mProjectId}
                onChange={(e) => {
                  const pid = e.target.value;
                  setMProjectId(pid);
                  const proj = projects.find((p) => p.id === pid);
                  setMStageId(proj?.activeStageId || proj?.stages?.[0]?.id || '');
                }}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
              >
                <option value="">-- Projet * --</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectCode || p.id} • {p.name}</option>)}
              </select>
              <select
                value={mStageId}
                onChange={(e) => setMStageId(e.target.value)}
                disabled={!mProjectId}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white disabled:opacity-50"
              >
                <option value="">-- Étape (optionnel) --</option>
                {(projects.find((p) => p.id === mProjectId)?.stages || []).map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.order}. {st.name}
                  </option>
                ))}
              </select>
              <input
                required
                list="workers-datalist"
                placeholder="ID pro ou nom (ICDD-W-...) *"
                value={mWorkerRef}
                onChange={(e) => setMWorkerRef(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
              />
              <datalist id="workers-datalist">
                {missionRankedEvaluations.map((ev) => (
                  <option key={ev.workerId} value={ev.workerProfessionalId || ev.workerId}>
                    ★{ev.score} · {ev.workerName} ({ev.eligible ? 'Éligible' : ev.blockingReasons[0]?.message})
                  </option>
                ))}
              </datalist>
              <select value={mTempTeamId} onChange={(e) => setMTempTeamId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
                <option value="">-- Équipe temp. (optionnel) --</option>
                {activeTemporaryTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.teamCode} • {t.name}
                  </option>
                ))}
              </select>
              <input type="date" value={mDue} onChange={(e) => setMDue(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            </div>

            {matchedMissionEval && (
              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-white/10 space-y-1 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={matchedMissionEval.eligible ? 'success' : 'warning'}>
                    <Sparkles className="w-3 h-3" /> Score {matchedMissionEval.score} pts · {matchedMissionEval.workerName}
                  </StatusBadge>
                  <span className="text-slate-300">
                    {matchedMissionEval.justifications.join(' • ') || `${matchedMissionEval.activeMissionCount} mission(s) active(s)`}
                  </span>
                </div>
                {matchedMissionEval.warnings.map((w, i) => (
                  <div key={i} className="text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> {w}
                  </div>
                ))}
                {!matchedMissionEval.eligible && (
                  <div className="space-y-1.5 text-rose-200 pt-1">
                    <div className="font-semibold flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                      {matchedMissionEval.blockingReasons.map((b) => b.message).join(' | ')}
                    </div>
                    {matchedMissionEval.canOverrideWithJustification && (
                      <input
                        placeholder="Motif explicite obligatoire (≥ 10 car.) pour forcer malgré conflit..."
                        value={mOverrideReason}
                        onChange={(e) => setMOverrideReason(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-amber-500/40 text-white"
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <input placeholder="Instructions techniques..." value={mInstructions} onChange={(e) => setMInstructions(e.target.value)} className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold cursor-pointer">Affecter mission</button>
            </div>
          </form>

          <div className="space-y-2">
            {assignments.map((a) => {
              const linkedWorker = workers.find((w) => w.id === a.workerId);
              return (
                <div key={a.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sky-300 font-black">{a.missionCode}</span>
                      <span className="font-bold text-white">{a.title}</span>
                      <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold">{MISSION_STATUS_LABELS[a.status]}</span>
                      {typeof a.matchingScore === 'number' && (
                        <StatusBadge tone="info">Score {a.matchingScore} pts</StatusBadge>
                      )}
                    </div>
                    <div className="text-slate-400 text-[11px] mt-0.5">
                      {a.projectName} • Travailleur : <strong className="text-white">{a.workerName}</strong> ({a.workerProfessionalId})
                      {a.temporaryTeamName ? ` • Équipe temp. : ${a.temporaryTeamName}` : ''} • Échéance : {a.dueDate}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingMission(a)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 cursor-pointer"
                      title="Modifier / Réaffecter la mission"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {a.status !== 'validated' && a.status !== 'closed' && (
                      <button
                        onClick={() =>
                          updateAssignmentStatus(a.id, 'validated', linkedWorker).then(() =>
                            onNotify(`Mission ${a.missionCode} validée (éligible à l’évaluation client AFTER_MISSION).`)
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                      >
                        Valider mission
                      </button>
                    )}
                    {a.status === 'validated' && (
                      <button
                        onClick={() =>
                          updateAssignmentStatus(a.id, 'closed', linkedWorker).then(() =>
                            onNotify(`Mission ${a.missionCode} clôturée.`)
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
                      >
                        Clôturer
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TEAMS (MODEL BOTH + TEAM LEAD REQUESTS) */}
      {tab === 'teams' && (
        <div className="space-y-5 text-xs">
          {teamRequests.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-950/85 border border-amber-400/25 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-black text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-amber-300" />
                  <span>Demandes des chefs d’équipe ({teamRequests.length})</span>
                </div>
                {pendingTeamRequestsCount > 0 && (
                  <StatusBadge tone="warning">{pendingTeamRequestsCount} en attente</StatusBadge>
                )}
              </div>
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {teamRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-3 rounded-xl bg-slate-900/75 border border-white/10 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-sky-300 font-bold mr-2">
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
                      <div className="text-[11px] text-sky-300">
                        {req.targetWorkerName ? `Remplacé : ${req.targetWorkerName} · ` : ''}
                        {req.suggestedWorkerName
                          ? `Candidat proposé : ${req.suggestedWorkerName}${req.suggestedWorkerCode ? ` (${req.suggestedWorkerCode})` : ''}`
                          : ''}
                      </div>
                    )}
                    {req.status === 'pending' ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-white/10">
                        <input
                          value={teamReqNotes[req.id] || ''}
                          onChange={(e) =>
                            setTeamReqNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Réponse / décision du PM..."
                          className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            reviewTeamRequest(req, 'approved', teamReqNotes[req.id] || '')
                              .then(() => onNotify('Demande chef d’équipe approuvée.'))
                              .catch((err) =>
                                onNotify(err instanceof Error ? err.message : 'Erreur approbation.')
                              )
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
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
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                        >
                          Refuser
                        </button>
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
            </div>
          )}

          <form onSubmit={handleCreateTeam} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input required placeholder="Nom de l'équipe *" value={tName} onChange={(e) => setTName(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <select value={tType} onChange={(e) => setTType(e.target.value as TeamType)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
              <option value="permanent">Équipe habituelle (permanente)</option>
              <option value="temporary">Équipe temporaire (chantier)</option>
            </select>
            <input placeholder="Spécialité / département" value={tDept} onChange={(e) => setTDept(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <select
              required
              value={tLeadUid}
              onChange={(e) => setTLeadUid(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
            >
              <option value="">-- Chef d’équipe (UID) * --</option>
              {leadCandidates.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.displayName} — {ROLE_LABELS[c.role] || c.role}
                </option>
              ))}
            </select>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold cursor-pointer">Créer équipe</button>
            {tType === 'temporary' && (
              <select value={tProjectId} onChange={(e) => setTProjectId(e.target.value)} className="sm:col-span-5 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
                <option value="">-- Associer à un projet (optionnel) --</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectCode || p.id} • {p.name}</option>)}
              </select>
            )}
          </form>

          {unlinkedWorkerUsers.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-emerald-950/35 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2">
              <div className="text-emerald-200">
                <strong className="font-bold">{unlinkedWorkerUsers.length} utilisateur(s)</strong> au rôle{' '}
                <span className="font-semibold text-white">Travailleur</span> prêt(s) à être ajoutés dans une équipe via{' '}
                <span className="font-semibold text-emerald-300">« Gérer membres »</span>.
              </div>
              <button
                type="button"
                onClick={() => setTab('workers')}
                className="px-3 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-400/30 text-emerald-100 font-bold cursor-pointer"
              >
                Voir les comptes Travailleurs
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((t) => {
              const memberNames = (t.memberIds || [])
                .map((mid) => workers.find((w) => w.id === mid)?.fullName || mid)
                .filter(Boolean);
              return (
              <div key={t.id} className={`p-4 rounded-2xl bg-slate-950/85 border space-y-2 ${t.status === 'archived' ? 'border-white/5 opacity-70' : 'border-white/15'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sky-300 font-black">{t.teamCode || t.id}</span>
                  <div className="flex items-center gap-1">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${t.type === 'temporary' ? 'bg-amber-500/20 text-amber-200' : 'bg-emerald-500/20 text-emerald-200'}`}>
                      {t.type === 'temporary' ? 'Temporaire' : 'Habituelle'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingTeam(t)}
                      className="px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/30 text-sky-200 font-bold inline-flex items-center gap-1 cursor-pointer"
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
                      className="p-1 rounded bg-white/5 hover:bg-amber-500/20 text-slate-300 cursor-pointer"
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
                        className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                        title="Supprimer (si vide)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <h3 className="text-sm font-black text-white">{t.name}</h3>
                <div className="text-slate-400">Spécialité : <span className="text-white">{t.department}</span></div>
                <div className="text-slate-400">Team Lead : <span className="text-white">{t.leadName}</span></div>
                <div className="text-slate-400 text-[11px] space-y-1">
                  <div>
                    Membres : <strong className="text-sky-300">{t.memberIds?.length || 0}</strong>
                    {t.status === 'archived' && <span className="ml-2 text-amber-300 font-bold">· Archivée</span>}
                  </div>
                  {memberNames.length > 0 && (
                    <div className="text-slate-300 truncate" title={memberNames.join(', ')}>
                      {memberNames.join(', ')}
                    </div>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* WORKERS */}
      {tab === 'workers' && (
        <div className="space-y-5 text-xs">
          {unlinkedWorkerUsers.length > 0 && (
            <div className="p-4 rounded-2xl bg-emerald-950/35 border border-emerald-500/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-black text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-300" />
                  <span>
                    Utilisateurs au rôle « Travailleur » en attente d’activation ({unlinkedWorkerUsers.length})
                  </span>
                </div>
                <StatusBadge tone="success">Comptes enregistrés</StatusBadge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {unlinkedWorkerUsers.map((u) => (
                  <div
                    key={u.uid}
                    className="p-3 rounded-xl bg-slate-950/75 border border-white/10 flex items-center justify-between gap-2"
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
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 font-semibold cursor-pointer"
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
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                      >
                        Activer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleCreateWorker} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 sm:grid-cols-4 gap-2">
            {unlinkedWorkerUsers.length > 0 && (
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
                className="sm:col-span-4 px-3 py-2 rounded-xl bg-emerald-950/40 border border-emerald-500/35 text-emerald-100 font-semibold"
              >
                <option value="">-- Optionnel : sélectionner un compte utilisateur Travailleur à activer --</option>
                {unlinkedWorkerUsers.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName}{u.email ? ` (${u.email})` : ''} — Rôle Travailleur
                  </option>
                ))}
              </select>
            )}
            <input required placeholder="Nom complet *" value={wName} onChange={(e) => setWName(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <select
              value={wTradeId}
              onChange={(e) => {
                const tid = e.target.value;
                setWTradeId(tid);
                const found = activeTrades.find((t) => t.id === tid);
                if (found) setWTitle(found.name);
              }}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
            >
              <option value="">-- Métier principal (référentiel) --</option>
              {activeTrades.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.code}] {t.name}
                </option>
              ))}
            </select>
            <input placeholder="Fonction principale" value={wTitle} onChange={(e) => setWTitle(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Spécialité" value={wSpec} onChange={(e) => setWSpec(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Spécialités secondaires (virgules)" value={wSecondarySpecs} onChange={(e) => setWSecondarySpecs(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <select
              value={wAvailability}
              onChange={(e) => setWAvailability(e.target.value as WorkerAvailability)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
            >
              {Object.entries(WORKER_AVAILABILITY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <input placeholder="Téléphone pro" value={wPhone} onChange={(e) => setWPhone(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input type="email" placeholder="Email pro" value={wEmail} onChange={(e) => setWEmail(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Compétences (virgules)" value={wSkills} onChange={(e) => setWSkills(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white sm:col-span-2" />
            <select value={wTeamId} onChange={(e) => setWTeamId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
              <option value="">-- Équipe habituelle --</option>
              {teams.filter((t) => t.type !== 'temporary').map((t) => <option key={t.id} value={t.id}>{t.teamCode} • {t.name}</option>)}
            </select>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold cursor-pointer">
              {wLinkedUid ? 'Activer & Enregistrer' : 'Enregistrer'}
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workers.map((w) => {
              const availKey = w.availability || 'available';
              return (
                <div key={w.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sky-300 font-black">{w.professionalId || w.id}</span>
                    <div className="flex items-center gap-1">
                      <StatusBadge
                        tone={availKey === 'available' ? 'success' : availKey === 'busy' ? 'warning' : 'danger'}
                      >
                        {WORKER_AVAILABILITY_LABELS[availKey]}
                      </StatusBadge>
                      <button
                        type="button"
                        onClick={() => setDetailWorker(w)}
                        className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
                        title="Profil, missions & avis"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingWorker(w)}
                        className="p-1 rounded bg-white/5 hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 cursor-pointer"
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
                        className="p-1 rounded bg-white/5 hover:bg-amber-500/20 text-slate-300 cursor-pointer"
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
                                `Suppression bloquée : ${linkedMissions} mission(s) et ${linkedReviews} évaluation(s) liées. Utilisez « Désactiver / Archiver » pour préserver l'historique.`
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
                          className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                          title="Supprimer (bloqué si dépendances)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-white text-sm">{w.fullName}</span>
                    {isTestWorkerRecord(w) && (
                      <StatusBadge tone="warning">Compte test</StatusBadge>
                    )}
                  </div>
                  <div className="text-slate-300">
                    {w.primaryTradeCode ? `[${w.primaryTradeCode}] ` : ''}
                    {w.primaryTradeName || w.functionTitle} • {w.specialty}
                  </div>
                  <div className="text-slate-400">
                    Équipe habituelle : <span className="text-white">{w.primaryTeamName || 'Non rattaché'}</span>
                  </div>
                  <div className="text-slate-400 flex flex-wrap justify-between gap-2">
                    <span>Tél : <span className="text-white">{w.phone}</span></span>
                    <span className="text-emerald-300 font-semibold">
                      {(w.verifiedSkills || []).length} comp. validée(s)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PM FINAL TECHNICAL REPORT VALIDATION */}
      {tab === 'reports' && (
        <div className="space-y-3 text-xs">
          <p className="text-slate-400">
            Étape 2 du workflow : validation technique finale par le Project Manager (distincte de la vérification Team Lead).
          </p>
          {reports.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-slate-400">
              Aucun rapport d’activité soumis.
            </div>
          ) : (
            reports.map((rep) => {
              const isOwn = rep.workerUid === user?.uid && !isPrimaryOwner && !isDG;
              return (
                <div key={rep.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">{rep.workerName}</span>
                      <span className="text-slate-400 ml-2">• {rep.projectName || rep.projectId} • {rep.progressPercentage}%</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded bg-sky-500/20 text-sky-200 font-bold text-[10px] uppercase">
                      {REPORT_STATUS_LABELS[rep.status]}
                    </span>
                  </div>
                  <p className="text-slate-200">{rep.text}</p>
                  {rep.issuesReported && (
                    <div className="p-2 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200">
                      Difficultés : {rep.issuesReported}
                    </div>
                  )}
                  {rep.verifierName && (
                    <div className="text-[11px] text-emerald-300">
                      Vérifié par Team Lead : <strong>{rep.verifierName}</strong> {rep.verificationNotes ? `— "${rep.verificationNotes}"` : ''}
                    </div>
                  )}
                  {rep.status !== 'approved' && !isOwn && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                      <input
                        placeholder="Note de validation technique..."
                        value={validationNote[rep.id] || ''}
                        onChange={(e) => setValidationNote({ ...validationNote, [rep.id]: e.target.value })}
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                      />
                      <button
                        onClick={() => validateReport(rep, 'approved', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport validé techniquement.'))}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Valider (PM)
                      </button>
                      <button
                        onClick={() => validateReport(rep, 'returned_for_correction', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport retourné pour correction.'))}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Corriger
                      </button>
                      <button
                        onClick={() => validateReport(rep, 'rejected', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport refusé.'))}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Refuser
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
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
            title={`Détail pré-conversion — ${previewOrder.orderCode}`}
            subtitle={`${previewOrder.clientName} · ${previewOrder.siteLocation}`}
            onClose={() => setPreviewOrder(null)}
            maxWidth="xl"
          >
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                  <div className="text-[10px] text-slate-400 uppercase">Prestation & Catégorie</div>
                  <div className="font-bold text-white mt-0.5">
                    {previewOrder.serviceType} ({previewOrder.category})
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                  <div className="text-[10px] text-slate-400 uppercase">Statut & Référence devis</div>
                  <div className="font-bold text-sky-300 mt-0.5">
                    {ORDER_STATUS_LABELS[previewOrder.status]}{' '}
                    {previewOrder.quoteReference ? `· ${previewOrder.quoteReference}` : ''}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-amber-300 uppercase font-bold">
                    Synthèse financière & prérequis D2 (lecture seule PM)
                  </span>
                  <StatusBadge tone={previewReadiness.depositPaid ? 'success' : 'warning'}>
                    Seuil {previewReadiness.requiredDepositPercent}% :{' '}
                    {previewReadiness.depositPaid ? 'Atteint' : 'Insuffisant'}
                  </StatusBadge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Estimatif</div>
                    <div className="font-bold text-white">
                      {previewOrder.estimatedAmount ?? 0} {currency}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Devis accepté</div>
                    <div className="font-bold text-white">
                      {previewOrder.acceptedAmount ?? 0} {currency}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Acompte requis</div>
                    <div className="font-bold text-amber-300">
                      {previewReadiness.requiredDepositAmount} {currency}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Total encaissé</div>
                    <div className="font-bold text-emerald-300">
                      {previewReadiness.recordedPaymentTotal} {currency}
                    </div>
                  </div>
                </div>
                {Array.isArray(previewOrder.paymentHistory) && previewOrder.paymentHistory.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-white/10 text-[11px] text-slate-300">
                    <div className="text-[10px] text-slate-400 uppercase font-semibold">
                      Paiements enregistrés ({previewOrder.paymentHistory.length})
                    </div>
                    {previewOrder.paymentHistory.map((p) => (
                      <div key={p.id} className="flex flex-wrap justify-between gap-2">
                        <span>
                          {p.date} · {p.method}
                          {p.reference ? ` (${p.reference})` : ''}
                        </span>
                        <span className="font-bold text-emerald-300">
                          {p.amount} {p.currency || currency}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {previewNeedsDerog && (
                  <div className="pt-1 border-t border-white/10 space-y-1 text-[11px] text-amber-200">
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

              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-[10px] text-slate-400 uppercase mb-1">Description technique</div>
                <p className="text-slate-200 leading-relaxed">{previewOrder.description || '—'}</p>
              </div>
              {constats.filter((c) => c.orderId === previewOrder.id).length > 0 && (
                <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10 space-y-1.5">
                  <div className="text-[10px] text-sky-300 uppercase font-bold">Constats terrain liés</div>
                  {constats
                    .filter((c) => c.orderId === previewOrder.id)
                    .map((c) => (
                      <div key={c.id} className="text-slate-300">
                        <span className="font-mono text-sky-300">{c.constatCode}</span> · {c.dayLabel} {c.proposedDate} ·{' '}
                        <strong>{c.status}</strong> {c.measurements ? `— Mesures : ${c.measurements}` : ''}
                      </div>
                    ))}
                </div>
              )}
              <div className="pt-2 border-t border-white/10 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewOrder(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 font-semibold cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={() => handleConvertOrder(previewOrder)}
                  disabled={convertingOrderId === previewOrder.id || (previewNeedsDerog && !previewAllowDerog)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold cursor-pointer"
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
