import React, { useState } from 'react';
import {
  Users,
  CheckSquare,
  FileSearch,
  Compass,
  Plus,
  CheckCircle2,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { MusalaTask } from '../../types/musala';
import {
  useMusalaAssignments,
  useMusalaProjects,
  useMusalaReports,
  useMusalaTasks,
  useMusalaWorkers,
} from '../../utils/useMusala';
import {
  MISSION_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  TASK_STATUS_LABELS,
} from '../../utils/musalaHelpers';

interface TeamLeadWorkspaceProps {
  onNotify: (msg: string) => void;
}

export const TeamLeadWorkspace: React.FC<TeamLeadWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile } = useAuth();
  const { projects } = useMusalaProjects(true);
  const { workers } = useMusalaWorkers(true);
  const { assignments } = useMusalaAssignments(true);
  const { tasks, saveTask } = useMusalaTasks(true);
  const { reports, verifyReport } = useMusalaReports(true);

  const [tab, setTab] = useState<'overview' | 'tasks' | 'verify'>('overview');
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0]);
  const [priority, setPriority] = useState<MusalaTask['priority']>('normal');
  const [notes, setNotes] = useState<Record<string, string>>({});

  const blockedCount = tasks.filter((t) => t.status === 'blocked').length;
  const reportsToVerify = reports.filter((r) => r.status === 'pending' && r.workerUid !== user?.uid);
  const today = new Date().toISOString().split('T')[0];
  const overdueTasks = tasks.filter((t) => t.status !== 'approved' && t.dueDate && t.dueDate < today).length;

  const handleDistributeTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim() || !projectId || !workerId) return;
    const worker = workers.find((w) => w.id === workerId);
    if (!worker) return;
    try {
      await saveTask({
        id: `task_${Date.now()}`,
        title: title.trim(),
        description: 'Tâche distribuée par le chef d’équipe',
        projectId,
        stageId: 'st_2',
        assigneeId: worker.id,
        assigneeUid: worker.userId || '',
        assigneeProfessionalId: worker.professionalId,
        assigneeName: worker.fullName,
        teamLeadUid: user.uid,
        priority,
        dueDate,
        status: 'pending',
      });
      setTitle('');
      onNotify(`Tâche distribuée à ${worker.fullName}.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la distribution de la tâche.');
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/10">
        {[
          { id: 'overview', label: 'Équipe & Missions', icon: Compass },
          { id: 'tasks', label: `Distribution Tâches (${tasks.length})`, icon: CheckSquare },
          { id: 'verify', label: `Vérifier Rapports (${reportsToVerify.length})`, icon: FileSearch },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#005EA6] text-white border border-sky-400/50'
                  : 'bg-slate-900/80 text-slate-300 border border-white/10'
              }`}
            >
              <Icon className="w-4 h-4 text-sky-300" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Missions suivies</div>
          <div className="text-2xl font-black text-white mt-1">{assignments.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Rapports à vérifier</div>
          <div className="text-2xl font-black text-sky-300 mt-1">{reportsToVerify.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Tâches bloquées</div>
          <div className="text-2xl font-black text-amber-300 mt-1">{blockedCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15">
          <div className="text-[10px] uppercase text-slate-400 font-bold">Retards</div>
          <div className="text-2xl font-black text-rose-300 mt-1 flex items-center gap-1">
            {overdueTasks}
            {overdueTasks > 0 && <AlertTriangle className="w-4 h-4" />}
          </div>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
            <h3 className="font-black text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-300" /> Travailleurs de terrain ({workers.length})
            </h3>
            {workers.length === 0 ? (
              <p className="text-slate-400">Aucun travailleur visible.</p>
            ) : (
              workers.map((w) => (
                <div key={w.id} className="p-3 rounded-xl bg-slate-900/70 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-white">{w.fullName} <span className="font-mono text-sky-300 text-[10px]">{w.professionalId}</span></div>
                    <div className="text-slate-400 text-[11px]">{w.functionTitle} • {w.primaryTeamName || 'Sans équipe'}</div>
                  </div>
                  <span className="text-emerald-300 font-bold text-[10px] uppercase">{w.status}</span>
                </div>
              ))
            )}
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
            <h3 className="font-black text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-sky-300" /> Missions de mon périmètre ({assignments.length})
            </h3>
            {assignments.length === 0 ? (
              <p className="text-slate-400">Aucune mission affectée à votre périmètre.</p>
            ) : (
              assignments.map((a) => (
                <div key={a.id} className="p-3 rounded-xl bg-slate-900/70 space-y-1">
                  <div className="flex justify-between">
                    <span className="font-mono text-sky-300 font-bold">{a.missionCode}</span>
                    <span className="text-[10px] font-bold uppercase text-amber-200">{MISSION_STATUS_LABELS[a.status]}</span>
                  </div>
                  <div className="font-bold text-white">{a.title}</div>
                  <div className="text-slate-400 text-[11px]">{a.workerName} • Échéance : {a.dueDate}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-4">
          <form onSubmit={handleDistributeTask} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input required placeholder="Intitulé de la tâche *" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <select required value={projectId} onChange={(e) => setProjectId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
              <option value="">-- Projet * --</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select required value={workerId} onChange={(e) => setWorkerId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
              <option value="">-- Travailleur * --</option>
              {workers.filter((w) => w.status === 'active').map((w) => <option key={w.id} value={w.id}>{w.professionalId} • {w.fullName}</option>)}
            </select>
            <select value={priority} onChange={(e) => setPriority(e.target.value as MusalaTask['priority'])} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
              <option value="normal">Priorité normale</option>
              <option value="high">Haute</option>
              <option value="urgent">Urgente</option>
            </select>
            <div className="flex gap-2">
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="flex-1 px-2 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <button type="submit" className="px-3 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-bold cursor-pointer">
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {tasks.map((t) => (
              <div key={t.id} className="p-3.5 rounded-xl bg-slate-950/85 border border-white/15 flex flex-wrap justify-between gap-2">
                <div>
                  <div className="font-bold text-white">{t.title}</div>
                  <div className="text-slate-400 text-[11px]">
                    Assignée à <strong className="text-sky-300">{t.assigneeName}</strong> • Échéance : {t.dueDate}
                    {t.blockerReason && <span className="text-rose-300 ml-2">• Blocage : {t.blockerReason}</span>}
                  </div>
                </div>
                <span className="px-2 py-1 rounded-lg bg-white/10 text-[10px] font-bold uppercase self-center">
                  {TASK_STATUS_LABELS[t.status]}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'verify' && (
        <div className="space-y-3">
          <p className="text-slate-400">
            Étape 1 du workflow : vérifiez les rapports de votre équipe avant transmission au Project Manager. Vous ne pouvez pas vérifier votre propre rapport.
          </p>
          {reportsToVerify.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-slate-400">
              Aucun rapport en attente de vérification.
            </div>
          ) : (
            reportsToVerify.map((rep) => (
              <div key={rep.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{rep.workerName} • {rep.progressPercentage}%</span>
                  <span className="text-[10px] font-bold uppercase text-amber-300">{REPORT_STATUS_LABELS[rep.status]}</span>
                </div>
                <p className="text-slate-200">{rep.text}</p>
                {rep.issuesReported && <p className="text-rose-300">Difficultés : {rep.issuesReported}</p>}
                <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                  <input
                    placeholder="Observation pour le travailleur / PM..."
                    value={notes[rep.id] || ''}
                    onChange={(e) => setNotes({ ...notes, [rep.id]: e.target.value })}
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                  />
                  <button
                    onClick={() => verifyReport(rep, 'verified', userProfile?.displayName || 'Team Lead', notes[rep.id]).then(() => onNotify('Rapport vérifié et transmis au Project Manager.'))}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approuver vérification
                  </button>
                  <button
                    onClick={() => verifyReport(rep, 'returned_for_correction', userProfile?.displayName || 'Team Lead', notes[rep.id]).then(() => onNotify('Rapport retourné pour correction.'))}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Demander correction
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
