import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Compass,
  FileSearch,
  History,
  Image as ImageIcon,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Send,
  Shield,
  Star,
  Truck,
  Upload,
  UserPlus,
  Users,
  Briefcase,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { uploadFileToSupabase } from '../../lib/supabase';
import {
  MissionStatus,
  MusalaTask,
  MusalaTeamRequestType,
  TaskStatus,
} from '../../types/musala';
import {
  useMusalaAssignments,
  useMusalaProjects,
  useMusalaReports,
  useMusalaReviews,
  useMusalaTasks,
  useMusalaTeamRequests,
  useMusalaTeams,
  useMusalaWorkers,
} from '../../utils/useMusala';
import {
  MISSION_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  WORKER_AVAILABILITY_LABELS,
} from '../../utils/musalaHelpers';
import {
  BadgeTone,
  EmptyState,
  HorizontalBarRow,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  PaginationBar,
  SearchFilterBar,
  SectionCard,
  StatCard,
  StatusBadge,
  StepFormWizard,
  TabStrip,
} from '../shared/ui';

interface TeamLeadWorkspaceProps {
  onNotify: (msg: string) => void;
}

type TeamLeadTab = 'teams' | 'missions' | 'tasks' | 'verify' | 'history';

const TASK_TONE: Record<TaskStatus, BadgeTone> = {
  pending: 'neutral',
  in_progress: 'info',
  waiting: 'warning',
  blocked: 'danger',
  completed: 'accent',
  pending_validation: 'warning',
  approved: 'success',
  rejected: 'danger',
};

const MISSION_TONE: Record<MissionStatus, BadgeTone> = {
  created: 'neutral',
  assigned: 'info',
  planned: 'info',
  awaiting_start: 'neutral',
  in_progress: 'accent',
  submitted_for_verification: 'warning',
  returned_for_correction: 'danger',
  verified: 'info',
  validated: 'success',
  closed: 'success',
};

const PRIORITY_TONE: Record<MusalaTask['priority'], BadgeTone> = {
  low: 'neutral',
  normal: 'info',
  high: 'warning',
  urgent: 'danger',
};

const HISTORY_PAGE_SIZE = 8;

export const TeamLeadWorkspace: React.FC<TeamLeadWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, isPrimaryOwner, isDG } = useAuth();
  const { projects } = useMusalaProjects(true);
  const { teams } = useMusalaTeams(true);
  const { workers } = useMusalaWorkers(true);
  const { assignments, updateAssignmentStatus } = useMusalaAssignments(true);
  const { tasks, saveTaskWithValidation, updateTaskStatus } = useMusalaTasks(true);
  const { reports, verifyReport, saveReport } = useMusalaReports(true);
  const { reviews, submitInternalReview } = useMusalaReviews(true);
  const { teamRequests, submitTeamRequest } = useMusalaTeamRequests(true);

  const [tab, setTab] = useState<TeamLeadTab>('teams');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [historyPage, setHistoryPage] = useState(1);

  // Task distribution wizard modal
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskStep, setTaskStep] = useState(0);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [projectId, setProjectId] = useState('');
  const [stageId, setStageId] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0]);
  const [priority, setPriority] = useState<MusalaTask['priority']>('normal');
  const [savingTask, setSavingTask] = useState(false);

  // Task blocker reason inline editor
  const [blockingTaskId, setBlockingTaskId] = useState<string | null>(null);
  const [blockerInput, setBlockerInput] = useState('');

  // Verification observation notes
  const [notes, setNotes] = useState<Record<string, string>>({});

  // Team Lead's own field report wizard modal
  const [showOwnReportForm, setShowOwnReportForm] = useState(false);
  const [ownReportStep, setOwnReportStep] = useState(0);
  const [ownMissionId, setOwnMissionId] = useState('');
  const [ownText, setOwnText] = useState('');
  const [ownProgress, setOwnProgress] = useState(50);
  const [ownIssues, setOwnIssues] = useState('');
  const [ownPhotoUrls, setOwnPhotoUrls] = useState<string[]>([]);
  const [ownPhotoInput, setOwnPhotoInput] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);

  // Team Lead -> PM requests wizard (help/resources, add worker, replace worker)
  const [reqStep, setReqStep] = useState(0);
  const [reqType, setReqType] = useState<MusalaTeamRequestType>('help_resource');
  const [reqProjectId, setReqProjectId] = useState('');
  const [reqTeamId, setReqTeamId] = useState('');
  const [reqTargetWorkerId, setReqTargetWorkerId] = useState('');
  const [reqSuggestedWorkerId, setReqSuggestedWorkerId] = useState('');
  const [reqUrgency, setReqUrgency] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [workerSearch, setWorkerSearch] = useState('');

  // Internal teammate evaluation wizard
  const [revStep, setRevStep] = useState(0);
  const [revProjectId, setRevProjectId] = useState('');
  const [revWorkerId, setRevWorkerId] = useState('');
  const [revOverall, setRevOverall] = useState(5);
  const [revQuality, setRevQuality] = useState(5);
  const [revPunctuality, setRevPunctuality] = useState(5);
  const [revTeamwork, setRevTeamwork] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [submittingRev, setSubmittingRev] = useState(false);

  // Strict perimeter scoping on client as defense-in-depth (matches firestore.rules; M9-D2: no technical admin bypass)
  const isFullSupervisor =
    isPrimaryOwner || isDG || userProfile?.role === 'dg' || userProfile?.role === 'project_manager';

  const myTeams = useMemo(
    () => (isFullSupervisor ? teams : teams.filter((t) => t.leadUid === user?.uid)),
    [teams, isFullSupervisor, user?.uid]
  );

  const myAssignments = useMemo(
    () => (isFullSupervisor ? assignments : assignments.filter((a) => a.teamLeadUid === user?.uid)),
    [assignments, isFullSupervisor, user?.uid]
  );

  const myTasks = useMemo(
    () => (isFullSupervisor ? tasks : tasks.filter((t) => t.teamLeadUid === user?.uid)),
    [tasks, isFullSupervisor, user?.uid]
  );

  const myProjects = useMemo(() => {
    if (isFullSupervisor) return projects;
    const ids = new Set<string>();
    myTeams.forEach((t) => {
      if (t.projectId) ids.add(t.projectId);
    });
    myAssignments.forEach((a) => {
      if (a.projectId) ids.add(a.projectId);
    });
    myTasks.forEach((t) => {
      if (t.projectId) ids.add(t.projectId);
    });
    projects.forEach((p) => {
      if (user?.uid && (p.assignedUids || []).includes(user.uid)) ids.add(p.id);
    });
    return projects.filter((p) => ids.has(p.id));
  }, [projects, isFullSupervisor, myTeams, myAssignments, myTasks, user?.uid]);

  const allowedWorkerIds = useMemo(() => {
    const ids = new Set<string>();
    myTeams.forEach((t) => (t.memberIds || []).forEach((id) => ids.add(id)));
    myAssignments.forEach((a) => {
      if (a.workerId) ids.add(a.workerId);
    });
    return ids;
  }, [myTeams, myAssignments]);

  const myWorkers = useMemo(() => {
    if (isFullSupervisor) return workers.filter((w) => w.status === 'active');
    return workers.filter((w) => allowedWorkerIds.has(w.id));
  }, [workers, isFullSupervisor, allowedWorkerIds]);

  const activeDirectoryWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    return workers.filter((w) => {
      if (w.status !== 'active') return false;
      if (!q) return true;
      return (
        w.fullName.toLowerCase().includes(q) ||
        (w.professionalId || '').toLowerCase().includes(q) ||
        (w.primaryTradeName || w.functionTitle || '').toLowerCase().includes(q) ||
        (w.skills || []).some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [workers, workerSearch]);

  const myInternalReviews = useMemo(
    () => reviews.filter((r) => r.reviewType === 'internal'),
    [reviews]
  );

  const myReports = useMemo(
    () =>
      isFullSupervisor
        ? reports
        : reports.filter((r) => r.teamLeadUid === user?.uid || r.workerUid === user?.uid),
    [reports, isFullSupervisor, user?.uid]
  );

  const reportsToVerify = useMemo(
    () => myReports.filter((r) => r.status === 'pending' && r.workerUid !== user?.uid),
    [myReports, user?.uid]
  );

  const reportHistory = useMemo(
    () => myReports.filter((r) => r.status !== 'pending' || r.workerUid === user?.uid),
    [myReports, user?.uid]
  );

  const today = new Date().toISOString().split('T')[0];
  const blockedTasks = myTasks.filter((t) => t.status === 'blocked');
  const overdueTasks = myTasks.filter((t) => t.status !== 'approved' && t.dueDate && t.dueDate < today);
  const completedTasksCount = myTasks.filter((t) => ['completed', 'pending_validation', 'approved'].includes(t.status)).length;
  const taskCompletionPct = myTasks.length > 0 ? Math.round((completedTasksCount / myTasks.length) * 100) : 0;

  const filteredMissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myAssignments.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.missionCode.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        (a.workerName || '').toLowerCase().includes(q) ||
        (a.projectName || '').toLowerCase().includes(q)
      );
    });
  }, [myAssignments, search, statusFilter]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myTasks.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.assigneeName || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
      );
    });
  }, [myTasks, search, statusFilter]);

  const pagedHistory = useMemo(() => {
    const start = (historyPage - 1) * HISTORY_PAGE_SIZE;
    return reportHistory.slice(start, start + HISTORY_PAGE_SIZE);
  }, [reportHistory, historyPage]);

  const selectedTaskProject = useMemo(
    () => projects.find((p) => p.id === projectId),
    [projects, projectId]
  );

  const handleSelectTaskProject = (nextProjId: string) => {
    setProjectId(nextProjId);
    const proj = projects.find((p) => p.id === nextProjId);
    setStageId(proj?.activeStageId || proj?.stages?.[0]?.id || '');
  };

  const openTaskDistributionModal = () => {
    setTaskStep(0);
    setShowTaskModal(true);
  };

  const handleDistributeTask = async () => {
    if (!user || !title.trim() || !projectId || !workerId) return;
    const worker = myWorkers.find((w) => w.id === workerId);
    if (!worker) return;
    const resolvedStageId = stageId || selectedTaskProject?.activeStageId || selectedTaskProject?.stages?.[0]?.id || '';
    setSavingTask(true);
    try {
      await saveTaskWithValidation(
        {
          id: `task_${Date.now()}`,
          title: title.trim(),
          description: instructions.trim() || 'Tâche distribuée par le chef d’équipe',
          ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
          projectId,
          stageId: resolvedStageId,
          assigneeId: worker.id,
          assigneeUid: worker.userId || '',
          assigneeProfessionalId: worker.professionalId,
          assigneeName: worker.fullName,
          teamLeadUid: user.uid,
          priority,
          dueDate,
          status: 'pending',
        },
        selectedTaskProject,
        worker
      );
      setTitle('');
      setInstructions('');
      setTaskStep(0);
      setShowTaskModal(false);
      onNotify(`Tâche distribuée à ${worker.fullName}.`);
    } catch (err) {
      console.error(err);
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la distribution de la tâche.');
    } finally {
      setSavingTask(false);
    }
  };

  const handleUploadOwnPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'team-lead-reports');
      setOwnPhotoUrls((prev) => [...prev, res.url]);
      onNotify(
        res.source === 'supabase'
          ? 'Photo téléversée sur Supabase.'
          : 'Photo ajoutée (mode aperçu local).'
      );
    } catch {
      onNotify('Erreur lors du téléversement de la photo.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmitOwnReport = async () => {
    if (!user || !ownText.trim()) return;
    const mission = myAssignments.find((a) => a.id === ownMissionId);
    const resolvedProjectId = mission?.projectId || projects[0]?.id;
    if (!resolvedProjectId) {
      onNotify('Aucun projet actif rattaché pour ce rapport.');
      return;
    }
    const urls = [...ownPhotoUrls, ...(ownPhotoInput.trim() ? [ownPhotoInput.trim()] : [])];
    setSubmittingReport(true);
    try {
      await saveReport({
        id: `rep_${Date.now()}`,
        projectId: resolvedProjectId,
        projectName: mission?.projectName || projects[0]?.name || 'Chantier ICDD',
        ...(mission?.id ? { missionId: mission.id } : {}),
        ...(mission?.missionCode ? { missionCode: mission.missionCode } : {}),
        workerId: userProfile?.workerId || user.uid,
        workerUid: user.uid,
        workerProfessionalId: '',
        workerName: userProfile?.displayName || user.displayName || 'Chef d’équipe',
        teamLeadUid: user.uid,
        reportDate: today,
        text: ownText.trim(),
        issuesReported: ownIssues.trim(),
        mediaUrls: urls,
        afterMediaUrls: urls,
        progressPercentage: ownProgress,
        status: 'pending',
      });
      setOwnText('');
      setOwnIssues('');
      setOwnPhotoUrls([]);
      setOwnPhotoInput('');
      setOwnReportStep(0);
      setShowOwnReportForm(false);
      onNotify('Rapport chef d’équipe transmis au Project Manager.');
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de l’envoi du rapport.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleTabChange = (next: string) => {
    setTab(next as TeamLeadTab);
    setSearch('');
    setStatusFilter('all');
  };

  const handleSubmitTeamRequest = async () => {
    const proj = myProjects.find((p) => p.id === reqProjectId) || myProjects[0];
    if (!proj) {
      onNotify('Aucun projet actif rattaché à votre équipe.');
      return;
    }
    const team = myTeams.find((t) => t.id === reqTeamId) || null;
    const suggested = workers.find((w) => w.id === reqSuggestedWorkerId) || null;
    const target = myWorkers.find((w) => w.id === reqTargetWorkerId) || null;
    setSubmittingReq(true);
    try {
      await submitTeamRequest({
        type: reqType,
        project: proj,
        team,
        suggestedWorker: suggested,
        targetWorker: target,
        reason: reqReason,
        urgency: reqUrgency,
      });
      setReqReason('');
      setReqSuggestedWorkerId('');
      setReqTargetWorkerId('');
      setReqStep(0);
      onNotify('Demande transmise au Project Manager.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’envoi de la demande.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleSubmitInternalReview = async () => {
    const proj = myProjects.find((p) => p.id === revProjectId) || myProjects[0];
    const worker = myWorkers.find((w) => w.id === revWorkerId);
    if (!proj || !worker) {
      onNotify('Sélectionnez le projet et le travailleur à évaluer.');
      return;
    }
    setSubmittingRev(true);
    try {
      await submitInternalReview({
        projectId: proj.id,
        projectCode: proj.projectCode,
        orderId: proj.sourceOrderId,
        orderCode: proj.sourceOrderCode,
        worker,
        ratings: {
          overall: revOverall,
          quality: revQuality,
          professionalism: revTeamwork,
          punctuality: revPunctuality,
          communication: revTeamwork,
          compliance: revQuality,
        },
        comment: revComment,
      });
      setRevComment('');
      setRevWorkerId('');
      setRevStep(0);
      onNotify(`Évaluation interne enregistrée pour ${worker.fullName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’évaluation.');
    } finally {
      setSubmittingRev(false);
    }
  };

  const resolvedReqProject = myProjects.find((p) => p.id === reqProjectId) || myProjects[0];
  const canProceedReqStep =
    reqStep === 0
      ? Boolean(resolvedReqProject)
      : reqStep === 1
        ? reqType === 'help_resource' ||
          (reqType === 'add_worker' && Boolean(reqSuggestedWorkerId)) ||
          (reqType === 'replace_worker' && Boolean(reqTargetWorkerId) && Boolean(reqSuggestedWorkerId))
        : reqReason.trim().length >= 5 && Boolean(resolvedReqProject);

  const canProceedTaskStep =
    taskStep === 0
      ? Boolean(title.trim() && projectId)
      : taskStep === 1
        ? Boolean(workerId)
        : Boolean(title.trim() && projectId && workerId);

  const canProceedOwnReport =
    ownReportStep === 0
      ? true
      : ownReportStep === 1
        ? ownText.trim().length >= 3
        : ownText.trim().length >= 3;

  const resolvedRevProject = myProjects.find((p) => p.id === revProjectId) || myProjects[0];
  const canProceedRevStep =
    revStep === 0
      ? Boolean(resolvedRevProject && revWorkerId)
      : revStep === 1
        ? true
        : Boolean(resolvedRevProject && revWorkerId && revComment.trim().length >= 2);

  return (
    <div className="space-y-5 text-xs">
      {/* Field-Command Operational Header (Frosted Editorial Surface) */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 rounded-[24px] bg-slate-950/75 backdrop-blur-2xl border border-amber-400/25 shadow-[0_14px_38px_rgba(0,0,0,0.35)]">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-amber-300 inline-flex items-center gap-1.5">
              <Shield className="w-4 h-4" /> Commandement Terrain
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-200 tabular-nums">{myTeams.length} équipe(s)</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-300 tabular-nums">{myProjects.length} projet(s)</span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            Répartissez les tâches, vérifiez les comptes-rendus avant validation PM et sollicitez du renfort en 3 étapes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              handleTabChange('tasks');
              openTaskDistributionModal();
            }}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors shadow-[0_10px_25px_rgba(245,158,11,0.25)]"
          >
            <Plus className="w-4 h-4" />
            <span>Distribuer une tâche</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('verify')}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            Vérifier rapports ({reportsToVerify.length})
          </button>
        </div>
      </div>

      {/* Executive KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          accent="amber"
          label="Missions suivies"
          value={myAssignments.length}
          sub={`${myWorkers.length} travailleur(s) rattaché(s)`}
          icon={<Compass className="w-4 h-4 text-amber-300" />}
          onClick={() => handleTabChange('missions')}
        />
        <StatCard
          accent="amber"
          label="Rapports à vérifier"
          value={reportsToVerify.length}
          sub="Étape 1 avant PM"
          tone={reportsToVerify.length > 0 ? 'info' : 'default'}
          icon={<FileSearch className="w-4 h-4 text-amber-300" />}
          onClick={() => handleTabChange('verify')}
        />
        <StatCard
          accent="amber"
          label="Tâches bloquées"
          value={blockedTasks.length}
          sub={`${taskCompletionPct}% d’avancement global`}
          tone={blockedTasks.length > 0 ? 'warning' : 'success'}
          icon={<AlertTriangle className="w-4 h-4 text-amber-400" />}
          onClick={() => {
            handleTabChange('tasks');
            setStatusFilter('blocked');
          }}
        />
        <StatCard
          accent="amber"
          label="Tâches en retard"
          value={overdueTasks.length}
          sub="Échéance dépassée"
          tone={overdueTasks.length > 0 ? 'danger' : 'default'}
          icon={<CheckSquare className="w-4 h-4 text-rose-400" />}
          onClick={() => handleTabChange('tasks')}
        />
      </div>

      {/* Accessible tab navigation */}
      <TabStrip
        ariaLabel="Sections espace chef d’équipe"
        activeId={tab}
        accent="amber"
        onSelect={handleTabChange}
        items={[
          { id: 'teams', label: 'Équipes & Demandes', icon: Users, badge: myProjects.length || myTeams.length },
          { id: 'missions', label: 'Missions', icon: Compass, badge: myAssignments.length },
          { id: 'tasks', label: 'Tâches', icon: CheckSquare, badge: myTasks.length },
          { id: 'verify', label: 'Rapports & PM', icon: FileSearch, badge: reportsToVerify.length },
          { id: 'history', label: 'Évaluations & Historique', icon: History, badge: myInternalReviews.length + reportHistory.length },
        ]}
      />

      {/* TAB 1: TEAMS, TEAM PROJECTS & PM REQUESTS */}
      {tab === 'teams' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard
              kicker="Périmètre"
              accent="amber"
              title={`Équipes autorisées (${myTeams.length})`}
              subtitle="Permanentes et temporaires"
            >
              {myTeams.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Aucune équipe rattachée"
                  description="Les équipes que vous dirigez apparaîtront ici dès affectation par le Project Manager."
                />
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {myTeams.map((team) => {
                    const members = workers.filter((w) => (team.memberIds || []).includes(w.id));
                    return (
                      <div key={team.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <StatusBadge tone="accent" mono>{team.teamCode}</StatusBadge>
                            <span className="font-bold text-white text-sm truncate">{team.name}</span>
                          </div>
                          <StatusBadge tone={team.type === 'permanent' ? 'info' : 'warning'}>
                            {team.type === 'permanent' ? 'Permanente' : 'Temporaire'}
                          </StatusBadge>
                        </div>
                        <p className="text-slate-400 text-[11px]">
                          {team.department || 'Général'} · <span className="tabular-nums">{members.length}</span> membre(s)
                        </p>
                        {members.length > 0 && (
                          <p className="text-[11px] text-slate-300 leading-relaxed">
                            {members.map((m) => m.fullName).join(' · ')}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>

            <SectionCard
              kicker="Effectifs"
              accent="amber"
              title={`Membres de mon périmètre (${myWorkers.length})`}
              subtitle="Travailleurs affectés à vos équipes ou missions"
            >
              {myWorkers.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Aucun travailleur dans votre périmètre"
                />
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {myWorkers.map((w) => {
                    const activeCount = myTasks.filter((t) => t.assigneeId === w.id && t.status !== 'approved').length;
                    const availability = w.availability || (w.status === 'on_leave' ? 'on_leave' : 'available');
                    const availabilityLabel = WORKER_AVAILABILITY_LABELS[availability] || availability;
                    const availTone: BadgeTone =
                      availability === 'available'
                        ? 'success'
                        : availability === 'busy'
                          ? 'warning'
                          : 'danger';
                    return (
                      <div
                        key={w.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white truncate">{w.fullName}</span>
                            {w.professionalId && (
                              <span className="font-mono text-[10px] text-[#00D7FF]">{w.professionalId}</span>
                            )}
                            <StatusBadge tone={availTone}>{availabilityLabel}</StatusBadge>
                          </div>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {w.primaryTradeCode ? `[${w.primaryTradeCode}] ` : ''}
                            {w.primaryTradeName || w.functionTitle} · {w.primaryTeamName || 'Sans équipe fixe'}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <StatusBadge tone={w.status === 'active' ? 'success' : 'neutral'}>
                            {w.status === 'active' ? 'Actif' : w.status}
                          </StatusBadge>
                          <div className="text-[10px] text-slate-400 tabular-nums">{activeCount} tâche(s)</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {myTasks.length > 0 && (
                <div className="mt-4 pt-4 border-t border-white/[0.08]">
                  <HorizontalBarRow
                    label="Taux d’avancement des tâches de l’équipe"
                    value={taskCompletionPct}
                    max={100}
                    valueSuffix="%"
                    colorClass="bg-[#00D7FF]"
                  />
                </div>
              )}
            </SectionCard>
          </div>

          {/* Projets auxquels l'équipe participe */}
          <SectionCard
            kicker="Chantiers"
            accent="amber"
            title={`Projets suivis par mon équipe (${myProjects.length})`}
            subtitle="Étapes du chantier, informations visibles client et livraisons prévues"
          >
            {myProjects.length === 0 ? (
              <EmptyState
                icon={<Briefcase className="w-5 h-5" />}
                title="Aucun projet rattaché pour le moment"
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {myProjects.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-[20px] bg-white/[0.03] border border-white/10 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[#00D7FF] font-bold text-[11px]">
                          {p.projectCode || p.id}
                        </span>
                        <h4 className="font-display font-bold text-white text-sm truncate">{p.name}</h4>
                        <p className="text-[11px] text-slate-400">
                          {p.clientName} · {p.location} · PM : {p.managerName}
                        </p>
                      </div>
                      <StatusBadge tone="accent" mono>{p.progressPercentage}%</StatusBadge>
                    </div>
                    {p.deliveryInfo && (
                      <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-[11px] text-slate-300 flex items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-[#00D7FF] shrink-0" />
                        <span>
                          Livraison prévue : <strong className="text-white">{p.deliveryInfo.targetDate}</strong> ({p.deliveryInfo.location})
                          {p.deliveryInfo.notes ? ` — ${p.deliveryInfo.notes}` : ''}
                        </span>
                      </div>
                    )}
                    <div className="divide-y divide-white/[0.06]">
                      {p.stages.map((st) => (
                        <div
                          key={st.id}
                          className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="text-slate-200 truncate">
                            {st.order}. {st.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-slate-400">{st.status}</span>
                            {st.publishedToClient && (
                              <StatusBadge tone="info">Visible client</StatusBadge>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* Demandes au PM (3-step wizard) + consultation des travailleurs ICDD */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard
              kicker="Renforts & Besoins"
              accent="amber"
              title="Demander de l’aide ou proposer un travailleur"
              subtitle="Processus guidé en 3 étapes vers votre Project Manager"
            >
              <StepFormWizard
                steps={[
                  { id: 'type', label: 'Type & Projet' },
                  { id: 'target', label: 'Ressource' },
                  { id: 'reason', label: 'Motif & Envoi' },
                ]}
                currentStep={reqStep}
                onStepChange={setReqStep}
                canProceed={canProceedReqStep}
                submitting={submittingReq}
                submitLabel="Envoyer au PM"
                onSubmit={handleSubmitTeamRequest}
                validationMessage={
                  !resolvedReqProject
                    ? 'Aucun projet actif rattaché à votre équipe.'
                    : reqStep === 1 && reqType === 'add_worker' && !reqSuggestedWorkerId
                      ? 'Sélectionnez le candidat ICDD proposé ci-dessous ou via l’annuaire.'
                      : reqStep === 1 && reqType === 'replace_worker' && (!reqTargetWorkerId || !reqSuggestedWorkerId)
                        ? 'Sélectionnez le travailleur à remplacer et le remplaçant proposé.'
                        : null
                }
              >
                {reqStep === 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Nature de la demande *</label>
                      <select
                        value={reqType}
                        onChange={(e) => setReqType(e.target.value as MusalaTeamRequestType)}
                        className={ICDD_SELECT_CLASS}
                      >
                        <option value="help_resource">Demande d’aide / ressources</option>
                        <option value="add_worker">Proposer l’ajout d’un travailleur</option>
                        <option value="replace_worker">Proposer un remplacement</option>
                      </select>
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Projet concerné *</label>
                      <select
                        required
                        value={reqProjectId || myProjects[0]?.id || ''}
                        onChange={(e) => setReqProjectId(e.target.value)}
                        className={ICDD_SELECT_CLASS}
                      >
                        <option value="">-- Projet concerné * --</option>
                        {myProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.projectCode || p.id} · {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Équipe concernée (optionnel)</label>
                      <select
                        value={reqTeamId}
                        onChange={(e) => setReqTeamId(e.target.value)}
                        className={ICDD_SELECT_CLASS}
                      >
                        <option value="">-- Équipe (optionnel) --</option>
                        {myTeams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.teamCode} · {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Niveau d’urgence</label>
                      <select
                        value={reqUrgency}
                        onChange={(e) => setReqUrgency(e.target.value as 'normal' | 'high' | 'urgent')}
                        className={ICDD_SELECT_CLASS}
                      >
                        <option value="normal">Urgence : Normale</option>
                        <option value="high">Urgence : Haute</option>
                        <option value="urgent">Urgence : Critique</option>
                      </select>
                    </div>
                  </div>
                )}

                {reqStep === 1 && (
                  <div className="space-y-3">
                    {reqType === 'help_resource' && (
                      <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 text-xs text-slate-300 leading-relaxed">
                        Demande d’aide matérielle, logistique ou d’appui technique sur{' '}
                        <strong className="text-white">{resolvedReqProject?.name}</strong>. Vous pourrez détailler votre besoin à l’étape suivante.
                      </div>
                    )}

                    {reqType === 'replace_worker' && (
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Travailleur à remplacer *</label>
                        <select
                          required
                          value={reqTargetWorkerId}
                          onChange={(e) => setReqTargetWorkerId(e.target.value)}
                          className={ICDD_SELECT_CLASS}
                        >
                          <option value="">-- Travailleur à remplacer * --</option>
                          {myWorkers.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.professionalId} · {w.fullName}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {(reqType === 'add_worker' || reqType === 'replace_worker') && (
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Candidat ICDD proposé *</label>
                        <select
                          required
                          value={reqSuggestedWorkerId}
                          onChange={(e) => setReqSuggestedWorkerId(e.target.value)}
                          className={ICDD_SELECT_CLASS}
                        >
                          <option value="">-- Candidat ICDD proposé * --</option>
                          {activeDirectoryWorkers.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.professionalId} · {w.fullName} ({w.primaryTradeName || w.functionTitle} —{' '}
                              {WORKER_AVAILABILITY_LABELS[w.availability || 'available']})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {reqStep === 2 && (
                  <div className="space-y-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Motif et précisions terrain *</label>
                      <textarea
                        required
                        minLength={5}
                        rows={3}
                        value={reqReason}
                        onChange={(e) => setReqReason(e.target.value)}
                        placeholder="Expliquez le besoin terrain, absence constatée ou compétence recherchée (min. 5 caractères)..."
                        className={ICDD_TEXTAREA_CLASS}
                      />
                    </div>
                  </div>
                )}
              </StepFormWizard>

              {teamRequests.length > 0 && (
                <div className="mt-5 pt-4 border-t border-white/10 space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                    Mes demandes envoyées ({teamRequests.length})
                  </div>
                  <div className="divide-y divide-white/[0.08]">
                    {teamRequests.map((r) => (
                      <div key={r.id} className="py-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">
                            {r.projectCode || r.projectName} ·{' '}
                            {r.type === 'help_resource'
                              ? 'Aide/ressources'
                              : r.type === 'add_worker'
                                ? 'Ajout'
                                : 'Remplacement'}
                          </span>
                          <StatusBadge
                            tone={
                              r.status === 'approved'
                                ? 'success'
                                : r.status === 'rejected'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {r.status === 'approved'
                              ? 'Approuvée'
                              : r.status === 'rejected'
                                ? 'Refusée'
                                : 'En attente'}
                          </StatusBadge>
                        </div>
                        <p className="text-slate-300 text-[11px]">{r.reason}</p>
                        {r.pmNote && (
                          <p className="text-[#00D7FF] text-[11px]">Réponse PM : {r.pmNote}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </SectionCard>

            {/* Consultation annuaire travailleurs ICDD pour proposition */}
            <SectionCard
              kicker="Annuaire"
              accent="amber"
              title={`Travailleurs ICDD disponibles (${activeDirectoryWorkers.length})`}
              subtitle="Lecture seule pour identifier des renforts à proposer au PM"
            >
              <input
                value={workerSearch}
                onChange={(e) => setWorkerSearch(e.target.value)}
                placeholder="Filtrer par nom, métier ou compétence..."
                className={`${ICDD_INPUT_CLASS} mb-3`}
              />
              <div className="divide-y divide-white/[0.08] max-h-80 overflow-y-auto pr-1 custom-scrollbar">
                {activeDirectoryWorkers.slice(0, 30).map((w) => {
                  const avail = w.availability || 'available';
                  return (
                    <div
                      key={w.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {w.fullName}{' '}
                          <span className="font-mono text-[10px] text-[#00D7FF]">{w.professionalId}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {w.primaryTradeName || w.functionTitle}
                          {(w.verifiedSkills?.length || w.skills?.length)
                            ? ` · ${(w.verifiedSkills?.length ? w.verifiedSkills : w.skills).slice(0, 3).join(', ')}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge
                          tone={avail === 'available' ? 'success' : avail === 'busy' ? 'warning' : 'danger'}
                        >
                          {WORKER_AVAILABILITY_LABELS[avail]}
                        </StatusBadge>
                        <button
                          type="button"
                          onClick={() => {
                            if (reqType === 'help_resource') setReqType('add_worker');
                            setReqSuggestedWorkerId(w.id);
                            setReqStep(1);
                          }}
                          className="min-h-[40px] px-3 rounded-xl bg-[#005EA6]/80 hover:bg-[#0074cc] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Proposer
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* TAB 2: MISSIONS */}
      {tab === 'missions' && (
        <div className="space-y-4">
          <SearchFilterBar
            value={search}
            onChange={setSearch}
            placeholder="Rechercher par code mission, titre, travailleur, projet..."
            ariaLabel="Rechercher une mission"
          >
            <select
              aria-label="Filtrer les missions par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-950/90 border border-white/15 text-xs text-white"
            >
              <option value="all">Tous les statuts</option>
              {Object.entries(MISSION_STATUS_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </SearchFilterBar>

          {filteredMissions.length === 0 ? (
            <EmptyState
              icon={<Compass className="w-5 h-5" />}
              title="Aucune mission trouvée"
              description="Aucune mission de votre périmètre ne correspond aux filtres sélectionnés."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredMissions.map((a) => (
                <div
                  key={a.id}
                  className="p-4 sm:p-5 rounded-[22px] bg-slate-950/75 backdrop-blur-xl border border-white/12 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge tone="accent" mono>{a.missionCode}</StatusBadge>
                      <StatusBadge tone={MISSION_TONE[a.status] || 'neutral'}>
                        {MISSION_STATUS_LABELS[a.status]}
                      </StatusBadge>
                    </div>
                    <h4 className="font-display font-bold text-white text-sm">{a.title}</h4>
                    {(a.instructions || a.description) && (
                      <p className="text-slate-300 leading-relaxed line-clamp-2">
                        {a.instructions || a.description}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400">
                      Travailleur : <strong className="text-slate-200">{a.workerName}</strong> · Projet : {a.projectName}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Début : {a.startDate || '—'} · Échéance : <strong className="text-white">{a.dueDate || '—'}</strong>
                    </p>
                  </div>

                  {!['validated', 'closed'].includes(a.status) && (
                    <div className="flex flex-wrap gap-2 pt-3 border-t border-white/[0.08]">
                      {a.status !== 'in_progress' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateAssignmentStatus(a.id, 'in_progress').then(() =>
                              onNotify(`Mission ${a.missionCode} passée en cours.`)
                            )
                          }
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" /> En cours
                        </button>
                      )}
                      {a.status === 'submitted_for_verification' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              updateAssignmentStatus(a.id, 'verified').then(() =>
                                onNotify(`Mission ${a.missionCode} vérifiée (prête pour validation PM).`)
                              )
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Vérifier
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateAssignmentStatus(a.id, 'returned_for_correction').then(() =>
                                onNotify(`Mission ${a.missionCode} retournée pour correction.`)
                              )
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Retourner
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TASKS */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          <SectionCard
            kicker="Répartition terrain"
            accent="amber"
            title={`Tâches du périmètre (${filteredTasks.length})`}
            subtitle="Affectation directe aux travailleurs de vos équipes"
            action={
              <button
                type="button"
                onClick={openTaskDistributionModal}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Nouvelle tâche</span>
              </button>
            }
          >
            <div className="space-y-4">
              <SearchFilterBar
                value={search}
                onChange={setSearch}
                placeholder="Rechercher une tâche ou un travailleur..."
                ariaLabel="Rechercher une tâche"
              >
                <select
                  aria-label="Filtrer les tâches par statut"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-950/90 border border-white/15 text-xs text-white"
                >
                  <option value="all">Tous les statuts</option>
                  {Object.entries(TASK_STATUS_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </SearchFilterBar>

              {filteredTasks.length === 0 ? (
                <EmptyState
                  icon={<CheckSquare className="w-5 h-5" />}
                  title="Aucune tâche dans cette vue"
                />
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {filteredTasks.map((t) => {
                    const isOverdue = t.status !== 'approved' && t.dueDate && t.dueDate < today;
                    return (
                      <div key={t.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-white text-sm">{t.title}</span>
                              <StatusBadge tone={PRIORITY_TONE[t.priority] || 'neutral'}>{t.priority}</StatusBadge>
                              {isOverdue && <StatusBadge tone="danger">En retard</StatusBadge>}
                            </div>
                            <p className="text-slate-400 text-[11px]">
                              Assignée à <strong className="text-[#00D7FF]">{t.assigneeName}</strong> · Échéance : {t.dueDate || '—'}
                            </p>
                            {t.blockerReason && (
                              <p className="text-rose-300 text-[11px] flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Blocage : {t.blockerReason}
                              </p>
                            )}
                          </div>
                          <StatusBadge tone={TASK_TONE[t.status] || 'neutral'}>
                            {TASK_STATUS_LABELS[t.status]}
                          </StatusBadge>
                        </div>

                        {t.status !== 'approved' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {t.status !== 'in_progress' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateTaskStatus(t.id, 'in_progress').then(() =>
                                    onNotify(`Tâche "${t.title}" passée en cours.`)
                                  )
                                }
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold cursor-pointer"
                              >
                                En cours
                              </button>
                            )}
                            {t.status !== 'blocked' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setBlockingTaskId(t.id);
                                  setBlockerInput(t.blockerReason || '');
                                }}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                              >
                                Signaler blocage
                              </button>
                            )}
                            {t.status !== 'pending_validation' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateTaskStatus(t.id, 'pending_validation').then(() =>
                                    onNotify(`Tâche "${t.title}" soumise pour validation PM.`)
                                  )
                                }
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                              >
                                Transmettre au PM
                              </button>
                            )}
                            {t.status === 'pending_validation' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateTaskStatus(t.id, 'rejected', 'Correction demandée par le chef d’équipe').then(() =>
                                    onNotify(`Tâche "${t.title}" renvoyée pour correction.`)
                                  )
                                }
                                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                              >
                                Demander reprise
                              </button>
                            )}
                          </div>
                        )}

                        {blockingTaskId === t.id && (
                          <div className="flex flex-col sm:flex-row gap-2 pt-2">
                            <input
                              autoFocus
                              aria-label="Motif du blocage"
                              placeholder="Décrivez la difficulté ou le blocage terrain *"
                              value={blockerInput}
                              onChange={(e) => setBlockerInput(e.target.value)}
                              className={ICDD_INPUT_CLASS}
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await updateTaskStatus(
                                  t.id,
                                  'blocked',
                                  blockerInput.trim() || 'Blocage signalé par le chef d’équipe'
                                );
                                setBlockingTaskId(null);
                                setBlockerInput('');
                                onNotify('Blocage enregistré.');
                              }}
                              className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600 text-white font-semibold cursor-pointer shrink-0"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setBlockingTaskId(null)}
                              className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] border border-white/12 text-slate-300 cursor-pointer shrink-0"
                            >
                              Annuler
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </SectionCard>
        </div>
      )}

      {/* TAB 4: VERIFY TEAM REPORTS + SUBMIT OWN REPORT */}
      {tab === 'verify' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-[22px] bg-slate-950/70 backdrop-blur-xl border border-white/12">
            <p className="text-slate-300 leading-relaxed">
              Vérifiez les rapports de votre équipe (étape 1). Vous ne pouvez jamais vérifier votre propre rapport.
            </p>
            <button
              type="button"
              onClick={() => {
                setOwnReportStep(0);
                setShowOwnReportForm(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>Transmettre un rapport terrain</span>
            </button>
          </div>

          {reportsToVerify.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5 text-emerald-400" />}
              title="Aucun rapport en attente de vérification"
              description="Tous les rapports soumis par votre équipe ont déjà été traités."
            />
          ) : (
            <div className="space-y-3">
              {reportsToVerify.map((rep) => (
                <div
                  key={rep.id}
                  className="p-4 sm:p-5 rounded-[22px] bg-slate-950/75 backdrop-blur-xl border border-white/12 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white text-sm">{rep.workerName}</span>
                      <span className="text-slate-400 ml-2">
                        {rep.projectName || rep.projectId} · {rep.reportDate || '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge tone="accent" mono>{rep.progressPercentage}%</StatusBadge>
                      <StatusBadge tone="warning">{REPORT_STATUS_LABELS[rep.status]}</StatusBadge>
                    </div>
                  </div>
                  <p className="text-slate-200 leading-relaxed">{rep.text}</p>
                  {rep.materialsUsed && (
                    <p className="text-slate-400 text-[11px]">Matériaux : {rep.materialsUsed}</p>
                  )}
                  {rep.issuesReported && (
                    <p className="text-rose-300 text-[11px] flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Difficultés : {rep.issuesReported}
                    </p>
                  )}
                  {rep.mediaUrls && rep.mediaUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {rep.mediaUrls.map((url, idx) => (
                        <a
                          key={`${url}-${idx}`}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="group relative block"
                        >
                          <img
                            src={url}
                            alt={`Preuve terrain ${idx + 1}`}
                            loading="lazy"
                            className="w-20 h-16 rounded-xl object-cover border border-white/15 group-hover:border-[#00D7FF] transition"
                          />
                          <ImageIcon className="w-3 h-3 text-white absolute bottom-1 right-1 drop-shadow" />
                        </a>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row flex-wrap gap-2 pt-3 border-t border-white/10">
                    <input
                      aria-label={`Observation pour le rapport de ${rep.workerName}`}
                      placeholder="Observation pour le travailleur / PM..."
                      value={notes[rep.id] || ''}
                      onChange={(e) => setNotes({ ...notes, [rep.id]: e.target.value })}
                      className={`${ICDD_INPUT_CLASS} flex-1 min-w-[180px]`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        verifyReport(rep, 'verified', userProfile?.displayName || 'Team Lead', notes[rep.id]).then(() =>
                          onNotify('Rapport vérifié et transmis au Project Manager.')
                        )
                      }
                      className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Approuver vérification
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        verifyReport(
                          rep,
                          'returned_for_correction',
                          userProfile?.displayName || 'Team Lead',
                          notes[rep.id]
                        ).then(() => onNotify('Rapport retourné pour correction.'))
                      }
                      className="min-h-[44px] px-4 py-2 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" /> Demander correction
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: INTERNAL TEAMMATE EVALUATIONS & VALIDATION HISTORY */}
      {tab === 'history' && (
        <div className="space-y-4">
          <SectionCard
            kicker="Qualité interne"
            accent="amber"
            title="Évaluer le travail de mes équipiers"
            subtitle="Évaluation guidée en 3 étapes pour le suivi qualité et l’évolution des responsabilités"
          >
            <StepFormWizard
              steps={[
                { id: 'worker', label: 'Projet & Équipier' },
                { id: 'scores', label: 'Notes terrain' },
                { id: 'comment', label: 'Appréciation' },
              ]}
              currentStep={revStep}
              onStepChange={setRevStep}
              canProceed={canProceedRevStep}
              submitting={submittingRev || myProjects.length === 0}
              submitLabel="Publier l’évaluation interne"
              onSubmit={handleSubmitInternalReview}
              validationMessage={
                revStep === 0 && (!resolvedRevProject || !revWorkerId)
                  ? 'Sélectionnez le projet et le travailleur à évaluer.'
                  : revStep === 2 && revComment.trim().length < 2
                    ? 'Saisissez une appréciation détaillée avant de publier.'
                    : null
              }
            >
              {revStep === 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Projet *</label>
                    <select
                      required
                      value={revProjectId || myProjects[0]?.id || ''}
                      onChange={(e) => setRevProjectId(e.target.value)}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Projet * --</option>
                      {myProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.projectCode || p.id} · {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Travailleur à évaluer *</label>
                    <select
                      required
                      value={revWorkerId}
                      onChange={(e) => setRevWorkerId(e.target.value)}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Travailleur à évaluer * --</option>
                      {myWorkers
                        .filter((w) => !w.userId || w.userId !== user?.uid)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.professionalId} · {w.fullName}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              {revStep === 1 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Note globale', val: revOverall, set: setRevOverall },
                    { label: 'Qualité exécution', val: revQuality, set: setRevQuality },
                    { label: 'Ponctualité', val: revPunctuality, set: setRevPunctuality },
                    { label: 'Esprit d’équipe', val: revTeamwork, set: setRevTeamwork },
                  ].map((item) => (
                    <label key={item.label} className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 block">
                      <span className="text-[11px] font-semibold text-slate-300 block mb-1.5">{item.label}</span>
                      <select
                        value={item.val}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full min-h-[40px] bg-slate-950 text-amber-300 font-bold rounded-xl px-2.5 py-1.5 border border-white/15"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>{n} / 5 ★</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}

              {revStep === 2 && (
                <div>
                  <label className={ICDD_LABEL_CLASS}>Appréciation détaillée *</label>
                  <textarea
                    required
                    rows={3}
                    value={revComment}
                    onChange={(e) => setRevComment(e.target.value)}
                    placeholder="Qualité, autonomie, points d’amélioration..."
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
              )}
            </StepFormWizard>

            {myInternalReviews.length > 0 && (
              <div className="mt-5 pt-4 border-t border-white/10 space-y-2 max-h-52 overflow-y-auto custom-scrollbar">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Évaluations internes récentes ({myInternalReviews.length})
                </div>
                <div className="divide-y divide-white/[0.08]">
                  {myInternalReviews.map((rv) => (
                    <div key={rv.id} className="py-2.5 space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-bold text-white">
                          {rv.workerName} <span className="font-mono text-[#00D7FF] text-[10px]">· {rv.orderCode || rv.missionCode}</span>
                        </span>
                        <span className="text-amber-300 font-bold inline-flex items-center gap-1 tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {rv.ratings.overall} / 5
                        </span>
                      </div>
                      {rv.comment && <p className="text-slate-300 italic text-[11px]">“{rv.comment}”</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard
            kicker="Traçabilité"
            accent="amber"
            title={`Historique des validations (${reportHistory.length})`}
            subtitle="Rapports déjà vérifiés, approuvés, retournés ou soumis par vous"
          >
            {reportHistory.length === 0 ? (
              <EmptyState
                icon={<History className="w-5 h-5" />}
                title="Aucun historique disponible"
              />
            ) : (
              <div className="divide-y divide-white/[0.08]">
                {pagedHistory.map((rep) => (
                  <div key={rep.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-white">
                        {rep.workerName} · <span className="text-slate-400 font-normal">{rep.projectName}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge tone="neutral" mono>{rep.progressPercentage}%</StatusBadge>
                        <StatusBadge
                          tone={
                            rep.status === 'approved'
                              ? 'success'
                              : rep.status === 'verified'
                              ? 'info'
                              : rep.status === 'rejected' || rep.status === 'returned_for_correction'
                              ? 'danger'
                              : 'warning'
                          }
                        >
                          {REPORT_STATUS_LABELS[rep.status]}
                        </StatusBadge>
                      </div>
                    </div>
                    <p className="text-slate-300 line-clamp-2">{rep.text}</p>
                    {rep.verificationNotes && (
                      <p className="text-[11px] text-amber-300">Note Team Lead : {rep.verificationNotes}</p>
                    )}
                    {rep.validationNotes && (
                      <p className="text-[11px] text-emerald-300">Note PM : {rep.validationNotes}</p>
                    )}
                  </div>
                ))}
                <PaginationBar
                  page={historyPage}
                  pageSize={HISTORY_PAGE_SIZE}
                  totalItems={reportHistory.length}
                  onPageChange={setHistoryPage}
                  label="rapports"
                />
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* MODAL 3 ÉTAPES : DISTRIBUER UNE TÂCHE */}
      {showTaskModal && (
        <ModalShell
          kicker="Affectation directe"
          title="Distribuer une nouvelle tâche"
          subtitle="Rattachement au projet, choix de l’exécutant et consignes"
          onClose={() => !savingTask && setShowTaskModal(false)}
          maxWidth="xl"
        >
          <StepFormWizard
            steps={[
              { id: 'task_project', label: 'Tâche & Projet' },
              { id: 'task_worker', label: 'Travailleur & Délai' },
              { id: 'task_notes', label: 'Instructions' },
            ]}
            currentStep={taskStep}
            onStepChange={setTaskStep}
            canProceed={canProceedTaskStep}
            submitting={savingTask}
            submitLabel="Distribuer la tâche"
            onSubmit={handleDistributeTask}
            onCancel={() => !savingTask && setShowTaskModal(false)}
            validationMessage={
              taskStep === 0 && (!title.trim() || !projectId)
                ? 'Renseignez l’intitulé de la tâche et sélectionnez un projet.'
                : taskStep === 1 && !workerId
                  ? 'Sélectionnez le travailleur assigné.'
                  : null
            }
          >
            {taskStep === 0 && (
              <div className="space-y-3">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Intitulé de la tâche *</label>
                  <input
                    required
                    aria-label="Intitulé de la tâche"
                    placeholder="Ex. Pose corniches salon principal..."
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Projet concerné *</label>
                    <select
                      required
                      aria-label="Projet concerné"
                      value={projectId}
                      onChange={(e) => handleSelectTaskProject(e.target.value)}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Projet * --</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.projectCode ? `${p.projectCode} · ` : ''}{p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Étape du projet</label>
                    <select
                      aria-label="Étape du projet"
                      value={stageId}
                      onChange={(e) => setStageId(e.target.value)}
                      disabled={!selectedTaskProject || selectedTaskProject.stages.length === 0}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">-- Étape du projet --</option>
                      {(selectedTaskProject?.stages || []).map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.order}. {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {taskStep === 1 && (
              <div className="space-y-3">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Travailleur assigné *</label>
                  <select
                    required
                    aria-label="Travailleur assigné"
                    value={workerId}
                    onChange={(e) => setWorkerId(e.target.value)}
                    className={ICDD_SELECT_CLASS}
                  >
                    <option value="">-- Travailleur * --</option>
                    {myWorkers
                      .filter((w) => w.status === 'active')
                      .map((w) => {
                        const avail = w.availability || 'available';
                        const availLabel = WORKER_AVAILABILITY_LABELS[avail] || avail;
                        const blockedAvail = avail === 'unavailable' || avail === 'on_leave';
                        return (
                          <option key={w.id} value={w.id} disabled={blockedAvail}>
                            {w.professionalId} · {w.fullName} ({w.primaryTradeName || w.functionTitle} — {availLabel})
                          </option>
                        );
                      })}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Priorité</label>
                    <select
                      aria-label="Priorité"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as MusalaTask['priority'])}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="low">Priorité basse</option>
                      <option value="normal">Priorité normale</option>
                      <option value="high">Haute</option>
                      <option value="urgent">Urgente</option>
                    </select>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Date d’échéance</label>
                    <input
                      type="date"
                      aria-label="Date d’échéance"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            )}

            {taskStep === 2 && (
              <div>
                <label className={ICDD_LABEL_CLASS}>Instructions terrain / matériaux (optionnel)</label>
                <textarea
                  rows={3}
                  aria-label="Instructions terrain"
                  placeholder="Précisions techniques, côtes ou matériaux requis..."
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className={ICDD_TEXTAREA_CLASS}
                />
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* MODAL 3 ÉTAPES : RAPPORT CHEF D'ÉQUIPE */}
      {showOwnReportForm && (
        <ModalShell
          kicker="Compte-rendu Chef d’équipe"
          title="Transmettre un rapport terrain au PM"
          subtitle="Synthèse d’avancement, difficultés et photos justificatives"
          onClose={() => !submittingReport && setShowOwnReportForm(false)}
          maxWidth="xl"
        >
          <StepFormWizard
            steps={[
              { id: 'own_mission', label: 'Mission & %' },
              { id: 'own_text', label: 'Synthèse' },
              { id: 'own_photos', label: 'Photos & Envoi' },
            ]}
            currentStep={ownReportStep}
            onStepChange={setOwnReportStep}
            canProceed={canProceedOwnReport}
            submitting={submittingReport}
            submitLabel="Envoyer au PM"
            onSubmit={handleSubmitOwnReport}
            onCancel={() => !submittingReport && setShowOwnReportForm(false)}
            validationMessage={
              ownReportStep === 1 && ownText.trim().length < 3
                ? 'Saisissez la synthèse terrain (min. 3 caractères).'
                : null
            }
          >
            {ownReportStep === 0 && (
              <div className="space-y-3">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Mission concernée (optionnel)</label>
                  <select
                    aria-label="Mission concernée"
                    value={ownMissionId}
                    onChange={(e) => setOwnMissionId(e.target.value)}
                    className={ICDD_SELECT_CLASS}
                  >
                    <option value="">-- Mission concernée (optionnel) --</option>
                    {myAssignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.missionCode} · {a.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-semibold">Avancement constaté</span>
                    <span className="font-mono font-bold text-[#00D7FF] tabular-nums">{ownProgress}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={ownProgress}
                    onChange={(e) => setOwnProgress(Number(e.target.value))}
                    className="w-full accent-[#00D7FF]"
                  />
                </div>
              </div>
            )}

            {ownReportStep === 1 && (
              <div className="space-y-3">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Synthèse terrain, travaux & contrôle qualité *</label>
                  <textarea
                    required
                    rows={3}
                    value={ownText}
                    onChange={(e) => setOwnText(e.target.value)}
                    placeholder="Synthèse terrain, travaux effectués, contrôle qualité... *"
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Difficultés ou besoins urgents (optionnel)</label>
                  <input
                    value={ownIssues}
                    onChange={(e) => setOwnIssues(e.target.value)}
                    placeholder="Difficultés ou besoins urgents à signaler au PM..."
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}

            {ownReportStep === 2 && (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={ownPhotoInput}
                    onChange={(e) => setOwnPhotoInput(e.target.value)}
                    placeholder="URL d’une photo terrain (optionnel)"
                    className={ICDD_INPUT_CLASS}
                  />
                  <label className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap">
                    {uploadingPhoto ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Joindre photo
                    <input type="file" accept="image/*" className="hidden" onChange={handleUploadOwnPhoto} />
                  </label>
                </div>
                {ownPhotoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {ownPhotoUrls.map((u, i) => (
                      <img
                        key={`${u}-${i}`}
                        src={u}
                        alt={`Pièce jointe ${i + 1}`}
                        loading="lazy"
                        className="w-16 h-16 rounded-xl object-cover border border-white/15"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}
    </div>
  );
};
