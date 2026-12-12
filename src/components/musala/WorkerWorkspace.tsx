import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Bell,
  Briefcase,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  Compass,
  FileText,
  Home,
  Loader2,
  Play,
  Send,
  Star,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  CalendarCheck2,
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
  PaginationBar,
  SectionCard,
  StatCard,
  StatusBadge,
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
  const [submittingConstatId, setSubmittingConstatId] = useState<string | null>(null);

  // Report submission form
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

  // Skill self-declaration / documentary evidence form (cannot self-validate)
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
          : 'Photo ajoutée (mode aperçu local).'
      );
    } catch {
      onNotify('Erreur lors du téléversement de la photo.');
    } finally {
      setUploadingSlot(null);
      e.target.value = '';
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !repText.trim()) return;
    const mission =
      scopedAssignments.find((a) => a.id === repMissionId) ||
      (scopedAssignments.length === 1 ? scopedAssignments[0] : undefined);
    if (!mission?.projectId) {
      onNotify('Sélectionnez une mission affectée à un projet avant de soumettre un rapport.');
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
      onNotify('Rapport soumis pour vérification au chef d’équipe.');
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la soumission du rapport.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Supervision Cleanup Notice if leftover test worker documents exist in Firestore */}
      {isSupervisionReader && profileResolution.detectedTestWorkers.length > 0 && (
        <AlertBanner tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span>
              {profileResolution.detectedTestWorkers.length} fiche(s) de test détectée(s) et masquée(s) automatiquement de l’espace travailleur :{' '}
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
                      onNotify(`Fiche test « ${tw.fullName} » supprimée de Firestore.`);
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
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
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

      {/* Owner/DG Supervision Selector (real non-test workers only) */}
      {isSupervisionPreview && (
        <div className="p-3.5 rounded-2xl bg-slate-900/75 border border-emerald-400/20 flex flex-wrap items-center justify-between gap-3">
          <div className="text-slate-300">
            <strong className="text-emerald-300">Supervision direction</strong> — Affichage des données réelles d’un travailleur :
          </div>
          {profileResolution.realWorkers.length > 0 ? (
            <select
              aria-label="Sélectionner un travailleur réel à superviser"
              value={myProfile?.id || ''}
              onChange={(e) => setSelectedSupervisionWorkerId(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-emerald-400/35 text-white text-xs font-semibold min-w-[240px]"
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
              Aucun travailleur réel enregistré pour le moment (créez-les dans Project Manager → Travailleurs).
            </span>
          )}
        </div>
      )}

      {/* Worker Identity & Quick Action Card (Carnet Terrain — Émeraude) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-slate-900/90 via-slate-900/85 to-emerald-950/25 border border-emerald-400/25 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {!headerAvatarError && headerPhotoSrc ? (
            <img
              src={headerPhotoSrc}
              alt={myProfile?.fullName || userProfile?.displayName || 'Profil travailleur'}
              loading="lazy"
              className="w-13 h-13 rounded-2xl object-cover border-2 border-emerald-400/50 shrink-0 bg-slate-800"
              referrerPolicy="no-referrer"
              onError={() => setHeaderAvatarError(true)}
            />
          ) : (
            <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-400 text-slate-950 flex items-center justify-center text-base font-black border border-emerald-400/50 shrink-0">
              {(myProfile?.fullName || userProfile?.displayName || user?.email || 'T')
                .charAt(0)
                .toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-extrabold text-white truncate">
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
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-300 mt-0.5">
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
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Prochaine intervention</span>
            </button>
          )}
          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Moyenne avis
            </div>
            <div className="text-lg font-extrabold text-amber-300 tabular-nums">
              {avgScore} / 5 ★
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">{visibleReviews.length} évaluation(s)</div>
          </div>
        </div>
      </div>

      {/* Accessible nav (6 cohesive tabs) */}
      <TabStrip
        ariaLabel="Navigation espace travailleur"
        activeId={section}
        accent="emerald"
        onSelect={(id) => setSection(id as WorkerSection)}
        items={[
          { id: 'home', label: 'Activité & Planning', icon: Home, badge: unreadNotifs.length },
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

      {/* A. ACTIVITÉ & EMPLOI DU TEMPS */}
      {section === 'home' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              accent="emerald"
              label="Missions & Constats"
              value={currentMissions.length + pendingConstatsCount}
              sub={`${pendingConstatsCount} constat(s) à faire`}
              icon={<Compass className="w-4 h-4 text-emerald-400" />}
              onClick={() => setSection('missions')}
            />
            <StatCard
              accent="emerald"
              label="Tâches ouvertes"
              value={openTasks.length}
              tone={openTasks.length > 0 ? 'info' : 'success'}
              icon={<CheckSquare className="w-4 h-4 text-teal-300" />}
              onClick={() => setSection('tasks')}
            />
            <StatCard
              accent="emerald"
              label="Rapports soumis"
              value={scopedReports.length}
              icon={<FileText className="w-4 h-4 text-slate-300" />}
              onClick={() => setSection('tasks')}
            />
            <StatCard
              accent="emerald"
              label="Missions validées"
              value={pastMissions.length}
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              onClick={() => setSection('skills')}
            />
          </div>

          <SectionCard
            accent="emerald"
            title={`Mon emploi du temps (${scheduleItems.length})`}
            subtitle="Vue chronologique de vos constats D1, missions actives et tâches à réaliser"
          >
            {scheduleItems.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-5 h-5" />}
                title="Aucune intervention planifiée"
                description="Vos visites de constat, missions et tâches avec leurs créneaux apparaîtront ici."
              />
            ) : (
              <div className="space-y-2">
                {scheduleItems.slice(0, 10).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.targetTab)}
                    className="w-full text-left p-3 rounded-xl bg-slate-950/75 hover:bg-slate-950 border border-white/10 transition flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-300">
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
            title={`Notifications récentes (${unreadNotifs.length} non lue(s))`}
            subtitle="Cliquez sur une notification pour la marquer comme lue"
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
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                      n.read
                        ? 'bg-slate-950/40 border-white/[0.06] text-slate-400'
                        : 'bg-sky-950/45 border-sky-400/35 text-white hover:bg-sky-950/65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{n.title}</span>
                      {!n.read && <StatusBadge tone="info">Nouveau</StatusBadge>}
                    </div>
                    <p className="text-[11px] opacity-90 mt-0.5">{n.message}</p>
                  </button>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* B. CONSTATS TERRAIN (inclus dans Missions & Constats) */}
      {section === 'missions' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-amber-300" />
              Mes visites de constat terrain ({myConstats.length})
            </h3>
          </div>
          {myConstats.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck2 className="w-5 h-5" />}
              title="Aucune visite de constat affectée"
              description="Lorsqu’un Project Manager vous affecte à un constat technique (Mardi/Jeudi/Samedi), les instructions du chantier apparaissent ici."
            />
          ) : (
            myConstats.map((cst) => {
              const editable = cst.status === 'assigned' || cst.status === 'rescheduled';
              return (
                <div
                  key={cst.id}
                  className="p-4 sm:p-5 rounded-2xl bg-slate-900/85 border border-white/12 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge tone="accent" mono>{cst.constatCode}</StatusBadge>
                      <span className="font-bold text-white text-sm">
                        {cst.serviceType} · {cst.siteLocation}
                      </span>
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
                    Créneau : <strong className="text-slate-100">{cst.dayLabel} {cst.proposedDate}</strong> ({cst.timeSlot}) · Réf. dossier : <span className="font-mono text-sky-300">{cst.orderCode}</span>
                  </div>

                  <p className="p-3 rounded-xl bg-slate-950/60 border border-white/[0.06] text-slate-200 leading-relaxed">
                    {cst.technicalBrief}
                  </p>

                  {editable ? (
                    <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                      <input
                        placeholder="Mesures relevées sur site (surfaces m², dimensions...) *"
                        value={constatMeas[cst.id] ?? cst.measurements ?? ''}
                        onChange={(e) =>
                          setConstatMeas((prev) => ({ ...prev, [cst.id]: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                      />
                      <textarea
                        rows={2}
                        placeholder="Observations techniques, état des supports, contraintes d’accès... *"
                        value={constatObs[cst.id] ?? cst.observations ?? ''}
                        onChange={(e) =>
                          setConstatObs((prev) => ({ ...prev, [cst.id]: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                      />
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="url"
                          placeholder="Photo du site (URL optionnelle)"
                          value={constatPhotoUrl[cst.id] ?? ''}
                          onChange={(e) =>
                            setConstatPhotoUrl((prev) => ({ ...prev, [cst.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                        />
                        <button
                          type="button"
                          disabled={submittingConstatId === cst.id}
                          onClick={async () => {
                            setSubmittingConstatId(cst.id);
                            try {
                              await submitConstatReport({
                                constat: cst,
                                measurements: constatMeas[cst.id] ?? cst.measurements ?? '',
                                observations: constatObs[cst.id] ?? cst.observations ?? '',
                                mediaUrls: constatPhotoUrl[cst.id]?.trim()
                                  ? [constatPhotoUrl[cst.id].trim()]
                                  : cst.mediaUrls,
                              });
                              onNotify(`Compte-rendu constat ${cst.constatCode} transmis au PM et au Commercial.`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Erreur lors de la soumission.');
                            } finally {
                              setSubmittingConstatId(null);
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {submittingConstatId === cst.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          Soumettre le constat terrain
                        </button>
                      </div>
                    </div>
                  ) : (
                    (cst.measurements || cst.observations) && (
                      <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-[11px] space-y-1 text-emerald-100">
                        {cst.measurements && <div>Mesures soumises : {cst.measurements}</div>}
                        {cst.observations && <div>Observations : {cst.observations}</div>}
                      </div>
                    )
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* B2. MON ÉQUIPE & MES PROJETS (strictement isolé aux affectations du travailleur) */}
      {section === 'team' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard title="Mon équipe habituelle" subtitle="Uniquement votre équipe permanente d’affectation">
              {primaryTeam ? (
                <div className="p-4 rounded-xl bg-slate-950/75 border border-white/10 space-y-2">
                  <StatusBadge tone="accent" mono>{primaryTeam.teamCode}</StatusBadge>
                  <div className="text-base font-extrabold text-white">{primaryTeam.name}</div>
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
              title="Mes équipes temporaires"
              subtitle="Affectations ponctuelles sur vos chantiers uniquement"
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
                            className="p-3.5 rounded-xl bg-sky-950/25 border border-sky-400/25 flex items-center justify-between gap-3"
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
                            className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-400/30 flex items-center justify-between gap-3"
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
                        <div className="text-[11px] font-semibold text-slate-400">
                          Historique des affectations temporaires
                        </div>
                        {tempHistory.map((h, idx) => (
                          <div
                            key={`${h.teamId}-${idx}`}
                            className="p-2.5 rounded-xl bg-slate-950/70 border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-slate-200">
                              <span className="font-mono text-sky-300 mr-1">{h.teamCode}</span>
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
            title={`Projets auxquels je participe (${assignedProjects.length})`}
            subtitle="Liste limitée uniquement aux chantiers où vous avez une mission ou tâche affectée"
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
                    className="p-3.5 rounded-xl bg-slate-950/75 border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{p.projectName}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {p.missionCount} mission(s) · {p.taskCount} tâche(s)
                        {p.nextDueDate ? ` · Prochaine échéance : ${p.nextDueDate}` : ''}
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

      {/* C. MES MISSIONS */}
      {section === 'missions' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-sky-400" />
              Mes missions terrain ({currentMissions.length})
            </h3>
          </div>
          {currentMissions.length === 0 ? (
            <EmptyState
              icon={<Compass className="w-5 h-5" />}
              title="Aucune mission active"
              description="Vos prochaines missions terrain apparaîtront ici dès attribution."
            />
          ) : (
            currentMissions.map((m) => (
              <div key={m.id} className="p-4 sm:p-5 rounded-2xl bg-slate-900/85 border border-white/12 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge tone="accent" mono>{m.missionCode}</StatusBadge>
                    <h3 className="font-bold text-white text-sm">{m.title}</h3>
                  </div>
                  <StatusBadge tone={MISSION_TONE[m.status] || 'neutral'}>
                    {MISSION_STATUS_LABELS[m.status]}
                  </StatusBadge>
                </div>
                <p className="text-slate-200 leading-relaxed bg-slate-950/60 p-3 rounded-xl border border-white/[0.06]">
                  {m.instructions || m.description || 'Aucune instruction spécifique.'}
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span>Projet : <strong className="text-slate-200">{m.projectName}</strong></span>
                  <span>Début : {m.startDate || '—'}</span>
                  <span>Échéance : <strong className="text-white">{m.dueDate || '—'}</strong></span>
                  <span>Responsable : {m.teamLeadName || m.assignedByName || '—'}</span>
                </div>
                <div className="flex flex-wrap gap-2 pt-2.5 border-t border-white/[0.08]">
                  {(m.status === 'assigned' || m.status === 'planned' || m.status === 'returned_for_correction') && (
                    <button
                      type="button"
                      onClick={() =>
                        updateAssignmentStatus(m.id, 'in_progress').then(() => onNotify('Mission démarrée.'))
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Soumettre pour vérification
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* D. MES TÂCHES (strict: no self-approval) */}
      {section === 'tasks' && (
        <div className="space-y-3">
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
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  taskFilter === f.id
                    ? 'bg-[#005EA6] text-white border border-sky-400/50'
                    : 'bg-slate-900 text-slate-300 border border-white/10 hover:bg-slate-800'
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
            filteredTasks.map((t) => (
              <div key={t.id} className="p-4 rounded-2xl bg-slate-900/85 border border-white/12 space-y-2.5">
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
                    <div className="flex flex-wrap gap-1.5 shrink-0">
                      {t.status !== 'in_progress' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateTaskStatus(t.id, 'in_progress').then(() => onNotify('Tâche en cours.'))
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold cursor-pointer"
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
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <AlertCircle className="w-3 h-3" /> Bloquer
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateTaskStatus(t.id, 'pending_validation').then(() =>
                            onNotify('Tâche déclarée terminée (en attente de validation).')
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                      >
                        Terminer
                      </button>
                    </div>
                  )}
                </div>

                {blockingTaskId === t.id && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/[0.08]">
                    <input
                      autoFocus
                      aria-label="Motif du blocage"
                      placeholder="Expliquez la difficulté rencontrée sur le terrain *"
                      value={blockerReason}
                      onChange={(e) => setBlockerReason(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-rose-500/40 text-white"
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
            ))
          )}
        </div>
      )}

      {/* E. COMPÉTENCES, RESPONSABILITÉS, ÉVALUATIONS & HISTORIQUE */}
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
          <div className="space-y-4">
            <SectionCard
              title="Mes responsabilités & évolution de poste"
              subtitle="Rôle opérationnel actuel et suivi de vos demandes de changement de poste"
              action={
                <button
                  type="button"
                  onClick={() => setSection('profile')}
                  className="px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 text-xs font-semibold cursor-pointer"
                >
                  Demander un changement de poste
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-950/75 border border-white/10">
                  <div className="text-[11px] text-slate-400">Métier / Poste officiel</div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    {myProfile?.primaryTradeName || myProfile?.functionTitle || 'Personnel ICDD'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/75 border border-white/10">
                  <div className="text-[11px] text-slate-400">Équipe habituelle</div>
                  <div className="text-sm font-bold text-sky-200 mt-0.5">
                    {primaryTeam?.name || myProfile?.primaryTeamName || 'Non rattachée'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/75 border border-white/10">
                  <div className="text-[11px] text-slate-400">Demandes d’évolution</div>
                  <div className="text-sm font-bold text-amber-200 mt-0.5">
                    {myPositionRequests.length === 0
                      ? 'Aucune demande'
                      : `${myPositionRequests.length} demande(s) (${pendingPositionReqCount} en attente)`}
                  </div>
                </div>
              </div>
            </SectionCard>

            {myProfile && myProfile.userId === user?.uid && (
              <SectionCard
                title="Déclarer ou documenter une compétence"
                subtitle="Votre déclaration reste en statut Déclarée / Documentée jusqu’à validation par un PM, le DG ou le Propriétaire (auto-validation impossible)."
              >
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!myProfile || !skillName.trim()) return;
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
                      onNotify('Compétence déclarée/documentée et soumise pour validation.');
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Erreur lors de la déclaration.');
                    } finally {
                      setDeclaringSkill(false);
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5"
                >
                  <input
                    required
                    list="worker-catalog-skills"
                    placeholder="Intitulé de la compétence *"
                    value={skillName}
                    onChange={(e) => setSkillName(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  />
                  <datalist id="worker-catalog-skills">
                    {catalogSkills.map((sk) => (
                      <option key={sk} value={sk} />
                    ))}
                  </datalist>
                  <select
                    aria-label="Niveau estimé"
                    value={skillLevel}
                    onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  >
                    <option value="junior">Junior</option>
                    <option value="intermediaire">Intermédiaire</option>
                    <option value="senior">Senior</option>
                    <option value="expert">Expert</option>
                  </select>
                  <input
                    placeholder="Référence / justificatif (certificat, chantier...)"
                    value={skillEvidenceNote}
                    onChange={(e) => setSkillEvidenceNote(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  />
                  <input
                    type="url"
                    placeholder="Lien preuve / attestation (URL optionnelle)"
                    value={skillEvidenceUrl}
                    onChange={(e) => setSkillEvidenceUrl(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  />
                  <button
                    type="submit"
                    disabled={declaringSkill}
                    className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {declaringSkill ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Award className="w-3.5 h-3.5" />}
                    Soumettre
                  </button>
                </form>
              </SectionCard>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SectionCard title={`Cycle de vie des compétences (${records.length || myProfile?.skills?.length || 0})`}>
                {records.length > 0 ? (
                  <div className="space-y-2.5">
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
                        <div
                          key={rec.skillId || rec.skillName}
                          className="p-3 rounded-xl bg-slate-950/75 border border-white/10 space-y-1"
                        >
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
                            <p className="text-[11px] text-rose-300">Motif du refus : {rec.rejectionReason}</p>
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
                      <StatusBadge key={sk} tone="neutral" className="px-2.5 py-1 text-xs">
                        {sk}
                      </StatusBadge>
                    ))}
                  </div>
                )}
              </SectionCard>

              <SectionCard title="Compétences validées par ICDD (lecture seule)">
                {(myProfile?.verifiedSkills || []).length === 0 ? (
                  <p className="text-slate-400">En attente de validation par le PM, le DG ou le Propriétaire.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {myProfile!.verifiedSkills!.map((sk) => (
                      <StatusBadge key={sk} tone="success" className="px-2.5 py-1 text-xs">
                        ✓ {sk}
                      </StatusBadge>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          </div>
        );
      })()}

      {/* F. MES RAPPORTS (inclus dans Tâches & Rapports) */}
      {section === 'tasks' && (
        <div className="space-y-4">
          <SectionCard
            title="Soumettre un rapport d’activité"
            subtitle="Envoyé à votre chef d’équipe pour vérification avant validation technique"
          >
            <form onSubmit={handleSubmitReport} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  aria-label="Mission concernée"
                  value={repMissionId}
                  onChange={(e) => setRepMissionId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                >
                  <option value="">-- Mission concernée --</option>
                  {scopedAssignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.missionCode} · {a.title}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-white/12">
                  <span className="text-slate-400 shrink-0">Progrès :</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    aria-label="Pourcentage d’avancement"
                    value={repProgress}
                    onChange={(e) => setRepProgress(Number(e.target.value))}
                    className="flex-1"
                  />
                  <span className="font-mono font-bold text-[#00D7FF] w-10 text-right">{repProgress}%</span>
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  aria-label="Heures consacrées"
                  value={repHours}
                  onChange={(e) => setRepHours(e.target.value)}
                  placeholder="Temps consacré (heures)"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
              </div>
              <textarea
                required
                rows={3}
                value={repText}
                onChange={(e) => setRepText(e.target.value)}
                placeholder="Décrivez les tâches réalisées et observations terrain... *"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={repMaterials}
                  onChange={(e) => setRepMaterials(e.target.value)}
                  placeholder="Matériaux utilisés (optionnel)"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
                <input
                  value={repIssues}
                  onChange={(e) => setRepIssues(e.target.value)}
                  placeholder="Difficultés rencontrées (optionnel)"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                />
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={repBeforeUrl}
                    onChange={(e) => setRepBeforeUrl(e.target.value)}
                    placeholder="Photo avant travaux (URL)"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  />
                  <label className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/12 text-white inline-flex items-center cursor-pointer shrink-0">
                    {uploadingSlot === 'before' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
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
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={repAfterUrl}
                    onChange={(e) => setRepAfterUrl(e.target.value)}
                    placeholder="Photo après travaux (URL)"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-white/12 text-white"
                  />
                  <label className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/12 text-white inline-flex items-center cursor-pointer shrink-0">
                    {uploadingSlot === 'after' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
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
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Soumettre le rapport
              </button>
            </form>
          </SectionCard>

          <SectionCard title={`Historique de mes rapports (${scopedReports.length})`}>
            {scopedReports.length === 0 ? (
              <EmptyState icon={<FileText className="w-5 h-5" />} title="Aucun rapport soumis" />
            ) : (
              <div className="space-y-2.5">
                {pagedReports.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-slate-950/75 border border-white/[0.08] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-white">
                        {r.projectName || r.projectId} · <span className="text-slate-400 font-normal">{r.reportDate || '—'}</span>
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
                            className="w-16 h-12 rounded-lg object-cover border border-white/15"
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

      {/* G. MES ÉVALUATIONS (inclus dans Compétences & Avis) */}
      {section === 'skills' && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-400" />
            Mes évaluations AFTER_MISSION ({visibleReviews.length})
          </h3>
          {visibleReviews.length === 0 ? (
            <EmptyState
              icon={<Star className="w-5 h-5" />}
              title="Aucune évaluation enregistrée"
              description="Les évaluations clients et internes sont publiées après validation de chaque mission (modèle AFTER_MISSION)."
            />
          ) : (
            visibleReviews.map((rev) => (
              <div key={rev.id} className="p-4 rounded-2xl bg-slate-900/85 border border-white/12 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusBadge tone="accent" mono>{rev.missionCode}</StatusBadge>
                    <StatusBadge tone={rev.reviewType === 'client' ? 'success' : 'info'}>
                      {rev.reviewType === 'client' ? 'Avis client' : 'Évaluation interne'}
                    </StatusBadge>
                  </div>
                  <span className="text-amber-300 font-extrabold text-sm tabular-nums">
                    {rev.ratings.overall}/5 ★
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <HorizontalBarRow label="Qualité" value={rev.ratings.quality} max={5} valueSuffix="/5" colorClass="bg-emerald-400" />
                  <HorizontalBarRow label="Professionnalisme" value={rev.ratings.professionalism} max={5} valueSuffix="/5" colorClass="bg-sky-400" />
                  <HorizontalBarRow label="Ponctualité" value={rev.ratings.punctuality} max={5} valueSuffix="/5" colorClass="bg-amber-400" />
                  <HorizontalBarRow label="Communication" value={rev.ratings.communication} max={5} valueSuffix="/5" colorClass="bg-indigo-400" />
                  <HorizontalBarRow label="Conformité" value={rev.ratings.compliance} max={5} valueSuffix="/5" colorClass="bg-[#00D7FF]" />
                </div>
                {rev.comment && (
                  <p className="text-slate-200 italic border-l-2 border-amber-400/50 pl-3">
                    “{rev.comment}”
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* H. MON HISTORIQUE (inclus dans Compétences & Avis) */}
      {section === 'skills' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SectionCard title={`Missions validées (${pastMissions.length})`}>
            {pastMissions.length === 0 ? (
              <p className="text-slate-400">Aucune mission clôturée pour le moment.</p>
            ) : (
              <div className="space-y-2">
                {pastMissions.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-white/[0.06] flex items-center justify-between gap-2"
                  >
                    <span className="text-white font-semibold truncate">
                      <span className="font-mono text-sky-300 mr-1.5">{m.missionCode}</span>
                      {m.title}
                    </span>
                    <StatusBadge tone="success">{MISSION_STATUS_LABELS[m.status]}</StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title={`Historique des équipes (${myProfile?.teamHistory?.length || 0})`}>
            {(myProfile?.teamHistory || []).length === 0 ? (
              <p className="text-slate-400">Aucun historique d’équipe enregistré.</p>
            ) : (
              <div className="space-y-2">
                {myProfile!.teamHistory!.map((h, i) => (
                  <div
                    key={`${h.teamId}-${i}`}
                    className="p-3 rounded-xl bg-slate-950/70 border border-white/[0.06] flex items-center justify-between gap-2"
                  >
                    <span className="text-white truncate">
                      <span className="font-mono text-sky-300 mr-1.5">{h.teamCode}</span>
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
      )}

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
