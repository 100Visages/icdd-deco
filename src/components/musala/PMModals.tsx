import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Star } from 'lucide-react';
import {
  MissionStatus,
  MusalaAssignment,
  MusalaProgressReport,
  MusalaProject,
  MusalaTask,
  MusalaTeam,
  MusalaWorker,
  MusalaWorkerReview,
  ProjectPriority,
  ProjectStatus,
  SkillLevel,
  TeamType,
  WorkerStatus,
} from '../../types/musala';
import {
  MISSION_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  TASK_STATUS_LABELS,
} from '../../utils/musalaHelpers';
import { TeamLeadCandidate, validateTeamLeadCandidate } from '../../utils/musalaCoreLogic';
import { ModalShell, StatusBadge } from '../shared/ui';

// ============================================================================
// EDIT PROJECT MODAL
// ============================================================================
export const EditProjectModal: React.FC<{
  project: MusalaProject;
  onSave: (updated: MusalaProject) => Promise<void>;
  onClose: () => void;
}> = ({ project, onSave, onClose }) => {
  const [name, setName] = useState(project.name);
  const [clientName, setClientName] = useState(project.clientName);
  const [location, setLocation] = useState(project.location);
  const [serviceType, setServiceType] = useState(project.serviceType);
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [priority, setPriority] = useState<ProjectPriority>(project.priority);
  const [targetEndDate, setTargetEndDate] = useState(project.targetEndDate);
  const [description, setDescription] = useState(project.description);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        ...project,
        name: name.trim(),
        clientName: clientName.trim() || 'Client ICDD',
        location: location.trim() || 'Kinshasa',
        serviceType: serviceType.trim(),
        status,
        priority,
        targetEndDate,
        description: description.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Modifier le projet"
      subtitle={project.projectCode || project.id}
      onClose={onClose}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Nom du chantier *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Client</label>
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Lieu / Commune</label>
            <input value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Type de prestation</label>
            <input value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Statut</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="planning">Planification</option>
              <option value="prep">Préparation</option>
              <option value="in_progress">En cours</option>
              <option value="inspection">Contrôle qualité</option>
              <option value="delayed">En retard</option>
              <option value="completed">Terminé</option>
              <option value="archived">Archivé</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Priorité</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value as ProjectPriority)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="normal">Normale</option>
              <option value="high">Haute</option>
              <option value="urgent">Urgente</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 mb-1 font-medium">Date cible de fin</label>
            <input type="date" value={targetEndDate} onChange={(e) => setTargetEndDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
        </div>
        <div>
          <label className="block text-slate-300 mb-1 font-medium">Description</label>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
        </div>
        <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-semibold cursor-pointer">Annuler</button>
          <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Enregistrer
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// ============================================================================
// PROJECT DETAIL MODAL (Tabbed: Aperçu, Étapes, Missions, Tâches, Rapports)
// ============================================================================
export const ProjectDetailModal: React.FC<{
  project: MusalaProject;
  assignments: MusalaAssignment[];
  tasks: MusalaTask[];
  reports: MusalaProgressReport[];
  onToggleStage: (project: MusalaProject, stageId: string) => Promise<void>;
  onClose: () => void;
}> = ({ project, assignments, tasks, reports, onToggleStage, onClose }) => {
  const [sub, setSub] = useState<'overview' | 'stages' | 'missions' | 'tasks' | 'reports'>('overview');
  const pMissions = assignments.filter((a) => a.projectId === project.id);
  const pTasks = tasks.filter((t) => t.projectId === project.id);
  const pReports = reports.filter((r) => r.projectId === project.id);

  return (
    <ModalShell
      title={project.name}
      subtitle={`${project.projectCode || project.id} · ${project.clientName} · ${project.location}`}
      onClose={onClose}
      maxWidth="3xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap gap-1.5 border-b border-white/10 pb-3">
          {[
            { id: 'overview', label: 'Aperçu' },
            { id: 'stages', label: `Étapes (${project.stages.length})` },
            { id: 'missions', label: `Missions (${pMissions.length})` },
            { id: 'tasks', label: `Tâches (${pTasks.length})` },
            { id: 'reports', label: `Rapports (${pReports.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSub(t.id as typeof sub)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                sub === t.id ? 'bg-[#005EA6] text-white' : 'bg-slate-800/70 text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {sub === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-[10px] text-slate-400">Avancement</div>
                <div className="text-lg font-extrabold text-sky-300 mt-0.5">{project.progressPercentage}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-[10px] text-slate-400">Statut</div>
                <div className="font-bold text-white mt-1 uppercase text-[11px]">{project.status}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-[10px] text-slate-400">Début</div>
                <div className="font-semibold text-white mt-1">{project.startDate}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-[10px] text-slate-400">Échéance</div>
                <div className="font-semibold text-white mt-1">{project.targetEndDate}</div>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-950/70 border border-white/10 space-y-1.5">
              <div className="text-[10px] uppercase font-bold text-slate-400">Description &amp; contexte</div>
              <p className="text-slate-200 leading-relaxed">{project.description || 'Aucune description.'}</p>
              <p className="text-slate-400 pt-1">
                Chef de projet : <strong className="text-white">{project.managerName}</strong>
                {project.sourceOrderCode && <> · Commande source : <strong className="text-sky-300 font-mono">{project.sourceOrderCode}</strong></>}
                {project.quoteReference && <> · Réf. devis : <strong className="text-slate-200 font-mono">{project.quoteReference}</strong></>}
              </p>
              {project.conversionMeta && (
                <p className="text-[11px] text-slate-400">
                  Converti le {project.conversionMeta.convertedAt.slice(0, 10)} par{' '}
                  <strong className="text-slate-200">{project.conversionMeta.convertedByName}</strong>
                  {project.conversionMeta.derogationUsed && (
                    <span className="ml-1.5 text-amber-300 font-semibold">(avec dérogation motivée)</span>
                  )}
                  {' — '}« {project.conversionMeta.conversionReason} »
                </p>
              )}
              {project.constatSummary && (
                <div className="mt-2 pt-2 border-t border-white/10 text-[11px] space-y-0.5">
                  <div className="text-sky-300 font-semibold">
                    Constat technique ({project.constatSummary.dayLabel} {project.constatSummary.date})
                    {project.constatSummary.workerName ? ` · ${project.constatSummary.workerName}` : ''}
                  </div>
                  {project.constatSummary.measurements && (
                    <div className="text-slate-300">Mesures : {project.constatSummary.measurements}</div>
                  )}
                  {project.constatSummary.observations && (
                    <div className="text-slate-300">Observations : {project.constatSummary.observations}</div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {sub === 'stages' && (
          <div className="space-y-2">
            {project.stages.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onToggleStage(project, st.id)}
                className="w-full p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800/70 border border-white/10 flex items-center justify-between text-left cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-white">{st.order}. {st.name}</div>
                  <div className="text-[11px] text-slate-400">{st.description} · Échéance : {st.dueDate}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge tone={st.status === 'completed_internal' || st.status === 'completed' ? 'success' : 'warning'}>
                    {st.status}
                  </StatusBadge>
                  <StatusBadge tone={st.publishedToClient ? 'info' : 'neutral'}>
                    {st.publishedToClient ? 'Publié client' : 'Interne'}
                  </StatusBadge>
                </div>
              </button>
            ))}
          </div>
        )}

        {sub === 'missions' && (
          <div className="space-y-2">
            {pMissions.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">Aucune mission rattachée à ce projet.</p>
            ) : (
              pMissions.map((m) => (
                <div key={m.id} className="p-3 rounded-xl bg-slate-950/70 border border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-sky-300 font-bold mr-2">{m.missionCode}</span>
                    <span className="font-semibold text-white">{m.title}</span>
                    <div className="text-[11px] text-slate-400">{m.workerName} ({m.workerProfessionalId}) · Échéance : {m.dueDate}</div>
                  </div>
                  <StatusBadge tone={m.status === 'validated' || m.status === 'closed' ? 'success' : 'info'}>
                    {MISSION_STATUS_LABELS[m.status]}
                  </StatusBadge>
                </div>
              ))
            )}
          </div>
        )}

        {sub === 'tasks' && (
          <div className="space-y-2">
            {pTasks.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">Aucune tâche rattachée à ce projet.</p>
            ) : (
              pTasks.map((t) => (
                <div key={t.id} className="p-3 rounded-xl bg-slate-950/70 border border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-white">{t.title}</div>
                    <div className="text-[11px] text-slate-400">{t.assigneeName} · Priorité {t.priority} · Échéance {t.dueDate}</div>
                  </div>
                  <StatusBadge tone={t.status === 'approved' ? 'success' : t.status === 'blocked' ? 'danger' : 'neutral'}>
                    {TASK_STATUS_LABELS[t.status]}
                  </StatusBadge>
                </div>
              ))
            )}
          </div>
        )}

        {sub === 'reports' && (
          <div className="space-y-2">
            {pReports.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">Aucun rapport soumis pour ce projet.</p>
            ) : (
              pReports.map((r) => (
                <div key={r.id} className="p-3 rounded-xl bg-slate-950/70 border border-white/10 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{r.workerName} · {r.progressPercentage}%</span>
                    <StatusBadge tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}>
                      {REPORT_STATUS_LABELS[r.status]}
                    </StatusBadge>
                  </div>
                  <p className="text-slate-300">{r.text}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};

// ============================================================================
// EDIT WORKER MODAL
// ============================================================================
export const EditWorkerModal: React.FC<{
  worker: MusalaWorker;
  permanentTeams: MusalaTeam[];
  onSave: (updated: MusalaWorker) => Promise<void>;
  onClose: () => void;
}> = ({ worker, permanentTeams, onSave, onClose }) => {
  const [fullName, setFullName] = useState(worker.fullName);
  const [functionTitle, setFunctionTitle] = useState(worker.functionTitle);
  const [specialty, setSpecialty] = useState(worker.specialty);
  const [phone, setPhone] = useState(worker.phone);
  const [email, setEmail] = useState(worker.email || '');
  const [status, setStatus] = useState<WorkerStatus>(worker.status);
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(worker.skillLevel || 'intermediaire');
  const [skillsText, setSkillsText] = useState((worker.skills || []).join(', '));
  const [verifiedText, setVerifiedText] = useState((worker.verifiedSkills || []).join(', '));
  const [teamId, setTeamId] = useState(worker.teamId || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    try {
      const selectedTeam = permanentTeams.find((t) => t.id === teamId);
      const { teamId: _t, primaryTeamName: _pn, primaryTeamLeadName: _pl, ...base } = worker;
      await onSave({
        ...base,
        fullName: fullName.trim(),
        functionTitle: functionTitle.trim(),
        specialty: specialty.trim(),
        phone: phone.trim(),
        email: email.trim(),
        status,
        skillLevel,
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        verifiedSkills: verifiedText.split(',').map((s) => s.trim()).filter(Boolean),
        ...(selectedTeam
          ? {
              teamId: selectedTeam.id,
              primaryTeamName: selectedTeam.name,
              primaryTeamLeadName: selectedTeam.leadName,
            }
          : {}),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Modifier la fiche travailleur"
      subtitle={worker.professionalId || worker.id}
      onClose={onClose}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Nom complet *</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Fonction principale</label>
            <input value={functionTitle} onChange={(e) => setFunctionTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Spécialité</label>
            <input value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Statut</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as WorkerStatus)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="active">Actif</option>
              <option value="on_leave">En congé</option>
              <option value="inactive">Inactif / Archivé</option>
              <option value="suspended">Suspendu</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Téléphone pro</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Email pro</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Niveau</label>
            <select value={skillLevel} onChange={(e) => setSkillLevel(e.target.value as SkillLevel)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="junior">Junior</option>
              <option value="intermediaire">Intermédiaire</option>
              <option value="senior">Senior</option>
              <option value="expert">Expert</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Équipe habituelle (permanente)</label>
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="">— Non rattaché —</option>
              {permanentTeams.map((t) => (
                <option key={t.id} value={t.id}>{t.teamCode} · {t.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-slate-300 mb-1 font-medium">Compétences (séparées par des virgules)</label>
          <input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
        </div>
        <div>
          <label className="block text-emerald-300 mb-1 font-medium">Compétences vérifiées ICDD (virgules)</label>
          <input value={verifiedText} onChange={(e) => setVerifiedText(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
        </div>
        <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-semibold cursor-pointer">Annuler</button>
          <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Enregistrer
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// ============================================================================
// WORKER DETAIL PROFILE MODAL (Missions + AFTER_MISSION Reviews + History)
// ============================================================================
export const WorkerDetailModal: React.FC<{
  worker: MusalaWorker;
  assignments: MusalaAssignment[];
  reviews: MusalaWorkerReview[];
  onClose: () => void;
}> = ({ worker, assignments, reviews, onClose }) => {
  const wMissions = assignments.filter((a) => a.workerId === worker.id);
  const wReviews = reviews.filter((r) => r.workerId === worker.id && r.moderationStatus !== 'hidden');
  const avg = wReviews.length
    ? (wReviews.reduce((s, r) => s + (r.ratings?.overall || 0), 0) / wReviews.length).toFixed(1)
    : '—';

  return (
    <ModalShell
      title={worker.fullName}
      subtitle={`${worker.professionalId || worker.id} · ${worker.functionTitle} (${worker.specialty})`}
      onClose={onClose}
      maxWidth="2xl"
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
            <div className="text-[10px] text-slate-400">Note moyenne</div>
            <div className="text-lg font-extrabold text-amber-300 flex items-center gap-1 mt-0.5">
              <Star className="w-4 h-4 fill-amber-300" /> {avg} / 5
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
            <div className="text-[10px] text-slate-400">Missions totales</div>
            <div className="text-lg font-extrabold text-white mt-0.5">{wMissions.length}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
            <div className="text-[10px] text-slate-400">Avis vérifiés</div>
            <div className="text-lg font-extrabold text-emerald-300 mt-0.5">{wReviews.length}</div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-white/10 space-y-1.5">
          <div className="text-[10px] uppercase font-bold text-slate-400">Compétences</div>
          <div className="flex flex-wrap gap-1.5">
            {(worker.skills || []).map((sk) => (
              <StatusBadge key={sk} tone="neutral">{sk}</StatusBadge>
            ))}
            {(worker.verifiedSkills || []).map((sk) => (
              <StatusBadge key={`v_${sk}`} tone="success">
                <CheckCircle2 className="w-3 h-3" /> {sk}
              </StatusBadge>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-bold text-white">Historique des missions ({wMissions.length})</div>
          {wMissions.length === 0 ? (
            <p className="text-slate-400">Aucune mission enregistrée.</p>
          ) : (
            wMissions.map((m) => (
              <div key={m.id} className="p-2.5 rounded-xl bg-slate-950/70 border border-white/10 flex justify-between gap-2">
                <div>
                  <span className="font-mono text-sky-300 font-bold mr-2">{m.missionCode}</span>
                  <span className="text-white font-semibold">{m.title}</span>
                  <div className="text-[11px] text-slate-400">{m.projectName} · {m.startDate} → {m.dueDate}</div>
                </div>
                <StatusBadge tone={m.status === 'validated' || m.status === 'closed' ? 'success' : 'info'}>
                  {MISSION_STATUS_LABELS[m.status]}
                </StatusBadge>
              </div>
            ))
          )}
        </div>

        <div className="space-y-2">
          <div className="font-bold text-white">Évaluations AFTER_MISSION ({wReviews.length})</div>
          {wReviews.length === 0 ? (
            <p className="text-slate-400">Aucune évaluation enregistrée.</p>
          ) : (
            wReviews.map((rev) => (
              <div key={rev.id} className="p-2.5 rounded-xl bg-slate-950/70 border border-white/10 space-y-1">
                <div className="flex justify-between">
                  <span className="font-mono text-sky-300">{rev.missionCode} · {rev.reviewType === 'client' ? 'Client' : 'Interne'}</span>
                  <span className="font-bold text-amber-300">{rev.ratings.overall} / 5 ★</span>
                </div>
                {rev.comment && <p className="text-slate-300 italic">“{rev.comment}”</p>}
              </div>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  );
};

// ============================================================================
// EDIT TEAM MODAL (BOTH Model + Real Authenticated Team Lead + Member selector)
// ============================================================================
export const EditTeamModal: React.FC<{
  team: MusalaTeam;
  workers: MusalaWorker[];
  assignments: MusalaAssignment[];
  projects: MusalaProject[];
  leadCandidates: TeamLeadCandidate[];
  onSave: (updated: MusalaTeam, previousMemberIds: string[]) => Promise<void>;
  onClose: () => void;
}> = ({ team, workers, assignments, projects, leadCandidates, onSave, onClose }) => {
  const [name, setName] = useState(team.name);
  const [type, setType] = useState<TeamType>(team.type);
  const [department, setDepartment] = useState(team.department);
  const [leadUid, setLeadUid] = useState(team.leadUid || team.leadId || '');
  const [status, setStatus] = useState<MusalaTeam['status']>(team.status);
  const [projectId, setProjectId] = useState(team.projectId || '');
  const [memberIds, setMemberIds] = useState<string[]>(team.memberIds || []);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const activeWorkerIds = new Set(
    assignments
      .filter((a) => !['validated', 'closed'].includes(a.status))
      .map((a) => a.workerId)
  );

  const toggleMember = (id: string) => {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);

    const candidate = leadCandidates.find((c) => c.uid === leadUid);
    const check = validateTeamLeadCandidate(candidate);
    if (!check.ok) {
      setError('error' in check ? check.error : 'Chef d’équipe invalide.');
      return;
    }

    setSaving(true);
    try {
      const { projectId: _p, ...base } = team;
      await onSave(
        {
          ...base,
          name: name.trim(),
          type,
          department: department.trim(),
          leadId: check.leadUid,
          leadUid: check.leadUid,
          leadName: check.leadName,
          status,
          memberIds,
          ...(type === 'temporary' && projectId ? { projectId } : {}),
        },
        team.memberIds || []
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour de l’équipe.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Modifier l’équipe (modèle BOTH)"
      subtitle={team.teamCode || team.id}
      onClose={onClose}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Nom de l’équipe *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Type</label>
            <select value={type} onChange={(e) => setType(e.target.value as TeamType)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="permanent">Habituelle (permanente)</option>
              <option value="temporary">Temporaire (chantier)</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Spécialité / département</label>
            <input value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Chef d’équipe (UID authentifié) *</label>
            <select
              required
              value={leadUid}
              onChange={(e) => setLeadUid(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
            >
              <option value="">-- Sélectionner un chef d’équipe --</option>
              {leadCandidates.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.displayName} ({c.role})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Statut</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as MusalaTeam['status'])} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="active">Active</option>
              <option value="archived">Archivée</option>
            </select>
          </div>
          {type === 'temporary' && (
            <div>
              <label className="block text-slate-300 mb-1 font-medium">Projet associé</label>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
                <option value="">— Aucun —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.projectCode || p.id} · {p.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-slate-300 font-medium">Membres ({memberIds.length} sélectionné(s))</label>
          <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-1.5 p-2 rounded-xl bg-slate-950/70 border border-white/10">
            {workers.length === 0 ? (
              <p className="text-slate-400 p-2">Aucun travailleur enregistré.</p>
            ) : (
              workers.map((w) => {
                const checked = memberIds.includes(w.id);
                const busy = activeWorkerIds.has(w.id);
                const otherPermanent =
                  type === 'permanent' && w.teamId && w.teamId !== team.id
                    ? w.primaryTeamName || w.teamId
                    : null;
                return (
                  <label key={w.id} className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-white/5 cursor-pointer">
                    <span className="flex items-center gap-2 min-w-0">
                      <input type="checkbox" checked={checked} onChange={() => toggleMember(w.id)} />
                      <span className="font-mono text-sky-300 text-[10px]">{w.professionalId}</span>
                      <span className="text-white truncate">{w.fullName}</span>
                      {w.status !== 'active' && (
                        <StatusBadge tone="danger">{w.status}</StatusBadge>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {otherPermanent && (
                        <StatusBadge tone="info">Actuel : {otherPermanent}</StatusBadge>
                      )}
                      {busy && (
                        <StatusBadge tone="warning">
                          <AlertTriangle className="w-2.5 h-2.5" /> Mission active
                        </StatusBadge>
                      )}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-semibold cursor-pointer">Annuler</button>
          <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Enregistrer
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// ============================================================================
// EDIT MISSION MODAL (with stage selection, reassignment & assignmentHistory)
// ============================================================================
export const EditMissionModal: React.FC<{
  mission: MusalaAssignment;
  workers: MusalaWorker[];
  teams: MusalaTeam[];
  project?: MusalaProject;
  onSave: (params: {
    updated: MusalaAssignment;
    nextWorker: MusalaWorker;
    nextTempTeam?: MusalaTeam;
    isReassignment: boolean;
    reason?: string;
  }) => Promise<void>;
  onClose: () => void;
}> = ({ mission, workers, teams, project, onSave, onClose }) => {
  const [title, setTitle] = useState(mission.title);
  const [dueDate, setDueDate] = useState(mission.dueDate);
  const [status, setStatus] = useState<MissionStatus>(mission.status);
  const [stageId, setStageId] = useState(mission.stageId || '');
  const [workerId, setWorkerId] = useState(mission.workerId);
  const [tempTeamId, setTempTeamId] = useState(mission.temporaryTeamId || '');
  const [reason, setReason] = useState('');
  const [instructions, setInstructions] = useState(mission.instructions || mission.description || '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isReassignment = workerId !== mission.workerId || tempTeamId !== (mission.temporaryTeamId || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    const nextWorker = workers.find((w) => w.id === workerId);
    if (!nextWorker) {
      setError('Sélectionnez un travailleur valide.');
      return;
    }
    const nextTempTeam = teams.find((t) => t.id === tempTeamId);
    setSaving(true);
    try {
      await onSave({
        updated: {
          ...mission,
          title: title.trim(),
          dueDate,
          status,
          ...(stageId ? { stageId } : {}),
          eligibleForClientReview: status === 'validated' || status === 'closed',
          instructions: instructions.trim(),
          description: instructions.trim() || title.trim(),
        },
        nextWorker,
        nextTempTeam,
        isReassignment,
        reason: reason.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour de la mission.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Modifier / Réaffecter la mission"
      subtitle={`${mission.missionCode} · ${mission.workerName} (${mission.workerProfessionalId})`}
      onClose={onClose}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200">
            {error}
          </div>
        )}
        <div>
          <label className="block text-slate-300 mb-1 font-medium">Intitulé *</label>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Travailleur affecté *</label>
            <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              {workers
                .filter((w) => w.status === 'active' || w.id === mission.workerId)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.professionalId} · {w.fullName} ({w.status})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Équipe temporaire</label>
            <select value={tempTeamId} onChange={(e) => setTempTeamId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="">— Aucune —</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.teamCode} · {t.name} ({t.type})
                </option>
              ))}
            </select>
          </div>
          {project && project.stages.length > 0 && (
            <div>
              <label className="block text-slate-300 mb-1 font-medium">Étape projet liée</label>
              <select value={stageId} onChange={(e) => setStageId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
                <option value="">— Toute étape —</option>
                {project.stages.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.order}. {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Échéance</label>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Statut</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as MissionStatus)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              {Object.entries(MISSION_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          {isReassignment && (
            <div>
              <label className="block text-amber-300 mb-1 font-medium">Motif de réaffectation</label>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Disponibilité, compétence requise..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/30 text-white"
              />
            </div>
          )}
        </div>
        <div>
          <label className="block text-slate-300 mb-1 font-medium">Instructions techniques</label>
          <textarea rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
        </div>
        {mission.assignmentHistory && mission.assignmentHistory.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10 space-y-1">
            <div className="text-[10px] uppercase font-bold text-slate-400">Historique des affectations</div>
            {mission.assignmentHistory.map((h, i) => (
              <div key={`${h.date}-${i}`} className="text-[11px] text-slate-300">
                <span className="font-mono text-sky-300">{h.date}</span> · {h.workerName} ({h.workerProfessionalId || h.workerId}) — {h.reason || 'Affectation'}
              </div>
            ))}
          </div>
        )}
        <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-semibold cursor-pointer">Annuler</button>
          <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Enregistrer
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
