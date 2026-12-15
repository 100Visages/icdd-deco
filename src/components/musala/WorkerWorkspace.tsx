import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Bell,
  Briefcase,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  CheckSquare,
  Clock,
  Compass,
  FileText,
  Home,
  Loader2,
  Play,
  Star,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { uploadFileToSupabase } from '../../lib/supabase';
import {
  DEFAULT_SEED_TRADES,
  MissionStatus,
  SkillLevel,
  TaskStatus,
} from '../../types/musala';
import {
  useMusalaAssignments,
  useMusalaConstats,
  useMusalaNotifications,
  useMusalaPositionRequests,
  useMusalaReports,
  useMusalaReviews,
  useMusalaTasks,
  useMusalaTeams,
  useMusalaTrades,
  useMusalaWorkers,
} from '../../utils/useMusala';
import { WorkerProfilePanel } from './WorkerProfilePanel';
import {
  MISSION_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  WORKER_AVAILABILITY_LABELS,
  WORKER_SKILL_STATUS_LABELS,
} from '../../utils/musalaHelpers';
import {
  getEffectiveSkillStatus,
  resolveWorkerWorkspaceProfile,
} from '../../utils/musalaCoreLogic';
import {
  AlertBanner,
  BadgeTone,
  EmptyState,
  HorizontalBarRow,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  PaginationBar,
  SectionCard,
  StatCard,
  StatusBadge,
  StepFormWizard,
  TabStrip,
} from '../shared/ui';

interface WorkerWorkspaceProps {
  onNotify: (msg: string) => void;
}

type WorkerSection =
  | 'home'
  | 'missions'
  | 'tasks'
  | 'team'
  | 'skills'
  | 'profile';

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

const REPORTS_PAGE_SIZE = 6;

const REPORT_STEPS = [
  { id: 'mission', label: 'Mission & Progrès' },
  { id: 'details', label: 'Travaux & Notes' },
  { id: 'photos', label: 'Photos & Envoi' },
];

const CONSTAT_STEPS = [
  { id: 'measures', label: 'Mesures' },
  { id: 'observations', label: 'Observations' },
  { id: 'photo', label: 'Photo & Envoi' },
];

const SKILL_STEPS = [
  { id: 'skill', label: 'Compétence' },
  { id: 'proof', label: 'Justificatif' },
];

export const WorkerWorkspace: React.FC<WorkerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, isPrimaryOwner, isDG } = useAuth();
  const { workers, updateMyWorkerProfile, declareWorkerSkill, deleteWorker } = useMusalaWorkers(true);
  const { teams } = useMusalaTeams(true);
  const { trades } = useMusalaTrades(true);
  const { assignments, updateAssignmentStatus } = useMusalaAssignments(true);
  const { tasks, updateTaskStatus } = useMusalaTasks(true);
  const { reports, saveReport } = useMusalaReports(true);
  const { reviews } = useMusalaReviews(true);
  const { notifications, markAsRead } = useMusalaNotifications(true);
  const { requests: positionRequests, submitPositionRequest } = useMusalaPositionRequests(true);
  const { constats, submitConstatReport } = useMusalaConstats(true);

  const [section, setSection] = useState<WorkerSection>('home');
  const [taskFilter, setTaskFilter] = useState<'open' | 'all' | 'blocked' | 'approved'>('open');
  const [blockingTaskId, setBlockingTaskId] = useState<string | null>(null);
  const [blockerReason, setBlockerReason] = useState('');
  const [reportsPage, setReportsPage] = useState(1);
  const [selectedSupervisionWorkerId, setSelectedSupervisionWorkerId] = useState<string>('');
  const [deletingTestWorkerId, setDeletingTestWorkerId] = useState<string | null>(null);

  // Scoped D1 constat form state (per constat ID)
  const [constatMeas, setConstatMeas] = useState<Record<string, string>>({});
  const [constatObs, setConstatObs] = useState<Record<string, string>>({});
  const [constatPhotoUrl, setConstatPhotoUrl] = useState<Record<string, string>>({});
  const [constatStep, setConstatStep] = useState<Record<string, number>>({});
  const [submittingConstatId, setSubmittingConstatId] = useState<string | null>(null);

  // Report submission 3-step form
  const [reportStep, setReportStep] = useState(0);
  const [repMissionId, setRepMissionId] = useState('');
  const [repText, setRepText] = useState('');
  const [repProgress, setRepProgress] = useState(50);
  const [repHours, setRepHours] = useState('');
  const [repMaterials, setRepMaterials] = useState('');
  const [repIssues, setRepIssues] = useState('');
  const [repBeforeUrl, setRepBeforeUrl] = useState('');
  const [repAfterUrl, setRepAfterUrl] = useState('');
  const [uploadingSlot, setUploadingSlot] = useState<'before' | 'after' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [headerAvatarError, setHeaderAvatarError] = useState(false);

  // Skill self-declaration 2-step form
  const [skillStep, setSkillStep] = useState(0);
  const [skillName, setSkillName] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel>('intermediaire');
  const [skillEvidenceNote, setSkillEvidenceNote] = useState('');
  const [skillEvidenceUrl, setSkillEvidenceUrl] = useState('');
  const [declaringSkill, setDeclaringSkill] = useState(false);

  // Strictly bind to Firebase Auth UID; Owner/DG supervision only previews real non-test workers
  const isSupervisionReader = isPrimaryOwner || isDG || userProfile?.role === 'dg';
  const profileResolution = useMemo(
    () =>
      resolveWorkerWorkspaceProfile({
        workers,
        currentUid: user?.uid,
        isSupervisionReader,
        selectedSupervisionWorkerId,
      }),
    [workers, user?.uid, isSupervisionReader, selectedSupervisionWorkerId]
  );
  const myProfile = profileResolution.activeWorker;
  const isSupervisionPreview = profileResolution.mode === 'supervision';

  const scopedAssignments = useMemo(() => {
    if (!isSupervisionPreview) return assignments;
    if (!myProfile) return [];
    return assignments.filter(
      (a) => a.workerId === myProfile.id || (myProfile.userId && a.userId === myProfile.userId)
    );
  }, [assignments, isSupervisionPreview, myProfile]);

  const scopedTasks = useMemo(() => {
    if (!isSupervisionPreview) return tasks;
    if (!myProfile) return [];
    return tasks.filter(
      (t) => t.assigneeId === myProfile.id || (myProfile.userId && t.assigneeUid === myProfile.userId)
    );
  }, [tasks, isSupervisionPreview, myProfile]);

  const scopedReports = useMemo(() => {
    if (!isSupervisionPreview) return reports;
    if (!myProfile) return [];
    return reports.filter(
      (r) => r.workerId === myProfile.id || (myProfile.userId && r.workerUid === myProfile.userId)
    );
  }, [reports, isSupervisionPreview, myProfile]);

  const scopedReviews = useMemo(() => {
    if (!isSupervisionPreview) return reviews;
    if (!myProfile) return [];
    return reviews.filter((r) => r.workerId === myProfile.id);
  }, [reviews, isSupervisionPreview, myProfile]);

  const scopedNotifications = useMemo(() => {
    if (!isSupervisionPreview) return notifications;
    if (!myProfile?.userId) return [];
    return notifications.filter((n) => n.userId === myProfile.userId);
  }, [notifications, isSupervisionPreview, myProfile?.userId]);

  const scopedPositionRequests = useMemo(() => {
    if (!isSupervisionPreview) return positionRequests;
    if (!myProfile) return [];
    return positionRequests.filter(
      (r) => r.workerId === myProfile.id || (myProfile.userId && r.workerUid === myProfile.userId)
    );
  }, [positionRequests, isSupervisionPreview, myProfile]);

  const pendingPositionReqCount = scopedPositionRequests.filter(
    (r) => r.status === 'pending' && (isSupervisionPreview || r.workerUid === user?.uid)
  ).length;
  const primaryTeam =
    teams.find((t) => t.id === myProfile?.teamId) ||
    teams.find((t) => t.type === 'permanent' && Boolean(myProfile?.id) && (t.memberIds || []).includes(myProfile!.id)) ||
    null;
  const myConstats = useMemo(() => {
    if (!isSupervisionPreview) {
      return constats.filter((c) => c.assignedWorkerUid === user?.uid);
    }
    if (!myProfile) return [];
    return constats.filter(
      (c) => c.assignedWorkerId === myProfile.id || (myProfile.userId && c.assignedWorkerUid === myProfile.userId)
    );
  }, [constats, isSupervisionPreview, myProfile, user?.uid]);
  const pendingConstatsCount = myConstats.filter(
    (c) => c.status === 'assigned' || c.status === 'rescheduled'
  ).length;
  const currentMissions = scopedAssignments.filter((a) => !['validated', 'closed'].includes(a.status));
  const pastMissions = scopedAssignments.filter((a) => ['validated', 'closed'].includes(a.status));
  const openTasks = scopedTasks.filter((t) => t.status !== 'approved');
  const unreadNotifs = scopedNotifications.filter((n) => !n.read);

  const visibleReviews = useMemo(
    () => scopedReviews.filter((r) => r.moderationStatus !== 'hidden'),
    [scopedReviews]
  );

  const avgScore = useMemo(() => {
    if (!visibleReviews.length) return '—';
    const sum = visibleReviews.reduce((s, r) => s + (r.ratings?.overall || 0), 0);
    return (sum / visibleReviews.length).toFixed(1);
  }, [visibleReviews]);

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'open') return openTasks;
    if (taskFilter === 'blocked') return scopedTasks.filter((t) => t.status === 'blocked');
    if (taskFilter === 'approved') return scopedTasks.filter((t) => t.status === 'approved');
    return scopedTasks;
  }, [scopedTasks, openTasks, taskFilter]);

  const pagedReports = useMemo(() => {
    const start = (reportsPage - 1) * REPORTS_PAGE_SIZE;
    return scopedReports.slice(start, start + REPORTS_PAGE_SIZE);
  }, [scopedReports, reportsPage]);

  const headerPhotoSrc = isSupervisionPreview && myProfile
    ? myProfile.photoUrl || ''
    : myProfile?.photoUrl || userProfile?.photoUrl || user?.photoURL || '';
  useEffect(() => {
    setHeaderAvatarError(false);
  }, [headerPhotoSrc]);

  const assignedTemporaryTeams = useMemo(() => {
    if (!myProfile?.id) return [];
    const tempIds = new Set(myProfile.temporaryTeamIds || []);
    return teams.filter(
      (t) =>
        t.type === 'temporary' &&
        (tempIds.has(t.id) || (t.memberIds || []).includes(myProfile.id))
    );
  }, [teams, myProfile?.id, myProfile?.temporaryTeamIds]);

  const assignedProjects = useMemo(() => {
    const map = new Map<
      string,
      {
        projectId: string;
        projectName: string;
        missionCount: number;
        taskCount: number;
        activeCount: number;
        nextDueDate: string;
      }
    >();
    scopedAssignments.forEach((a) => {
      if (!a.projectId) return;
      const existing = map.get(a.projectId) || {
        projectId: a.projectId,
        projectName: a.projectName || a.projectId,
        missionCount: 0,
        taskCount: 0,
        activeCount: 0,
        nextDueDate: '',
      };
      existing.missionCount += 1;
      if (!['validated', 'closed'].includes(a.status)) existing.activeCount += 1;
      if (a.dueDate && (!existing.nextDueDate || a.dueDate < existing.nextDueDate)) {
        existing.nextDueDate = a.dueDate;
      }
      map.set(a.projectId, existing);
    });
    scopedTasks.forEach((t) => {
      if (!t.projectId) return;
      const existing = map.get(t.projectId) || {
        projectId: t.projectId,
        projectName: t.projectId,
        missionCount: 0,
        taskCount: 0,
        activeCount: 0,
        nextDueDate: '',
      };
      existing.taskCount += 1;
      if (t.status !== 'approved') existing.activeCount += 1;
      if (t.dueDate && (!existing.nextDueDate || t.dueDate < existing.nextDueDate)) {
        existing.nextDueDate = t.dueDate;
      }
      map.set(t.projectId, existing);
    });
    return Array.from(map.values());
  }, [scopedAssignments, scopedTasks]);

  const scheduleItems = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'constat' | 'mission' | 'task';
      date: string;
      timeLabel: string;
      title: string;
      subtitle: string;
      statusLabel: string;
      tone: BadgeTone;
      targetTab: WorkerSection;
    }> = [];

    myConstats
      .filter((c) => c.status === 'assigned' || c.status === 'rescheduled')
      .forEach((c) => {
        items.push({
          id: `cst_${c.id}`,
          kind: 'constat',
          date: c.proposedDate || '9999-12-31',
          timeLabel: c.proposedDate ? `${c.dayLabel} ${c.proposedDate} · ${c.timeSlot}` : c.timeSlot,
          title: `Constat ${c.constatCode} — ${c.serviceType}`,
          subtitle: c.siteLocation,
          statusLabel: c.status === 'rescheduled' ? 'Reprogrammé' : 'Constat D1',
          tone: 'warning',
          targetTab: 'missions',
        });
      });

    currentMissions.forEach((m) => {
      items.push({
        id: `mis_${m.id}`,
        kind: 'mission',
        date: m.startDate || m.dueDate || '9999-12-31',
        timeLabel:
          m.startDate || m.dueDate
            ? `${m.startDate || '—'} → ${m.dueDate || '—'}`
            : 'Dates à confirmer',
        title: `${m.missionCode} · ${m.title}`,
        subtitle: m.projectName || 'Chantier ICDD',
        statusLabel: MISSION_STATUS_LABELS[m.status] || m.status,
        tone: MISSION_TONE[m.status] || 'info',
        targetTab: 'missions',
      });
    });

    openTasks.forEach((t) => {
      items.push({
        id: `tsk_${t.id}`,
        kind: 'task',
        date: t.dueDate || '9999-12-31',
        timeLabel: t.dueDate ? `Échéance : ${t.dueDate}` : 'Sans échéance',
        title: t.title,
        subtitle: `Priorité : ${t.priority}`,
        statusLabel: TASK_STATUS_LABELS[t.status] || t.status,
        tone: TASK_TONE[t.status] || 'neutral',
        targetTab: 'tasks',
      });
    });

    return items.sort((a, b) => a.date.localeCompare(b.date));
  }, [myConstats, currentMissions, openTasks]);

  const handleUploadPhoto = async (slot: 'before' | 'after', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'worker-reports');
      if (slot === 'before') setRepBeforeUrl(res.url);
      else setRepAfterUrl(res.url);
      onNotify(
        res.source === 'supabase'
          ? 'Photo téléversée avec succès.'
          : 'Photo ajoutée.'
      );
    } catch {
      onNotify('Erreur lors du téléversement de la photo.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleSubmitReport = async () => {
    if (!user || !repText.trim() || submitting) return;
    const mission =
      scopedAssignments.find((a) => a.id === repMissionId) ||
      (scopedAssignments.length === 1 ? scopedAssignments[0] : undefined);
    if (!mission?.projectId) {
      onNotify('Sélectionnez une mission affectée à un projet avant de soumettre un rapport.');
      setReportStep(0);
      return;
    }
    const resolvedTeamLeadUid = mission.teamLeadUid || primaryTeam?.leadUid;
    setSubmitting(true);
    try {
      await saveReport({
        id: `rep_${Date.now()}`,
        projectId: mission.projectId,
        projectName: mission.projectName || 'Chantier ICDD',
        ...(mission?.id ? { missionId: mission.id } : {}),
        ...(mission?.missionCode ? { missionCode: mission.missionCode } : {}),
        workerId: myProfile?.id || userProfile?.workerId || user.uid,
        workerUid: user.uid,
        workerProfessionalId: myProfile?.professionalId || '',
        workerName: myProfile?.fullName || userProfile?.displayName || user.displayName || 'Travailleur',
        ...(resolvedTeamLeadUid ? { teamLeadUid: resolvedTeamLeadUid } : {}),
        reportDate: new Date().toISOString().split('T')[0],
        text: repText.trim(),
        ...(repHours && Number.isFinite(Number(repHours)) && Number(repHours) >= 0
          ? { hoursSpent: Number(repHours) }
          : {}),
        materialsUsed: repMaterials.trim(),
        issuesReported: repIssues.trim(),
        beforeMediaUrls: repBeforeUrl.trim() ? [repBeforeUrl.trim()] : [],
        afterMediaUrls: repAfterUrl.trim() ? [repAfterUrl.trim()] : [],
        mediaUrls: [repBeforeUrl.trim(), repAfterUrl.trim()].filter(Boolean),
        progressPercentage: repProgress,
        status: 'pending',
      });
      setRepText('');
      setRepIssues('');
      setRepMaterials('');
      setRepBeforeUrl('');
      setRepAfterUrl('');
      setRepHours('');
      setReportStep(0);
      onNotify('Rapport soumis pour vérification au chef d’équipe.');
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la soumission du rapport.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedReportMission =
    scopedAssignments.find((a) => a.id === repMissionId) ||
    (scopedAssignments.length === 1 ? scopedAssignments[0] : undefined);

  const reportCanProceed =
    reportStep === 0
      ? Boolean(selectedReportMission?.projectId)
      : reportStep === 1
        ? Boolean(repText.trim())
        : Boolean(selectedReportMission?.projectId && repText.trim());

  const handleSubmitSkill = async () => {
    if (!myProfile || !skillName.trim() || declaringSkill) return;
    setDeclaringSkill(true);
    try {
      await declareWorkerSkill({
        worker: myProfile,
        skillName: skillName.trim(),
        tradeId: myProfile.primaryTradeId,
        level: skillLevel,
        evidenceNote: skillEvidenceNote.trim() || undefined,
        evidenceUrl: skillEvidenceUrl.trim() || undefined,
      });
      setSkillName('');
      setSkillEvidenceNote('');
      setSkillEvidenceUrl('');
      setSkillStep(0);
      onNotify('Compétence déclarée/documentée et soumise pour validation.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la déclaration.');
    } finally {
      setDeclaringSkill(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Supervision Cleanup Notice if leftover test worker documents exist in Firestore */}
      {isSupervisionReader && profileResolution.detectedTestWorkers.length > 0 && (
        <AlertBanner tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span>
              {profileResolution.detectedTestWorkers.length} fiche(s) de test détectée(s) et masquée(s) automatiquement :{' '}
              <strong>
                {profileResolution.detectedTestWorkers
                  .map((w) => `${w.fullName}${w.professionalId ? ` (${w.professionalId})` : ''}`)
                  .join(', ')}
              </strong>
              .
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {profileResolution.detectedTestWorkers.map((tw) => (
                <button
                  key={tw.id}
                  type="button"
                  disabled={deletingTestWorkerId === tw.id}
                  onClick={async () => {
                    setDeletingTestWorkerId(tw.id);
                    try {
                      await deleteWorker(tw.id);
                      onNotify(`Fiche test « ${tw.fullName} » supprimée.`);
                    } catch (err) {
                      onNotify(
                        err instanceof Error
                          ? err.message
                          : 'Impossible de supprimer cette fiche test.'
                      );
                    } finally {
                      setDeletingTestWorkerId(null);
                    }
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {deletingTestWorkerId === tw.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  <span>Supprimer « {tw.fullName} »</span>
                </button>
              ))}
            </div>
          </div>
        </AlertBanner>
      )}

      {/* Owner/DG Supervision Selector */}
      {isSupervisionPreview && (
        <div className="p-4 rounded-[22px] bg-slate-950/78 border border-emerald-400/25 flex flex-wrap items-center justify-between gap-3">
          <div className="text-slate-300">
            <strong className="text-emerald-300">Supervision direction</strong> · Aperçu d’une fiche travailleur réelle :
          </div>
          {profileResolution.realWorkers.length > 0 ? (
            <select
              aria-label="Sélectionner un travailleur réel à superviser"
              value={myProfile?.id || ''}
              onChange={(e) => setSelectedSupervisionWorkerId(e.target.value)}
              className={`${ICDD_SELECT_CLASS} sm:w-auto sm:min-w-[260px]`}
            >
              {profileResolution.realWorkers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.fullName} {w.professionalId ? `(${w.professionalId})` : ''} —{' '}
                  {w.primaryTradeName || w.functionTitle || 'Personnel ICDD'}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-amber-200 font-semibold">
              Aucun travailleur réel enregistré pour le moment.
            </span>
          )}
        </div>
      )}

      {/* Clean Worker Identity Bar */}
      <div className="p-5 rounded-[24px] bg-slate-950/78 backdrop-blur-2xl border border-white/12 shadow-[0_18px_45px_rgba(0,0,0,0.38)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {!headerAvatarError && headerPhotoSrc ? (
            <img
              src={headerPhotoSrc}
              alt={myProfile?.fullName || userProfile?.displayName || 'Profil travailleur'}
              loading="lazy"
              className="w-14 h-14 rounded-2xl object-cover border border-white/20 shrink-0 bg-slate-900"
              referrerPolicy="no-referrer"
              onError={() => setHeaderAvatarError(true)}
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-400 text-slate-950 flex items-center justify-center font-display text-lg font-extrabold shrink-0">
              {(myProfile?.fullName || userProfile?.displayName || user?.email || 'T')
                .charAt(0)
                .toUpperCase()}
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-lg font-extrabold text-white truncate">
                {myProfile?.fullName || userProfile?.displayName || user?.email}
              </h2>
              {(myProfile?.availability || myProfile?.status === 'on_leave') && (() => {
                const avail = myProfile.availability || (myProfile.status === 'on_leave' ? 'on_leave' : 'available');
                const tone: BadgeTone = avail === 'available' ? 'success' : avail === 'busy' ? 'warning' : 'danger';
                return (
                  <StatusBadge tone={tone}>
                    {WORKER_AVAILABILITY_LABELS[avail] || avail}
                  </StatusBadge>
                );
              })()}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-300">
              {myProfile?.professionalId && (
                <>
                  <span className="font-mono font-bold text-emerald-300">{myProfile.professionalId}</span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                </>
              )}
              <span>
                {myProfile?.primaryTradeCode ? `[${myProfile.primaryTradeCode}] ` : ''}
                {myProfile?.primaryTradeName || myProfile?.functionTitle || 'Personnel ICDD'}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>
                Équipe :{' '}
                <strong className="text-white">
                  {primaryTeam?.name || myProfile?.primaryTeamName || 'Non rattachée'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          {scheduleItems[0] && (
            <button
              type="button"
              onClick={() => setSection(scheduleItems[0].targetTab)}
              className="hidden sm:inline-flex min-h-[42px] items-center gap-1.5 px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Prochaine intervention</span>
            </button>
          )}
          <div className="text-right shrink-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
              Note avis
            </div>
            <div className="font-display text-lg font-extrabold text-amber-300 tabular-nums">
              {avgScore} / 5 ★
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">{visibleReviews.length} avis</div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <TabStrip
        ariaLabel="Navigation espace travailleur"
        activeId={section}
        accent="emerald"
        onSelect={(id) => setSection(id as WorkerSection)}
        items={[
          { id: 'home', label: 'Planning', icon: Home, badge: unreadNotifs.length },
          {
            id: 'missions',
            label: 'Missions & Constats',
            icon: Compass,
            badge: currentMissions.length + pendingConstatsCount,
          },
          { id: 'tasks', label: 'Tâches & Rapports', icon: CheckSquare, badge: openTasks.length },
          { id: 'team', label: 'Mon équipe', icon: Users, badge: assignedProjects.length || undefined },
          { id: 'skills', label: 'Compétences & Avis', icon: Award },
          { id: 'profile', label: 'Mon profil & Photo', icon: UserIcon, badge: pendingPositionReqCount || undefined },
        ]}
      />

      {/* A. PLANNING & NOTIFICATIONS */}
      {section === 'home' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              accent="emerald"
              label="Missions & Constats"
              value={currentMissions.length + pendingConstatsCount}
              sub={`${pendingConstatsCount} constat(s) à faire`}
              icon={<Compass className="w-4 h-4" />}
              onClick={() => setSection('missions')}
            />
            <StatCard
              accent="emerald"
              label="Tâches ouvertes"
              value={openTasks.length}
              tone={openTasks.length > 0 ? 'info' : 'success'}
              icon={<CheckSquare className="w-4 h-4" />}
              onClick={() => setSection('tasks')}
            />
            <StatCard
              accent="emerald"
              label="Rapports soumis"
              value={scopedReports.length}
              icon={<FileText className="w-4 h-4" />}
              onClick={() => setSection('tasks')}
            />
            <StatCard
              accent="emerald"
              label="Missions validées"
              value={pastMissions.length}
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
              onClick={() => setSection('skills')}
            />
          </div>

          <SectionCard
            accent="emerald"
            kicker="01 · Emploi du temps"
            title={`Interventions à venir (${scheduleItems.length})`}
            subtitle="Vos visites de constat, missions actives et tâches classées par date."
          >
            {scheduleItems.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-5 h-5" />}
                title="Aucune intervention planifiée"
                description="Vos constats, missions et tâches apparaîtront ici dès attribution."
              />
            ) : (
              <div className="divide-y divide-white/10">
                {scheduleItems.slice(0, 10).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.targetTab)}
                    className="w-full text-left py-3.5 first:pt-0 last:pb-0 hover:bg-white/[0.03] px-2 -mx-2 rounded-xl transition-colors flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#00D7FF]">
                          <Clock className="w-3 h-3" /> {item.timeLabel}
                        </span>
                        <span className="font-bold text-white truncate">{item.title}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                    </div>
                    <StatusBadge tone={item.tone}>{item.statusLabel}</StatusBadge>
                  </button>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard
            accent="emerald"
            kicker="02 · Alertes"
            title={`Notifications (${unreadNotifs.length} non lue(s))`}
            subtitle="Touchez une alerte pour la marquer comme lue."
          >
            {scopedNotifications.length === 0 ? (
              <EmptyState
                icon={<Bell className="w-5 h-5" />}
                title="Aucune notification pour le moment"
              />
            ) : (
              <div className="space-y-2">
                {scopedNotifications.slice(0, 6).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => !n.read && markAsRead(n.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                      n.read
                        ? 'bg-white/[0.02] border-white/[0.06] text-slate-400'
                        : 'bg-[#005EA6]/20 border-[#00D7FF]/35 text-white hover:bg-[#005EA6]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{n.title}</span>
                      {!n.read && <StatusBadge tone="info">Nouveau</StatusBadge>}
                    </div>
                    <p className="text-[11px] opacity-90 mt-1">{n.message}</p>
                  </button>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* B. MISSIONS & CONSTATS */}
      {section === 'missions' && (
        <div className="space-y-6">
          <SectionCard
            accent="emerald"
            kicker="01 · Constats techniques"
            title={`Mes visites de constat (${myConstats.length})`}
            subtitle="Remplissez votre compte-rendu en 3 étapes simples."
          >
            {myConstats.length === 0 ? (
              <EmptyState
                icon={<CalendarCheck2 className="w-5 h-5" />}
                title="Aucune visite de constat affectée"
                description="Lorsqu’un Project Manager vous affecte à un constat technique (Mardi/Jeudi/Samedi), la fiche apparaît ici."
              />
            ) : (
              <div className="space-y-4">
                {myConstats.map((cst) => {
                  const editable = cst.status === 'assigned' || cst.status === 'rescheduled';
                  const stepIdx = constatStep[cst.id] ?? 0;
                  const measVal = constatMeas[cst.id] ?? cst.measurements ?? '';
                  const obsVal = constatObs[cst.id] ?? cst.observations ?? '';
                  const photoVal = constatPhotoUrl[cst.id] ?? '';
                  const canProceedConstat =
                    stepIdx === 0
                      ? Boolean(measVal.trim())
                      : stepIdx === 1
                        ? Boolean(obsVal.trim())
                        : Boolean(measVal.trim() && obsVal.trim());

                  return (
                    <div
                      key={cst.id}
                      className="p-4 sm:p-5 rounded-2xl bg-white/[0.03] border border-white/12 space-y-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] font-bold text-[#00D7FF]">
                            {cst.constatCode} · Réf. {cst.orderCode}
                          </div>
                          <div className="font-display font-bold text-white text-sm mt-0.5">
                            {cst.serviceType} · {cst.siteLocation}
                          </div>
                        </div>
                        <StatusBadge
                          tone={
                            cst.status === 'validated'
                              ? 'success'
                              : cst.status === 'completed'
                                ? 'info'
                                : 'warning'
                          }
                        >
                          {cst.status}
                        </StatusBadge>
                      </div>

                      <div className="text-[11px] text-slate-400">
                        Créneau : <strong className="text-slate-100">{cst.dayLabel} {cst.proposedDate}</strong> · {cst.timeSlot}
                      </div>

                      <p className="p-3.5 rounded-2xl bg-slate-950/70 border border-white/10 text-slate-200 leading-relaxed">
                        {cst.technicalBrief}
                      </p>

                      {editable ? (
                        <div className="pt-2 border-t border-white/10">
                          <StepFormWizard
                            steps={CONSTAT_STEPS}
                            currentStep={stepIdx}
                            onStepChange={(next) =>
                              setConstatStep((prev) => ({ ...prev, [cst.id]: next }))
                            }
                            canProceed={canProceedConstat}
                            validationMessage={
                              !canProceedConstat
                                ? stepIdx === 0
                                  ? 'Indiquez les mesures relevées sur site.'
                                  : 'Ajoutez vos observations techniques.'
                                : null
                            }
                            submitting={submittingConstatId === cst.id}
                            submitLabel="Soumettre le constat"
                            onSubmit={async () => {
                              setSubmittingConstatId(cst.id);
                              try {
                                await submitConstatReport({
                                  constat: cst,
                                  measurements: measVal,
                                  observations: obsVal,
                                  mediaUrls: photoVal.trim() ? [photoVal.trim()] : cst.mediaUrls,
                                });
                                onNotify(`Compte-rendu constat ${cst.constatCode} transmis.`);
                              } catch (err) {
                                onNotify(
                                  err instanceof Error ? err.message : 'Erreur lors de la soumission.'
                                );
                              } finally {
                                setSubmittingConstatId(null);
                              }
                            }}
                          >
                            {stepIdx === 0 && (
                              <div>
                                <label className={ICDD_LABEL_CLASS}>Mesures relevées sur site *</label>
                                <input
                                  placeholder="Surfaces m², hauteurs, dimensions..."
                                  value={measVal}
                                  onChange={(e) =>
                                    setConstatMeas((prev) => ({ ...prev, [cst.id]: e.target.value }))
                                  }
                                  className={ICDD_INPUT_CLASS}
                                />
                              </div>
                            )}

                            {stepIdx === 1 && (
                              <div>
                                <label className={ICDD_LABEL_CLASS}>Observations techniques *</label>
                                <textarea
                                  rows={3}
                                  placeholder="État des supports, accès, points d’attention..."
                                  value={obsVal}
                                  onChange={(e) =>
                                    setConstatObs((prev) => ({ ...prev, [cst.id]: e.target.value }))
                                  }
                                  className={ICDD_TEXTAREA_CLASS}
                                />
                              </div>
                            )}

                            {stepIdx === 2 && (
                              <div className="space-y-3">
                                <div>
                                  <label className={ICDD_LABEL_CLASS}>Photo du site (URL optionnelle)</label>
                                  <input
                                    type="url"
                                    placeholder="https://..."
                                    value={photoVal}
                                    onChange={(e) =>
                                      setConstatPhotoUrl((prev) => ({ ...prev, [cst.id]: e.target.value }))
                                    }
                                    className={ICDD_INPUT_CLASS}
                                  />
                                </div>
                                <div className="p-3 rounded-2xl bg-slate-950/70 border border-white/10 text-[11px] text-slate-300 space-y-1">
                                  <div><strong>Mesures :</strong> {measVal}</div>
                                  <div><strong>Observations :</strong> {obsVal}</div>
                                </div>
                              </div>
                            )}
                          </StepFormWizard>
                        </div>
                      ) : (
                        (cst.measurements || cst.observations) && (
                          <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-400/25 text-[11px] space-y-1 text-emerald-100">
                            {cst.measurements && <div>Mesures soumises : {cst.measurements}</div>}
                            {cst.observations && <div>Observations : {cst.observations}</div>}
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>

          <SectionCard
            accent="emerald"
            kicker="02 · Interventions actives"
            title={`Mes missions terrain (${currentMissions.length})`}
          >
            {currentMissions.length === 0 ? (
              <EmptyState
                icon={<Compass className="w-5 h-5" />}
                title="Aucune mission active"
                description="Vos prochaines missions terrain apparaîtront ici dès attribution."
              />
            ) : (
              <div className="space-y-3.5">
                {currentMissions.map((m) => (
                  <div key={m.id} className="p-4 sm:p-5 rounded-2xl bg-white/[0.03] border border-white/12 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] font-bold text-[#00D7FF]">{m.missionCode}</div>
                        <h3 className="font-display font-bold text-white text-sm mt-0.5">{m.title}</h3>
                      </div>
                      <StatusBadge tone={MISSION_TONE[m.status] || 'neutral'}>
                        {MISSION_STATUS_LABELS[m.status]}
                      </StatusBadge>
                    </div>
                    <p className="text-slate-200 leading-relaxed bg-slate-950/70 p-3.5 rounded-2xl border border-white/10">
                      {m.instructions || m.description || 'Aucune instruction spécifique.'}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                      <span>Projet : <strong className="text-slate-200">{m.projectName}</strong></span>
                      <span>Début : {m.startDate || '—'}</span>
                      <span>Échéance : <strong className="text-white">{m.dueDate || '—'}</strong></span>
                      <span>Responsable : {m.teamLeadName || m.assignedByName || '—'}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-3 border-t border-white/10">
                      {(m.status === 'assigned' || m.status === 'planned' || m.status === 'returned_for_correction') && (
                        <button
                          type="button"
                          onClick={() =>
                            updateAssignmentStatus(m.id, 'in_progress').then(() => onNotify('Mission démarrée.'))
                          }
                          className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" /> Démarrer
                        </button>
                      )}
                      {m.status === 'in_progress' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateAssignmentStatus(m.id, 'submitted_for_verification').then(() =>
                              onNotify('Mission soumise pour vérification au chef d’équipe.')
                            )
                          }
                          className="min-h-[42px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Soumettre pour vérification
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* B2. MON ÉQUIPE & MES PROJETS */}
      {section === 'team' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <SectionCard
              accent="emerald"
              kicker="01 · Rattachement"
              title="Mon équipe habituelle"
              subtitle="Votre équipe permanente d’affectation."
            >
              {primaryTeam ? (
                <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                  <div className="font-mono text-[10px] font-bold text-[#00D7FF]">{primaryTeam.teamCode}</div>
                  <div className="font-display text-base font-extrabold text-white">{primaryTeam.name}</div>
                  <div className="text-slate-300">Spécialité : {primaryTeam.department || '—'}</div>
                  <div className="text-slate-400">
                    Chef d’équipe : <strong className="text-white">{primaryTeam.leadName || '—'}</strong>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Aucune équipe habituelle rattachée"
                />
              )}
            </SectionCard>

            <SectionCard
              accent="emerald"
              kicker="02 · Renforts chantiers"
              title="Mes équipes temporaires"
              subtitle="Affectations ponctuelles sur vos chantiers."
            >
              {(() => {
                const activeTempMissions = currentMissions.filter((m) => m.temporaryTeamName);
                const tempHistory = (myProfile?.teamHistory || []).filter((h) => h.type === 'temporary');
                if (
                  assignedTemporaryTeams.length === 0 &&
                  activeTempMissions.length === 0 &&
                  tempHistory.length === 0
                ) {
                  return (
                    <EmptyState
                      icon={<Users className="w-5 h-5" />}
                      title="Aucune équipe temporaire enregistrée"
                    />
                  );
                }
                return (
                  <div className="space-y-3">
                    {assignedTemporaryTeams.length > 0 && (
                      <div className="space-y-2">
                        {assignedTemporaryTeams.map((t) => (
                          <div
                            key={t.id}
                            className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="font-bold text-white">{t.name}</div>
                              <div className="text-slate-400 text-[11px]">
                                {t.teamCode} · {t.department || 'Chantier'}
                              </div>
                            </div>
                            <StatusBadge tone="info">Lead : {t.leadName || '—'}</StatusBadge>
                          </div>
                        ))}
                      </div>
                    )}
                    {activeTempMissions.length > 0 && (
                      <div className="space-y-2">
                        {activeTempMissions.map((m) => (
                          <div
                            key={m.id}
                            className="p-3.5 rounded-2xl bg-amber-950/20 border border-amber-400/25 flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="font-bold text-amber-200">{m.temporaryTeamName}</div>
                              <div className="text-slate-300 text-[11px]">
                                Mission {m.missionCode} · {m.projectName}
                              </div>
                            </div>
                            <StatusBadge tone="warning">Lead : {m.teamLeadName || '—'}</StatusBadge>
                          </div>
                        ))}
                      </div>
                    )}
                    {tempHistory.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-white/10">
                        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                          Historique
                        </div>
                        {tempHistory.map((h, idx) => (
                          <div
                            key={`${h.teamId}-${idx}`}
                            className="py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-slate-200">
                              <span className="font-mono text-[#00D7FF] mr-1">{h.teamCode}</span>
                              {h.teamName}
                              {h.missionCode ? ` · ${h.missionCode}` : ''}
                            </span>
                            <span className="font-mono text-slate-400">
                              {h.startDate} → {h.endDate || 'En cours'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </SectionCard>
          </div>

          <SectionCard
            accent="emerald"
            kicker="03 · Chantiers"
            title={`Projets auxquels je participe (${assignedProjects.length})`}
          >
            {assignedProjects.length === 0 ? (
              <EmptyState
                icon={<Briefcase className="w-5 h-5" />}
                title="Aucun projet affecté pour le moment"
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {assignedProjects.map((p) => (
                  <div
                    key={p.projectId}
                    className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{p.projectName}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        {p.missionCount} mission(s) · {p.taskCount} tâche(s)
                        {p.nextDueDate ? ` · Échéance ${p.nextDueDate}` : ''}
                      </div>
                    </div>
                    <StatusBadge tone={p.activeCount > 0 ? 'info' : 'success'}>
                      {p.activeCount > 0 ? `${p.activeCount} actif(s)` : 'Clôturé'}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* C. TÂCHES & RAPPORTS (3-step wizard for Report submission) */}
      {section === 'tasks' && (
        <div className="space-y-6">
          <SectionCard
            accent="emerald"
            kicker="01 · Mes tâches"
            title={`Tâches assignées (${filteredTasks.length})`}
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'open', label: `Ouvertes (${openTasks.length})` },
                    { id: 'blocked', label: `Bloquées (${scopedTasks.filter((t) => t.status === 'blocked').length})` },
                    { id: 'approved', label: `Validées (${scopedTasks.filter((t) => t.status === 'approved').length})` },
                    { id: 'all', label: `Toutes (${scopedTasks.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTaskFilter(f.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-2xl text-xs font-bold cursor-pointer transition-colors border ${
                      taskFilter === f.id
                        ? 'bg-[#005EA6] text-white border-[#00D7FF]/45'
                        : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/[0.08]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredTasks.length === 0 ? (
                <EmptyState
                  icon={<CheckSquare className="w-5 h-5" />}
                  title="Aucune tâche dans ce filtre"
                />
              ) : (
                <div className="divide-y divide-white/10">
                  {filteredTasks.map((t) => (
                    <div key={t.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white text-sm">{t.title}</span>
                            <StatusBadge tone={TASK_TONE[t.status] || 'neutral'}>
                              {TASK_STATUS_LABELS[t.status]}
                            </StatusBadge>
                          </div>
                          {(t.instructions || t.description) && (
                            <p className="text-slate-300 text-[11px]">{t.instructions || t.description}</p>
                          )}
                          <div className="text-slate-400 text-[11px]">
                            Priorité : <strong className="text-slate-200">{t.priority}</strong> · Échéance : {t.dueDate || '—'}
                          </div>
                          {t.blockerReason && (
                            <p className="text-rose-300 text-[11px] flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Blocage : {t.blockerReason}
                            </p>
                          )}
                        </div>

                        {t.status !== 'approved' && (
                          <div className="flex flex-wrap gap-2 shrink-0">
                            {t.status !== 'in_progress' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateTaskStatus(t.id, 'in_progress').then(() => onNotify('Tâche en cours.'))
                                }
                                className="min-h-[38px] px-3 py-1.5 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold cursor-pointer"
                              >
                                Commencer
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setBlockingTaskId(t.id);
                                setBlockerReason(t.blockerReason || '');
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-2xl bg-rose-600/80 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <AlertCircle className="w-3.5 h-3.5" /> Bloquer
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateTaskStatus(t.id, 'pending_validation').then(() =>
                                  onNotify('Tâche déclarée terminée (en attente de validation).')
                                )
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                            >
                              Terminer
                            </button>
                          </div>
                        )}
                      </div>

                      {blockingTaskId === t.id && (
                        <div className="flex flex-col sm:flex-row gap-2 pt-2">
                          <input
                            autoFocus
                            aria-label="Motif du blocage"
                            placeholder="Expliquez la difficulté rencontrée sur le terrain *"
                            value={blockerReason}
                            onChange={(e) => setBlockerReason(e.target.value)}
                            className={ICDD_INPUT_CLASS}
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await updateTaskStatus(
                                t.id,
                                'blocked',
                                blockerReason.trim() || 'Blocage signalé sur le terrain'
                              );
                              setBlockingTaskId(null);
                              setBlockerReason('');
                              onNotify('Blocage signalé au chef d’équipe.');
                            }}
                            className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600 text-white font-bold cursor-pointer shrink-0"
                          >
                            Confirmer
                          </button>
                          <button
                            type="button"
                            onClick={() => setBlockingTaskId(null)}
                            className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] text-slate-300 cursor-pointer shrink-0"
                          >
                            Annuler
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard
            accent="emerald"
            kicker="02 · Compte-rendu en 3 étapes"
            title="Soumettre un rapport d’activité"
            subtitle="Transmis à votre chef d’équipe pour vérification avant validation technique."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmitReport();
              }}
            >
              <StepFormWizard
                steps={REPORT_STEPS}
                currentStep={reportStep}
                onStepChange={setReportStep}
                canProceed={reportCanProceed}
                validationMessage={
                  !reportCanProceed
                    ? reportStep === 0
                      ? 'Sélectionnez une mission affectée pour continuer.'
                      : 'Décrivez brièvement les travaux réalisés.'
                    : null
                }
                submitting={submitting}
                submitLabel="Soumettre le rapport"
                onSubmit={handleSubmitReport}
              >
                {reportStep === 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className={ICDD_LABEL_CLASS}>Mission concernée *</label>
                      <select
                        aria-label="Mission concernée"
                        value={repMissionId}
                        onChange={(e) => setRepMissionId(e.target.value)}
                        className={ICDD_SELECT_CLASS}
                      >
                        <option value="">-- Sélectionner une mission --</option>
                        {scopedAssignments.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.missionCode} · {a.title} ({a.projectName})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Avancement constaté</label>
                      <div className="min-h-[44px] flex items-center gap-3 px-4 py-2 rounded-2xl bg-slate-950/90 border border-white/15">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          aria-label="Pourcentage d’avancement"
                          value={repProgress}
                          onChange={(e) => setRepProgress(Number(e.target.value))}
                          className="flex-1 accent-[#00D7FF]"
                        />
                        <span className="font-mono font-bold text-[#00D7FF] w-11 text-right tabular-nums">
                          {repProgress}%
                        </span>
                      </div>
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Temps consacré (heures)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        aria-label="Heures consacrées"
                        value={repHours}
                        onChange={(e) => setRepHours(e.target.value)}
                        placeholder="Ex. 4.5"
                        className={ICDD_INPUT_CLASS}
                      />
                    </div>
                  </div>
                )}

                {reportStep === 1 && (
                  <div className="space-y-4">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Travaux réalisés & observations *</label>
                      <textarea
                        required
                        rows={3}
                        value={repText}
                        onChange={(e) => setRepText(e.target.value)}
                        placeholder="Décrivez précisément l’avancement de votre intervention..."
                        className={ICDD_TEXTAREA_CLASS}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Matériaux utilisés (optionnel)</label>
                        <input
                          value={repMaterials}
                          onChange={(e) => setRepMaterials(e.target.value)}
                          placeholder="Ciment, peinture, câbles..."
                          className={ICDD_INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Difficultés rencontrées (optionnel)</label>
                        <input
                          value={repIssues}
                          onChange={(e) => setRepIssues(e.target.value)}
                          placeholder="Accès, outillage, retard..."
                          className={ICDD_INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {reportStep === 2 && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Photo avant travaux</label>
                        <div className="flex gap-2">
                          <input
                            type="url"
                            value={repBeforeUrl}
                            onChange={(e) => setRepBeforeUrl(e.target.value)}
                            placeholder="Lien ou téléversement →"
                            className={ICDD_INPUT_CLASS}
                          />
                          <label className="min-h-[44px] px-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-white inline-flex items-center justify-center cursor-pointer shrink-0">
                            {uploadingSlot === 'before' ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Upload className="w-4 h-4 text-[#00D7FF]" />
                            )}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              aria-label="Téléverser photo avant"
                              onChange={(e) => handleUploadPhoto('before', e)}
                            />
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className={ICDD_LABEL_CLASS}>Photo après travaux</label>
                        <div className="flex gap-2">
                          <input
                            type="url"
                            value={repAfterUrl}
                            onChange={(e) => setRepAfterUrl(e.target.value)}
                            placeholder="Lien ou téléversement →"
                            className={ICDD_INPUT_CLASS}
                          />
                          <label className="min-h-[44px] px-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-white inline-flex items-center justify-center cursor-pointer shrink-0">
                            {uploadingSlot === 'after' ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Upload className="w-4 h-4 text-[#00D7FF]" />
                            )}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              aria-label="Téléverser photo après"
                              onChange={(e) => handleUploadPhoto('after', e)}
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 text-[11px] text-slate-300 space-y-1">
                      <div>
                        <strong>Mission :</strong> {selectedReportMission?.missionCode} · {selectedReportMission?.title} ({repProgress}%)
                      </div>
                      <div><strong>Résumé :</strong> {repText}</div>
                    </div>
                  </div>
                )}
              </StepFormWizard>
            </form>
          </SectionCard>

          <SectionCard
            accent="emerald"
            kicker="03 · Historique"
            title={`Mes rapports (${scopedReports.length})`}
          >
            {scopedReports.length === 0 ? (
              <EmptyState icon={<FileText className="w-5 h-5" />} title="Aucun rapport soumis" />
            ) : (
              <div className="divide-y divide-white/10">
                {pagedReports.map((r) => (
                  <div key={r.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-white">
                        {r.projectName || r.projectId} · <span className="font-mono text-slate-400 font-normal">{r.reportDate || '—'}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge tone="accent" mono>{r.progressPercentage}%</StatusBadge>
                        <StatusBadge
                          tone={
                            r.status === 'approved'
                              ? 'success'
                              : r.status === 'verified'
                                ? 'info'
                                : r.status === 'returned_for_correction' || r.status === 'rejected'
                                  ? 'danger'
                                  : 'warning'
                          }
                        >
                          {REPORT_STATUS_LABELS[r.status]}
                        </StatusBadge>
                      </div>
                    </div>
                    <p className="text-slate-300 leading-relaxed">{r.text}</p>
                    {r.issuesReported && (
                      <p className="text-rose-300 text-[11px]">Difficulté : {r.issuesReported}</p>
                    )}
                    {r.mediaUrls && r.mediaUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {r.mediaUrls.map((u, idx) => (
                          <img
                            key={`${u}-${idx}`}
                            src={u}
                            alt={`Photo rapport ${idx + 1}`}
                            loading="lazy"
                            className="w-16 h-12 rounded-xl object-cover border border-white/15"
                          />
                        ))}
                      </div>
                    )}
                    {r.verificationNotes && (
                      <p className="text-amber-300 text-[11px]">Note Team Lead : {r.verificationNotes}</p>
                    )}
                    {r.validationNotes && (
                      <p className="text-emerald-300 text-[11px]">Note PM : {r.validationNotes}</p>
                    )}
                  </div>
                ))}
                <PaginationBar
                  page={reportsPage}
                  pageSize={REPORTS_PAGE_SIZE}
                  totalItems={scopedReports.length}
                  onPageChange={setReportsPage}
                  label="rapports"
                />
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* E. COMPÉTENCES, ÉVALUATIONS & HISTORIQUE */}
      {section === 'skills' && (() => {
        const todayIso = new Date().toISOString().slice(0, 10);
        const catalogSkills = Array.from(
          new Set(
            (trades.length > 0 ? trades : DEFAULT_SEED_TRADES).flatMap((t) => t.associatedSkills || [])
          )
        );
        const records = myProfile?.skillRecords || [];
        const myPositionRequests = scopedPositionRequests.filter(
          (r) => isSupervisionPreview || r.workerUid === user?.uid
        );
        return (
          <div className="space-y-6">
            <SectionCard
              accent="emerald"
              kicker="01 · Poste actuel"
              title="Responsabilités & évolution de poste"
              action={
                <button
                  type="button"
                  onClick={() => setSection('profile')}
                  className="min-h-[40px] px-3.5 py-2 rounded-2xl bg-[#005EA6]/25 hover:bg-[#005EA6]/40 border border-[#00D7FF]/35 text-[#00D7FF] text-xs font-bold cursor-pointer"
                >
                  Demander un changement de poste
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10">
                <div className="p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Métier officiel</div>
                  <div className="text-sm font-bold text-white mt-1">
                    {myProfile?.primaryTradeName || myProfile?.functionTitle || 'Personnel ICDD'}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Équipe habituelle</div>
                  <div className="text-sm font-bold text-[#00D7FF] mt-1">
                    {primaryTeam?.name || myProfile?.primaryTeamName || 'Non rattachée'}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Demandes</div>
                  <div className="text-sm font-bold text-amber-200 mt-1 tabular-nums">
                    {myPositionRequests.length === 0
                      ? 'Aucune demande'
                      : `${myPositionRequests.length} (${pendingPositionReqCount} en attente)`}
                  </div>
                </div>
              </div>
            </SectionCard>

            {myProfile && myProfile.userId === user?.uid && (
              <SectionCard
                accent="emerald"
                kicker="02 · Nouvelle compétence"
                title="Déclarer une compétence"
                subtitle="Validée ensuite par un Project Manager, le DG ou le Propriétaire."
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSubmitSkill();
                  }}
                >
                  <StepFormWizard
                    steps={SKILL_STEPS}
                    currentStep={skillStep}
                    onStepChange={setSkillStep}
                    canProceed={Boolean(skillName.trim())}
                    validationMessage={
                      !skillName.trim() ? 'Indiquez l’intitulé de la compétence.' : null
                    }
                    submitting={declaringSkill}
                    submitLabel="Soumettre la compétence"
                    onSubmit={handleSubmitSkill}
                  >
                    {skillStep === 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className={ICDD_LABEL_CLASS}>Intitulé de la compétence *</label>
                          <input
                            required
                            list="worker-catalog-skills"
                            placeholder="Ex. Pose staff décoratif, câblage LED..."
                            value={skillName}
                            onChange={(e) => setSkillName(e.target.value)}
                            className={ICDD_INPUT_CLASS}
                          />
                          <datalist id="worker-catalog-skills">
                            {catalogSkills.map((sk) => (
                              <option key={sk} value={sk} />
                            ))}
                          </datalist>
                        </div>
                        <div>
                          <label className={ICDD_LABEL_CLASS}>Niveau estimé</label>
                          <select
                            aria-label="Niveau estimé"
                            value={skillLevel}
                            onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
                            className={ICDD_SELECT_CLASS}
                          >
                            <option value="junior">Junior</option>
                            <option value="intermediaire">Intermédiaire</option>
                            <option value="senior">Senior</option>
                            <option value="expert">Expert</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {skillStep === 1 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className={ICDD_LABEL_CLASS}>Référence / justificatif (optionnel)</label>
                          <input
                            placeholder="Certificat, chantier réalisé..."
                            value={skillEvidenceNote}
                            onChange={(e) => setSkillEvidenceNote(e.target.value)}
                            className={ICDD_INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={ICDD_LABEL_CLASS}>Lien attestation (URL optionnelle)</label>
                          <input
                            type="url"
                            placeholder="https://..."
                            value={skillEvidenceUrl}
                            onChange={(e) => setSkillEvidenceUrl(e.target.value)}
                            className={ICDD_INPUT_CLASS}
                          />
                        </div>
                      </div>
                    )}
                  </StepFormWizard>
                </form>
              </SectionCard>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <SectionCard
                accent="emerald"
                kicker="03 · Statuts"
                title={`Cycle de vie (${records.length || myProfile?.skills?.length || 0})`}
              >
                {records.length > 0 ? (
                  <div className="divide-y divide-white/10">
                    {records.map((rec) => {
                      const eff = getEffectiveSkillStatus(rec, todayIso);
                      const tone: BadgeTone =
                        eff === 'validated'
                          ? 'success'
                          : eff === 'verified'
                            ? 'info'
                            : eff === 'documented'
                              ? 'accent'
                              : eff === 'rejected' || eff === 'expired'
                                ? 'danger'
                                : 'neutral';
                      return (
                        <div key={rec.skillId || rec.skillName} className="py-3 first:pt-0 last:pb-0 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-white">{rec.skillName}</span>
                            <StatusBadge tone={tone}>
                              {WORKER_SKILL_STATUS_LABELS[eff] || eff}
                            </StatusBadge>
                          </div>
                          {rec.evidenceNote && (
                            <p className="text-[11px] text-slate-300">Preuve : {rec.evidenceNote}</p>
                          )}
                          {rec.expiresAt && (
                            <p className="text-[11px] text-amber-300">Expiration : {rec.expiresAt}</p>
                          )}
                          {rec.rejectionReason && eff === 'rejected' && (
                            <p className="text-[11px] text-rose-300">Motif : {rec.rejectionReason}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (myProfile?.skills || []).length === 0 ? (
                  <p className="text-slate-400">Aucune compétence renseignée.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {myProfile!.skills.map((sk) => (
                      <span
                        key={sk}
                        className="px-3 py-1 rounded-xl bg-white/[0.04] border border-white/10 text-slate-200 text-xs"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                )}
              </SectionCard>

              <SectionCard
                accent="emerald"
                kicker="04 · Certifications ICDD"
                title="Compétences validées"
              >
                {(myProfile?.verifiedSkills || []).length === 0 ? (
                  <p className="text-slate-400">En attente de validation par la direction technique.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {myProfile!.verifiedSkills!.map((sk) => (
                      <StatusBadge key={sk} tone="success" className="px-3 py-1.5 text-xs">
                        ✓ {sk}
                      </StatusBadge>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>

            <SectionCard
              accent="emerald"
              kicker="05 · Retours terrain"
              title={`Évaluations AFTER_MISSION (${visibleReviews.length})`}
            >
              {visibleReviews.length === 0 ? (
                <EmptyState
                  icon={<Star className="w-5 h-5" />}
                  title="Aucune évaluation enregistrée"
                  description="Les évaluations clients et internes sont publiées après validation de chaque mission."
                />
              ) : (
                <div className="space-y-4">
                  {visibleReviews.map((rev) => (
                    <div key={rev.id} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <StatusBadge tone="accent" mono>{rev.missionCode}</StatusBadge>
                          <StatusBadge tone={rev.reviewType === 'client' ? 'success' : 'info'}>
                            {rev.reviewType === 'client' ? 'Avis client' : 'Évaluation interne'}
                          </StatusBadge>
                        </div>
                        <span className="font-display text-amber-300 font-extrabold text-sm tabular-nums">
                          {rev.ratings.overall}/5 ★
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <HorizontalBarRow label="Qualité" value={rev.ratings.quality} max={5} valueSuffix="/5" colorClass="bg-emerald-400" />
                        <HorizontalBarRow label="Professionnalisme" value={rev.ratings.professionalism} max={5} valueSuffix="/5" colorClass="bg-sky-400" />
                        <HorizontalBarRow label="Ponctualité" value={rev.ratings.punctuality} max={5} valueSuffix="/5" colorClass="bg-amber-400" />
                        <HorizontalBarRow label="Communication" value={rev.ratings.communication} max={5} valueSuffix="/5" colorClass="bg-indigo-400" />
                        <HorizontalBarRow label="Conformité" value={rev.ratings.compliance} max={5} valueSuffix="/5" colorClass="bg-[#00D7FF]" />
                      </div>
                      {rev.comment && (
                        <p className="p-3 rounded-xl bg-slate-950/60 border border-white/10 text-slate-200 italic">
                          “{rev.comment}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <SectionCard accent="emerald" title={`Missions validées (${pastMissions.length})`}>
                {pastMissions.length === 0 ? (
                  <p className="text-slate-400">Aucune mission clôturée pour le moment.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {pastMissions.map((m) => (
                      <div key={m.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                        <span className="text-white font-semibold truncate">
                          <span className="font-mono text-[#00D7FF] mr-1.5">{m.missionCode}</span>
                          {m.title}
                        </span>
                        <StatusBadge tone="success">{MISSION_STATUS_LABELS[m.status]}</StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>

              <SectionCard accent="emerald" title={`Historique des équipes (${myProfile?.teamHistory?.length || 0})`}>
                {(myProfile?.teamHistory || []).length === 0 ? (
                  <p className="text-slate-400">Aucun historique d’équipe enregistré.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {myProfile!.teamHistory!.map((h, i) => (
                      <div key={`${h.teamId}-${i}`} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                        <span className="text-white truncate">
                          <span className="font-mono text-[#00D7FF] mr-1.5">{h.teamCode}</span>
                          {h.teamName}{' '}
                          <span className="text-slate-400">
                            ({h.type === 'permanent' ? 'habituelle' : 'temporaire'})
                          </span>
                        </span>
                        <span className="text-slate-400 font-mono text-[11px] shrink-0">
                          {h.startDate} → {h.endDate || 'En cours'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          </div>
        );
      })()}

      {/* I. MON PROFIL PROFESSIONNEL */}
      {section === 'profile' && (
        <WorkerProfilePanel
          worker={myProfile}
          primaryTeam={primaryTeam}
          allTeams={teams}
          trades={trades}
          assignments={scopedAssignments}
          reviews={scopedReviews}
          positionRequests={scopedPositionRequests}
          onUpdateMyWorkerProfile={updateMyWorkerProfile}
          onSubmitPositionRequest={submitPositionRequest}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
