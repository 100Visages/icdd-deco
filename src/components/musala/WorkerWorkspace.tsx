import React, { useMemo, useState } from 'react';
import {
  Home,
  Users,
  Compass,
  CheckSquare,
  Award,
  FileText,
  Star,
  History,
  Bell,
  Send,
  AlertCircle,
  CheckCircle2,
  Play,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  useMusalaAssignments,
  useMusalaNotifications,
  useMusalaReports,
  useMusalaReviews,
  useMusalaTasks,
  useMusalaTeams,
  useMusalaWorkers,
} from '../../utils/useMusala';
import {
  MISSION_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  TASK_STATUS_LABELS,
} from '../../utils/musalaHelpers';

interface WorkerWorkspaceProps {
  onNotify: (msg: string) => void;
}

type WorkerSection =
  | 'home'
  | 'team'
  | 'missions'
  | 'tasks'
  | 'skills'
  | 'reports'
  | 'reviews'
  | 'history';

export const WorkerWorkspace: React.FC<WorkerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile } = useAuth();
  const { workers } = useMusalaWorkers(true);
  const { teams } = useMusalaTeams(true);
  const { assignments, updateAssignmentStatus } = useMusalaAssignments(true);
  const { tasks, updateTaskStatus } = useMusalaTasks(true);
  const { reports, saveReport } = useMusalaReports(true);
  const { reviews } = useMusalaReviews(true);
  const { notifications, markAsRead } = useMusalaNotifications(true);

  const [section, setSection] = useState<WorkerSection>('home');

  // Report submission form
  const [repMissionId, setRepMissionId] = useState('');
  const [repText, setRepText] = useState('');
  const [repProgress, setRepProgress] = useState(50);
  const [repHours, setRepHours] = useState('');
  const [repMaterials, setRepMaterials] = useState('');
  const [repIssues, setRepIssues] = useState('');
  const [repBeforeUrl, setRepBeforeUrl] = useState('');
  const [repAfterUrl, setRepAfterUrl] = useState('');

  const myProfile = workers[0] || null;
  const primaryTeam = teams.find((t) => t.id === myProfile?.teamId) || null;
  const currentMissions = assignments.filter((a) => !['validated', 'closed'].includes(a.status));
  const pastMissions = assignments.filter((a) => ['validated', 'closed'].includes(a.status));

  const visibleReviews = reviews.filter((r) => r.moderationStatus !== 'hidden');
  const avgScore = useMemo(() => {
    if (!visibleReviews.length) return '—';
    const sum = visibleReviews.reduce((s, r) => s + (r.ratings?.overall || 0), 0);
    return (sum / visibleReviews.length).toFixed(1);
  }, [visibleReviews]);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !repText.trim()) return;
    const mission = assignments.find((a) => a.id === repMissionId);
    try {
      await saveReport({
        id: `rep_${Date.now()}`,
        projectId: mission?.projectId || 'general',
        projectName: mission?.projectName || 'Chantier ICDD',
        missionId: mission?.id,
        missionCode: mission?.missionCode,
        workerId: myProfile?.id || userProfile?.workerId || user.uid,
        workerUid: user.uid,
        workerProfessionalId: myProfile?.professionalId || '',
        workerName: myProfile?.fullName || userProfile?.displayName || user.displayName || 'Travailleur',
        reportDate: new Date().toISOString().split('T')[0],
        text: repText.trim(),
        hoursSpent: repHours ? Number(repHours) : undefined,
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
      onNotify('Rapport soumis pour vérification au chef d’équipe.');
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la soumission du rapport.');
    }
  };

  const navItems: { id: WorkerSection; label: string; icon: React.ElementType }[] = [
    { id: 'home', label: 'Accueil', icon: Home },
    { id: 'team', label: 'Mon équipe', icon: Users },
    { id: 'missions', label: `Mes missions (${currentMissions.length})`, icon: Compass },
    { id: 'tasks', label: `Mes tâches (${tasks.length})`, icon: CheckSquare },
    { id: 'skills', label: 'Mes compétences', icon: Award },
    { id: 'reports', label: `Mes rapports (${reports.length})`, icon: FileText },
    { id: 'reviews', label: `Mes évaluations (${visibleReviews.length})`, icon: Star },
    { id: 'history', label: 'Mon historique', icon: History },
  ];

  return (
    <div className="space-y-5 text-xs">
      {/* Identity Card */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/85 border border-white/15 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={myProfile?.photoUrl || user?.photoURL || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120'}
            alt={myProfile?.fullName || 'Travailleur'}
            className="w-12 h-12 rounded-2xl object-cover border border-sky-400/50"
            referrerPolicy="no-referrer"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black text-white">
                {myProfile?.fullName || userProfile?.displayName || user?.email}
              </h2>
              {myProfile?.professionalId && (
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 font-black">
                  {myProfile.professionalId}
                </span>
              )}
            </div>
            <p className="text-slate-400">
              {myProfile?.functionTitle || 'Personnel ICDD'} • Équipe habituelle :{' '}
              <strong className="text-white">{primaryTeam?.name || myProfile?.primaryTeamName || 'Non rattachée'}</strong>
            </p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Moyenne avis</div>
          <div className="text-lg font-black text-amber-300">{avgScore} / 5 ★</div>
        </div>
      </div>

      {/* Mobile-friendly 8-section nav */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-white/10">
        {navItems.map((it) => {
          const Icon = it.icon;
          const active = section === it.id;
          return (
            <button
              key={it.id}
              onClick={() => setSection(it.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#005EA6] text-white border border-sky-400/50'
                  : 'bg-slate-900/80 text-slate-300 border border-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-sky-300" />
              <span>{it.label}</span>
            </button>
          );
        })}
      </div>

      {/* A. ACCUEIL */}
      {section === 'home' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-2">
            <h3 className="font-black text-white">Résumé d’activité</h3>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="p-3 rounded-xl bg-slate-900/70"><span className="text-slate-400 block text-[10px]">Missions actives</span><span className="text-xl font-black text-white">{currentMissions.length}</span></div>
              <div className="p-3 rounded-xl bg-slate-900/70"><span className="text-slate-400 block text-[10px]">Tâches ouvertes</span><span className="text-xl font-black text-sky-300">{tasks.filter((t) => t.status !== 'approved').length}</span></div>
              <div className="p-3 rounded-xl bg-slate-900/70"><span className="text-slate-400 block text-[10px]">Rapports soumis</span><span className="text-xl font-black text-white">{reports.length}</span></div>
              <div className="p-3 rounded-xl bg-slate-900/70"><span className="text-slate-400 block text-[10px]">Missions terminées</span><span className="text-xl font-black text-emerald-300">{pastMissions.length}</span></div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-2">
            <h3 className="font-black text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-300" /> Notifications ({notifications.filter((n) => !n.read).length} non lues)
            </h3>
            {notifications.length === 0 ? (
              <p className="text-slate-400">Aucune notification pour le moment.</p>
            ) : (
              notifications.slice(0, 5).map((n) => (
                <div
                  key={n.id}
                  onClick={() => !n.read && markAsRead(n.id)}
                  className={`p-2.5 rounded-xl border cursor-pointer ${
                    n.read ? 'bg-slate-900/40 border-white/5 text-slate-400' : 'bg-sky-950/50 border-sky-400/30 text-white'
                  }`}
                >
                  <div className="font-bold">{n.title}</div>
                  <div className="text-[11px] opacity-90">{n.message}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* B. MON ÉQUIPE */}
      {section === 'team' && (
        <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-4">
          <h3 className="font-black text-white text-sm">Mon équipe habituelle (permanente)</h3>
          {primaryTeam ? (
            <div className="p-4 rounded-xl bg-slate-900/70 border border-white/10 space-y-1">
              <div className="font-mono text-sky-300 font-bold">{primaryTeam.teamCode}</div>
              <div className="text-base font-black text-white">{primaryTeam.name}</div>
              <div className="text-slate-300">Spécialité : {primaryTeam.department}</div>
              <div className="text-slate-400">Chef d’équipe : <strong className="text-white">{primaryTeam.leadName}</strong></div>
            </div>
          ) : (
            <p className="text-slate-400">Aucune équipe habituelle rattachée pour l’instant.</p>
          )}
          <h4 className="font-black text-white pt-2">Mes affectations en équipes temporaires (modèle BOTH)</h4>
          {currentMissions.filter((m) => m.temporaryTeamName).length === 0 ? (
            <p className="text-slate-400">Aucune équipe temporaire en cours.</p>
          ) : (
            currentMissions
              .filter((m) => m.temporaryTeamName)
              .map((m) => (
                <div key={m.id} className="p-3 rounded-xl bg-amber-950/25 border border-amber-400/30 flex justify-between">
                  <div>
                    <div className="font-bold text-amber-200">{m.temporaryTeamName}</div>
                    <div className="text-slate-300 text-[11px]">Mission {m.missionCode} • {m.projectName}</div>
                  </div>
                  <span className="text-[11px] text-slate-300">Lead : {m.teamLeadName}</span>
                </div>
              ))
          )}
        </div>
      )}

      {/* C. MES MISSIONS */}
      {section === 'missions' && (
        <div className="space-y-3">
          {currentMissions.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-slate-400">
              Aucune mission active.
            </div>
          ) : (
            currentMissions.map((m) => (
              <div key={m.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-sky-300 font-black mr-2">{m.missionCode}</span>
                    <span className="font-bold text-white text-sm">{m.title}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold uppercase">{MISSION_STATUS_LABELS[m.status]}</span>
                </div>
                <p className="text-slate-300">{m.instructions || m.description}</p>
                <div className="text-[11px] text-slate-400">
                  Projet : {m.projectName} • Début : {m.startDate} • Date limite : {m.dueDate} • Responsable : {m.teamLeadName || m.assignedByName}
                </div>
                <div className="flex gap-2 pt-2 border-t border-white/10">
                  {m.status === 'assigned' && (
                    <button
                      onClick={() => updateAssignmentStatus(m.id, 'in_progress').then(() => onNotify('Mission démarrée.'))}
                      className="px-3 py-1.5 rounded-lg bg-[#005EA6] text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" /> Démarrer
                    </button>
                  )}
                  {m.status === 'in_progress' && (
                    <button
                      onClick={() => updateAssignmentStatus(m.id, 'submitted_for_verification').then(() => onNotify('Mission soumise pour vérification.'))}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer"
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

      {/* D. MES TÂCHES (no self-approval) */}
      {section === 'tasks' && (
        <div className="space-y-2.5">
          {tasks.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-slate-400">
              Aucune tâche assignée.
            </div>
          ) : (
            tasks.map((t) => (
              <div key={t.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{t.title}</span>
                    <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 text-[10px] font-bold uppercase">
                      {TASK_STATUS_LABELS[t.status]}
                    </span>
                  </div>
                  <div className="text-slate-400 text-[11px]">Priorité : {t.priority} • Échéance : {t.dueDate}</div>
                </div>
                {t.status !== 'approved' && (
                  <div className="flex flex-wrap gap-1.5">
                    {t.status !== 'in_progress' && (
                      <button
                        onClick={() => updateTaskStatus(t.id, 'in_progress').then(() => onNotify('Tâche en cours.'))}
                        className="px-2.5 py-1 rounded-lg bg-[#005EA6] text-white font-bold cursor-pointer"
                      >
                        Commencer
                      </button>
                    )}
                    <button
                      onClick={() => updateTaskStatus(t.id, 'blocked', 'Blocage signalé sur le terrain').then(() => onNotify('Blocage signalé au chef d’équipe.'))}
                      className="px-2.5 py-1 rounded-lg bg-rose-600/80 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <AlertCircle className="w-3 h-3" /> Bloquer
                    </button>
                    <button
                      onClick={() => updateTaskStatus(t.id, 'pending_validation').then(() => onNotify('Tâche déclarée terminée (en attente de validation).'))}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                    >
                      Terminer
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* E. MES COMPÉTENCES */}
      {section === 'skills' && (
        <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-4">
          <div>
            <h3 className="font-black text-white mb-2">Compétences déclarées</h3>
            <div className="flex flex-wrap gap-2">
              {(myProfile?.skills || []).length === 0 ? (
                <span className="text-slate-400">Aucune compétence renseignée.</span>
              ) : (
                myProfile!.skills.map((sk) => (
                  <span key={sk} className="px-3 py-1 rounded-lg bg-slate-900 border border-white/15 text-slate-200 font-bold">
                    {sk}
                  </span>
                ))
              )}
            </div>
          </div>
          <div>
            <h3 className="font-black text-emerald-300 mb-2">Compétences vérifiées par ICDD</h3>
            <div className="flex flex-wrap gap-2">
              {(myProfile?.verifiedSkills || []).length === 0 ? (
                <span className="text-slate-400">En attente de vérification par un responsable.</span>
              ) : (
                myProfile!.verifiedSkills!.map((sk) => (
                  <span key={sk} className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold">
                    ✓ {sk}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* F. MES RAPPORTS */}
      {section === 'reports' && (
        <div className="space-y-4">
          <form onSubmit={handleSubmitReport} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3">
            <h3 className="font-black text-white">Soumettre un rapport d’activité</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select value={repMissionId} onChange={(e) => setRepMissionId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
                <option value="">-- Mission concernée --</option>
                {assignments.map((a) => <option key={a.id} value={a.id}>{a.missionCode} • {a.title}</option>)}
              </select>
              <input type="number" min={0} max={100} value={repProgress} onChange={(e) => setRepProgress(Number(e.target.value))} placeholder="Avancement %" className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <input type="number" min={0} step="0.5" value={repHours} onChange={(e) => setRepHours(e.target.value)} placeholder="Temps consacré (h)" className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            </div>
            <textarea required rows={3} value={repText} onChange={(e) => setRepText(e.target.value)} placeholder="Tâches réalisées & observations *" className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={repMaterials} onChange={(e) => setRepMaterials(e.target.value)} placeholder="Matériaux utilisés (optionnel)" className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <input value={repIssues} onChange={(e) => setRepIssues(e.target.value)} placeholder="Difficultés rencontrées (optionnel)" className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <input type="url" value={repBeforeUrl} onChange={(e) => setRepBeforeUrl(e.target.value)} placeholder="URL photo avant travaux" className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <input type="url" value={repAfterUrl} onChange={(e) => setRepAfterUrl(e.target.value)} placeholder="URL photo après travaux" className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold flex items-center gap-1.5 cursor-pointer">
              <Send className="w-3.5 h-3.5" /> Soumettre le rapport
            </button>
          </form>

          <div className="space-y-2">
            {reports.map((r) => (
              <div key={r.id} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-1">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{r.projectName || r.projectId} • {r.progressPercentage}%</span>
                  <span className="text-[10px] font-bold uppercase text-sky-300">{REPORT_STATUS_LABELS[r.status]}</span>
                </div>
                <p className="text-slate-300">{r.text}</p>
                {r.verificationNotes && <p className="text-amber-300 text-[11px]">Note Team Lead : {r.verificationNotes}</p>}
                {r.validationNotes && <p className="text-emerald-300 text-[11px]">Note PM : {r.validationNotes}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* G. MES ÉVALUATIONS */}
      {section === 'reviews' && (
        <div className="space-y-3">
          {visibleReviews.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-slate-400">
              Aucune évaluation client ou interne enregistrée.
            </div>
          ) : (
            visibleReviews.map((rev) => (
              <div key={rev.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-1.5">
                <div className="flex justify-between">
                  <span className="font-mono text-sky-300 font-bold">{rev.missionCode} • {rev.reviewType === 'client' ? 'Avis client' : 'Interne'}</span>
                  <span className="text-amber-300 font-black">{rev.ratings.overall}/5 ★</span>
                </div>
                {rev.comment && <p className="text-slate-200 italic">“{rev.comment}”</p>}
              </div>
            ))
          )}
        </div>
      )}

      {/* H. MON HISTORIQUE */}
      {section === 'history' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-2">
            <h3 className="font-black text-white">Anciennes missions validées ({pastMissions.length})</h3>
            {pastMissions.length === 0 ? (
              <p className="text-slate-400">Aucune mission clôturée pour le moment.</p>
            ) : (
              pastMissions.map((m) => (
                <div key={m.id} className="p-2.5 rounded-lg bg-slate-900/70 flex justify-between">
                  <span className="text-white font-semibold">{m.missionCode} • {m.title} ({m.projectName})</span>
                  <span className="text-emerald-300 text-[10px] font-bold uppercase">{MISSION_STATUS_LABELS[m.status]}</span>
                </div>
              ))
            )}
          </div>
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-2">
            <h3 className="font-black text-white">Historique des équipes ({myProfile?.teamHistory?.length || 0})</h3>
            {(myProfile?.teamHistory || []).map((h, i) => (
              <div key={`${h.teamId}-${i}`} className="p-2.5 rounded-lg bg-slate-900/70 flex justify-between">
                <span className="text-white">{h.teamCode} • {h.teamName} ({h.type === 'permanent' ? 'habituelle' : 'temporaire'})</span>
                <span className="text-slate-400">{h.startDate}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
