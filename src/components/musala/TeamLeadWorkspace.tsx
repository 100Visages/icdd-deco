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
  AlertBanner,
  BadgeTone,
  EmptyState,
  HorizontalBarRow,
  PaginationBar,
  SearchFilterBar,
  SectionCard,
  StatCard,
  StatusBadge,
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

  // Task distribution form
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

  // Team Lead's own field report form
  const [showOwnReportForm, setShowOwnReportForm] = useState(false);
  const [ownMissionId, setOwnMissionId] = useState('');
  const [ownText, setOwnText] = useState('');
  const [ownProgress, setOwnProgress] = useState(50);
  const [ownIssues, setOwnIssues] = useState('');
  const [ownPhotoUrls, setOwnPhotoUrls] = useState<string[]>([]);
  const [ownPhotoInput, setOwnPhotoInput] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);

  // Team Lead -> PM requests (help/resources, add worker, replace worker)
  const [reqType, setReqType] = useState<MusalaTeamRequestType>('help_resource');
  const [reqProjectId, setReqProjectId] = useState('');
  const [reqTeamId, setReqTeamId] = useState('');
  const [reqTargetWorkerId, setReqTargetWorkerId] = useState('');
  const [reqSuggestedWorkerId, setReqSuggestedWorkerId] = useState('');
  const [reqUrgency, setReqUrgency] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [workerSearch, setWorkerSearch] = useState('');

  // Internal teammate evaluation form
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

  const handleDistributeTask = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const handleSubmitOwnReport = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const handleSubmitTeamRequest = async (e: React.FormEvent) => {
    e.preventDefault();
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
      onNotify('Demande transmise au Project Manager.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’envoi de la demande.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleSubmitInternalReview = async (e: React.FormEvent) => {
    e.preventDefault();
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
      onNotify(`Évaluation interne enregistrée pour ${worker.fullName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’évaluation.');
    } finally {
      setSubmittingRev(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Field-Command Operational Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-amber-950/20 border border-amber-400/25">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-amber-300 inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" /> Commandement Terrain
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-200 tabular-nums">{myTeams.length} équipe(s) affectée(s)</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-300 tabular-nums">{myProjects.length} projet(s)</span>
          </div>
          <p className="text-slate-300">
            Répartissez les tâches, vérifiez les comptes-rendus avant validation PM et sollicitez du renfort si besoin.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleTabChange('tasks')}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            Distribuer une tâche
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('verify')}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-white font-semibold cursor-pointer whitespace-nowrap shrink-0"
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
          { id: 'teams', label: 'Équipes, Projets & Demandes', icon: Users, badge: myProjects.length || myTeams.length },
          { id: 'missions', label: 'Missions', icon: Compass, badge: myAssignments.length },
          { id: 'tasks', label: 'Tâches', icon: CheckSquare, badge: myTasks.length },
          { id: 'verify', label: 'Rapports & PM', icon: FileSearch, badge: reportsToVerify.length },
          { id: 'history', label: 'Évaluations & Historique', icon: History, badge: myInternalReviews.length + reportHistory.length },
        ]}
      />

      {/* TAB 1: TEAMS, TEAM PROJECTS (CLIENT-VISIBLE INFO) & PM REQUESTS */}
      {tab === 'teams' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard
              title={`Équipes autorisées (${myTeams.length})`}
              subtitle="Permanentes et temporaires (modèle BOTH)"
            >
              {myTeams.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Aucune équipe rattachée"
                  description="Les équipes que vous dirigez apparaîtront automatiquement ici dès affectation par le Project Manager."
                />
              ) : (
                <div className="space-y-3">
                  {myTeams.map((team) => {
                    const members = workers.filter((w) => (team.memberIds || []).includes(w.id));
                    return (
                      <div key={team.id} className="p-3.5 rounded-xl bg-slate-950/80 border border-white/10 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <StatusBadge tone="accent" mono>{team.teamCode}</StatusBadge>
                            <span className="font-bold text-white text-sm">{team.name}</span>
                          </div>
                          <StatusBadge tone={team.type === 'permanent' ? 'info' : 'warning'}>
                            {team.type === 'permanent' ? 'Permanente' : 'Temporaire'}
                          </StatusBadge>
                        </div>
                        <p className="text-slate-400 text-[11px]">
                          Spécialité : <strong className="text-slate-200">{team.department || '—'}</strong> · {members.length} membre(s)
                        </p>
                        {members.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {members.map((m) => (
                              <span
                                key={m.id}
                                className="px-2 py-0.5 rounded-md bg-slate-900 border border-white/10 text-[11px] text-slate-200"
                              >
                                {m.fullName}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>

            <SectionCard
              title={`Membres de mon périmètre (${myWorkers.length})`}
              subtitle="Travailleurs affectés à vos équipes ou missions"
            >
              {myWorkers.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Aucun travailleur dans votre périmètre"
                />
              ) : (
                <div className="space-y-2.5">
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
                        className="p-3 rounded-xl bg-slate-950/75 border border-white/[0.08] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white truncate">{w.fullName}</span>
                            {w.professionalId && (
                              <StatusBadge tone="info" mono>{w.professionalId}</StatusBadge>
                            )}
                            <StatusBadge tone={availTone}>{availabilityLabel}</StatusBadge>
                          </div>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {w.primaryTradeCode ? `[${w.primaryTradeCode}] ` : ''}
                            {w.primaryTradeName || w.functionTitle} · {w.primaryTeamName || 'Sans équipe fixe'}
                            {(w.verifiedSkills || []).length > 0 ? ` · ${w.verifiedSkills!.length} comp. validée(s)` : ''}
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

          {/* Projets auxquels l'équipe participe + infos visibles client */}
          <SectionCard
            title={`Projets suivis par mon équipe (${myProjects.length})`}
            subtitle="Étapes du chantier, informations visibles par le client et échéances de livraison (lecture seule)"
          >
            {myProjects.length === 0 ? (
              <EmptyState
                icon={<Briefcase className="w-5 h-5" />}
                title="Aucun projet rattaché pour le moment"
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myProjects.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl bg-slate-950/80 border border-white/10 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-sky-300 font-bold text-[11px]">
                          {p.projectCode || p.id}
                        </span>
                        <h4 className="font-bold text-white text-sm">{p.name}</h4>
                        <p className="text-[11px] text-slate-400">
                          {p.clientName} · {p.location} · PM : {p.managerName}
                        </p>
                      </div>
                      <StatusBadge tone="accent" mono>{p.progressPercentage}%</StatusBadge>
                    </div>
                    {p.deliveryInfo && (
                      <div className="p-2.5 rounded-lg bg-slate-900/75 border border-white/10 text-[11px] text-slate-300 flex items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                        <span>
                          Livraison prévue : <strong className="text-white">{p.deliveryInfo.targetDate}</strong> ({p.deliveryInfo.location})
                          {p.deliveryInfo.notes ? ` — ${p.deliveryInfo.notes}` : ''}
                        </span>
                      </div>
                    )}
                    <div className="space-y-1">
                      {p.stages.map((st) => (
                        <div
                          key={st.id}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900/60 border border-white/5 flex items-center justify-between gap-2 text-[11px]"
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

          {/* Demandes au PM + consultation des travailleurs ICDD */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard
              title="Demander de l’aide ou proposer un travailleur au PM"
              subtitle="Ressources supplémentaires, ajout ou remplacement dans l’équipe"
            >
              <form onSubmit={handleSubmitTeamRequest} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={reqType}
                    onChange={(e) => setReqType(e.target.value as MusalaTeamRequestType)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="help_resource">Demande d’aide / ressources</option>
                    <option value="add_worker">Proposer l’ajout d’un travailleur</option>
                    <option value="replace_worker">Proposer un remplacement</option>
                  </select>
                  <select
                    required
                    value={reqProjectId || myProjects[0]?.id || ''}
                    onChange={(e) => setReqProjectId(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="">-- Projet concerné * --</option>
                    {myProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.projectCode || p.id} · {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={reqTeamId}
                    onChange={(e) => setReqTeamId(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="">-- Équipe (optionnel) --</option>
                    {myTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.teamCode} · {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={reqUrgency}
                    onChange={(e) => setReqUrgency(e.target.value as 'normal' | 'high' | 'urgent')}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="normal">Urgence : Normale</option>
                    <option value="high">Urgence : Haute</option>
                    <option value="urgent">Urgence : Critique</option>
                  </select>
                </div>

                {reqType === 'replace_worker' && (
                  <select
                    required
                    value={reqTargetWorkerId}
                    onChange={(e) => setReqTargetWorkerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="">-- Travailleur à remplacer * --</option>
                    {myWorkers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.professionalId} · {w.fullName}
                      </option>
                    ))}
                  </select>
                )}

                {(reqType === 'add_worker' || reqType === 'replace_worker') && (
                  <select
                    required
                    value={reqSuggestedWorkerId}
                    onChange={(e) => setReqSuggestedWorkerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="">-- Candidat ICDD proposé * --</option>
                    {activeDirectoryWorkers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.professionalId} · {w.fullName} ({w.primaryTradeName || w.functionTitle} —{' '}
                        {WORKER_AVAILABILITY_LABELS[w.availability || 'available']})
                      </option>
                    ))}
                  </select>
                )}

                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  placeholder="Expliquez le besoin terrain, absence constatée ou compétence recherchée... *"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingReq || myProjects.length === 0}
                    className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {submittingReq ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                    <span>Envoyer au PM</span>
                  </button>
                </div>
              </form>

              {teamRequests.length > 0 && (
                <div className="mt-4 pt-3 border-t border-white/10 space-y-2 max-h-52 overflow-y-auto">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Mes demandes envoyées ({teamRequests.length})
                  </div>
                  {teamRequests.map((r) => (
                    <div key={r.id} className="p-2.5 rounded-lg bg-slate-950/70 border border-white/10 space-y-1">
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
                        <p className="text-sky-300 text-[11px]">Réponse PM : {r.pmNote}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* Consultation annuaire travailleurs ICDD pour proposition */}
            <SectionCard
              title={`Travailleurs ICDD disponibles (${activeDirectoryWorkers.length})`}
              subtitle="Consultation en lecture seule pour identifier des profils à proposer au PM"
            >
              <input
                value={workerSearch}
                onChange={(e) => setWorkerSearch(e.target.value)}
                placeholder="Filtrer par nom, métier ou compétence..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white mb-3"
              />
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {activeDirectoryWorkers.slice(0, 30).map((w) => {
                  const avail = w.availability || 'available';
                  return (
                    <div
                      key={w.id}
                      className="p-2.5 rounded-xl bg-slate-950/75 border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {w.fullName}{' '}
                          <span className="font-mono text-[10px] text-sky-300">{w.professionalId}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {w.primaryTradeName || w.functionTitle}
                          {(w.verifiedSkills?.length || w.skills?.length)
                            ? ` · ${(w.verifiedSkills?.length ? w.verifiedSkills : w.skills).slice(0, 3).join(', ')}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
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
                          }}
                          className="px-2 py-1 rounded-lg bg-[#005EA6]/70 hover:bg-[#0074cc] text-white text-[10px] font-bold cursor-pointer"
                        >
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
              className="px-3 py-2 rounded-xl bg-slate-900 border border-white/12 text-xs text-white"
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
                  className="p-4 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge tone="accent" mono>{a.missionCode}</StatusBadge>
                      <StatusBadge tone={MISSION_TONE[a.status] || 'neutral'}>
                        {MISSION_STATUS_LABELS[a.status]}
                      </StatusBadge>
                    </div>
                    <h4 className="font-bold text-white text-sm">{a.title}</h4>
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
                    <div className="flex flex-wrap gap-1.5 pt-2.5 border-t border-white/[0.08]">
                      {a.status !== 'in_progress' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateAssignmentStatus(a.id, 'in_progress').then(() =>
                              onNotify(`Mission ${a.missionCode} passée en cours.`)
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3" /> En cours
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
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Vérifier
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateAssignmentStatus(a.id, 'returned_for_correction').then(() =>
                                onNotify(`Mission ${a.missionCode} retournée pour correction.`)
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> Retourner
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
            title="Distribuer une nouvelle tâche"
            subtitle="Affectation directe à un travailleur de votre périmètre"
          >
            <form onSubmit={handleDistributeTask} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <input
                  required
                  aria-label="Intitulé de la tâche"
                  placeholder="Intitulé de la tâche *"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
                <select
                  required
                  aria-label="Projet concerné"
                  value={projectId}
                  onChange={(e) => handleSelectTaskProject(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                >
                  <option value="">-- Projet * --</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode ? `${p.projectCode} · ` : ''}{p.name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  aria-label="Étape du projet"
                  value={stageId}
                  onChange={(e) => setStageId(e.target.value)}
                  disabled={!selectedTaskProject || selectedTaskProject.stages.length === 0}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white disabled:opacity-50"
                >
                  <option value="">-- Étape du projet * --</option>
                  {(selectedTaskProject?.stages || []).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.order}. {st.name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  aria-label="Travailleur assigné"
                  value={workerId}
                  onChange={(e) => setWorkerId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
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
                <select
                  aria-label="Priorité"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as MusalaTask['priority'])}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                >
                  <option value="low">Priorité basse</option>
                  <option value="normal">Priorité normale</option>
                  <option value="high">Haute</option>
                  <option value="urgent">Urgente</option>
                </select>
                <input
                  type="date"
                  aria-label="Date d’échéance"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  aria-label="Instructions terrain"
                  placeholder="Instructions terrain / matériaux requis (optionnel)..."
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
                <button
                  type="submit"
                  disabled={savingTask}
                  className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  {savingTask ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  Distribuer
                </button>
              </div>
            </form>
          </SectionCard>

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
              className="px-3 py-2 rounded-xl bg-slate-900 border border-white/12 text-xs text-white"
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
            <div className="space-y-2.5">
              {filteredTasks.map((t) => {
                const isOverdue = t.status !== 'approved' && t.dueDate && t.dueDate < today;
                return (
                  <div
                    key={t.id}
                    className={`p-4 rounded-2xl bg-slate-900/80 border space-y-2.5 ${
                      isOverdue ? 'border-rose-500/40' : 'border-white/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-white text-sm">{t.title}</span>
                          <StatusBadge tone={PRIORITY_TONE[t.priority] || 'neutral'}>{t.priority}</StatusBadge>
                          {isOverdue && <StatusBadge tone="danger">En retard</StatusBadge>}
                        </div>
                        <p className="text-slate-400 text-[11px]">
                          Assignée à <strong className="text-sky-300">{t.assigneeName}</strong> · Échéance : {t.dueDate || '—'}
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
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.07]">
                        {t.status !== 'in_progress' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateTaskStatus(t.id, 'in_progress').then(() =>
                                onNotify(`Tâche "${t.title}" passée en cours.`)
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold cursor-pointer"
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
                            className="px-2.5 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-semibold cursor-pointer"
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
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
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
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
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
                          className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-rose-500/40 text-white"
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
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setBlockingTaskId(null)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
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
      )}

      {/* TAB 4: VERIFY TEAM REPORTS + SUBMIT OWN REPORT */}
      {tab === 'verify' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-slate-300">
              Vérifiez les rapports de votre équipe (étape 1). Vous ne pouvez jamais vérifier votre propre rapport.
            </p>
            <button
              type="button"
              onClick={() => setShowOwnReportForm((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {showOwnReportForm ? 'Masquer le formulaire' : 'Transmettre un rapport terrain'}
            </button>
          </div>

          {showOwnReportForm && (
            <SectionCard
              title="Nouveau rapport du chef d’équipe"
              subtitle="Transmis directement pour validation au Project Manager"
            >
              <form onSubmit={handleSubmitOwnReport} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    aria-label="Mission concernée"
                    value={ownMissionId}
                    onChange={(e) => setOwnMissionId(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="">-- Mission concernée (optionnel) --</option>
                    {myAssignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.missionCode} · {a.title}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-white/12">
                    <span className="text-slate-400 shrink-0">Avancement :</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={ownProgress}
                      onChange={(e) => setOwnProgress(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span className="font-mono font-bold text-[#00D7FF] w-10 text-right">{ownProgress}%</span>
                  </div>
                </div>
                <textarea
                  required
                  rows={3}
                  value={ownText}
                  onChange={(e) => setOwnText(e.target.value)}
                  placeholder="Synthèse terrain, travaux effectués, contrôle qualité... *"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
                <input
                  value={ownIssues}
                  onChange={(e) => setOwnIssues(e.target.value)}
                  placeholder="Difficultés ou besoins urgents à signaler au PM (optionnel)"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={ownPhotoInput}
                    onChange={(e) => setOwnPhotoInput(e.target.value)}
                    placeholder="URL d’une photo terrain (optionnel)"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  />
                  <label className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                    {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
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
                        className="w-16 h-16 rounded-lg object-cover border border-white/15"
                      />
                    ))}
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingReport}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {submittingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Envoyer au PM
                  </button>
                </div>
              </form>
            </SectionCard>
          )}

          {reportsToVerify.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5 text-emerald-400" />}
              title="Aucun rapport en attente de vérification"
              description="Tous les rapports soumis par votre équipe ont déjà été traités."
            />
          ) : (
            <div className="space-y-3">
              {reportsToVerify.map((rep) => (
                <div key={rep.id} className="p-4 rounded-2xl bg-slate-900/85 border border-white/12 space-y-3">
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
                            className="w-20 h-16 rounded-lg object-cover border border-white/15 group-hover:border-sky-400 transition"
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
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        verifyReport(rep, 'verified', userProfile?.displayName || 'Team Lead', notes[rep.id]).then(() =>
                          onNotify('Rapport vérifié et transmis au Project Manager.')
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approuver vérification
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
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Demander correction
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
            title="Évaluer le travail de mes équipiers (évaluation interne)"
            subtitle="Contribue au suivi qualité et à l’évolution des responsabilités des travailleurs"
          >
            <form onSubmit={handleSubmitInternalReview} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  required
                  value={revProjectId || myProjects[0]?.id || ''}
                  onChange={(e) => setRevProjectId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                >
                  <option value="">-- Projet * --</option>
                  {myProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode || p.id} · {p.name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={revWorkerId}
                  onChange={(e) => setRevWorkerId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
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
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'Note globale', val: revOverall, set: setRevOverall },
                  { label: 'Qualité exécution', val: revQuality, set: setRevQuality },
                  { label: 'Ponctualité', val: revPunctuality, set: setRevPunctuality },
                  { label: 'Esprit d’équipe', val: revTeamwork, set: setRevTeamwork },
                ].map((item) => (
                  <label key={item.label} className="p-2.5 rounded-xl bg-slate-950 border border-white/10 block">
                    <span className="text-[10px] text-slate-400 block mb-1">{item.label}</span>
                    <select
                      value={item.val}
                      onChange={(e) => item.set(Number(e.target.value))}
                      className="w-full bg-slate-900 text-amber-300 font-bold rounded-lg px-2 py-1 border border-white/10"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>{n} / 5 ★</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <textarea
                required
                rows={2}
                value={revComment}
                onChange={(e) => setRevComment(e.target.value)}
                placeholder="Appréciation détaillée (qualité, autonomie, points d’amélioration)..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingRev || myProjects.length === 0}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {submittingRev ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Star className="w-3.5 h-3.5" />}
                  <span>Publier l’évaluation interne</span>
                </button>
              </div>
            </form>

            {myInternalReviews.length > 0 && (
              <div className="mt-4 pt-3 border-t border-white/10 space-y-2 max-h-48 overflow-y-auto">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Évaluations internes récentes ({myInternalReviews.length})
                </div>
                {myInternalReviews.map((rv) => (
                  <div key={rv.id} className="p-2.5 rounded-xl bg-slate-950/75 border border-white/10 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-bold text-white">
                        {rv.workerName} <span className="font-mono text-sky-300 text-[10px]">· {rv.orderCode || rv.missionCode}</span>
                      </span>
                      <span className="text-amber-300 font-bold">{rv.ratings.overall} / 5 ★</span>
                    </div>
                    {rv.comment && <p className="text-slate-300 italic text-[11px]">“{rv.comment}”</p>}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard
            title={`Historique des validations (${reportHistory.length})`}
            subtitle="Rapports déjà vérifiés, approuvés, retournés ou soumis par vous"
          >
            {reportHistory.length === 0 ? (
              <EmptyState
                icon={<History className="w-5 h-5" />}
                title="Aucun historique disponible"
              />
            ) : (
              <div className="space-y-2.5">
                {pagedHistory.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3.5 rounded-xl bg-slate-950/75 border border-white/[0.08] space-y-1.5"
                  >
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
    </div>
  );
};
