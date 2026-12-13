import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, FileText, Loader2, Send, ShieldAlert, Star, Wallet } from 'lucide-react';
import { ClientQuote } from '../../types';
import {
  DEFAULT_SEED_TRADES,
  MissionStatus,
  MusalaAssignment,
  MusalaConstat,
  MusalaOrder,
  MusalaProgressReport,
  MusalaProject,
  MusalaStage,
  MusalaStaffDirectoryEntry,
  MusalaTask,
  MusalaTeam,
  MusalaTrade,
  MusalaWorker,
  MusalaWorkerReview,
  ProjectPriority,
  ProjectStatus,
  PublishedClientMessage,
  SkillLevel,
  TeamType,
  WorkerAvailability,
  WorkerMatchingEvaluation,
  WorkerStatus,
} from '../../types/musala';
import {
  MISSION_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  ROLE_LABELS,
  TASK_STATUS_LABELS,
  WORKER_AVAILABILITY_LABELS,
  WORKER_SKILL_STATUS_LABELS,
} from '../../utils/musalaHelpers';
import {
  computeOrderPaymentSummary,
  getEffectiveSkillStatus,
  rankWorkersForOperation,
  resolveTeamWorkerCandidates,
  resolveWorkerTradeSelection,
  TeamLeadCandidate,
  TeamWorkerCandidate,
  validateTeamLeadCandidate,
} from '../../utils/musalaCoreLogic';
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
  const [progressPercentage, setProgressPercentage] = useState<number>(project.progressPercentage ?? 0);
  const [targetEndDate, setTargetEndDate] = useState(project.targetEndDate);
  const [quoteReference, setQuoteReference] = useState(project.quoteReference || '');
  const [depositRequiredPercent, setDepositRequiredPercent] = useState<string>(
    project.depositRequiredPercent != null ? String(project.depositRequiredPercent) : ''
  );
  const [depositTerms, setDepositTerms] = useState(project.depositTerms || '');
  const [deliveryLocation, setDeliveryLocation] = useState(
    project.deliveryInfo?.location || project.location || ''
  );
  const [deliveryTargetDate, setDeliveryTargetDate] = useState(
    project.deliveryInfo?.targetDate || project.targetEndDate || ''
  );
  const [deliveryNotes, setDeliveryNotes] = useState(project.deliveryInfo?.notes || '');
  const [description, setDescription] = useState(project.description);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const parsedPct = depositRequiredPercent.trim()
        ? Math.min(100, Math.max(0, Math.round(Number(depositRequiredPercent) || 0)))
        : undefined;
      await onSave({
        ...project,
        name: name.trim(),
        clientName: clientName.trim() || 'Client ICDD',
        location: location.trim() || 'Kinshasa',
        serviceType: serviceType.trim(),
        status,
        priority,
        progressPercentage: Math.min(100, Math.max(0, Math.round(Number(progressPercentage) || 0))),
        targetEndDate,
        ...(quoteReference.trim() ? { quoteReference: quoteReference.trim() } : {}),
        ...(parsedPct !== undefined ? { depositRequiredPercent: parsedPct } : {}),
        ...(depositTerms.trim() ? { depositTerms: depositTerms.trim() } : {}),
        deliveryInfo: {
          location: deliveryLocation.trim() || location.trim() || 'Kinshasa',
          targetDate: deliveryTargetDate || targetEndDate || 'À confirmer',
          ...(deliveryNotes.trim() ? { notes: deliveryNotes.trim() } : {}),
        },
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
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Avancement global ({progressPercentage}%)</label>
            <input
              type="range"
              min={0}
              max={100}
              value={progressPercentage}
              onChange={(e) => setProgressPercentage(Number(e.target.value))}
              className="w-full accent-[#00D7FF]"
            />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Date cible de fin</label>
            <input type="date" value={targetEndDate} onChange={(e) => setTargetEndDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Réf. devis lié</label>
            <input value={quoteReference} onChange={(e) => setQuoteReference(e.target.value)} placeholder="ICDD-D-..." className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white font-mono" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Condition d’avance (%)</label>
            <input type="number" min={0} max={100} value={depositRequiredPercent} onChange={(e) => setDepositRequiredPercent(e.target.value)} placeholder="50" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 mb-1 font-medium">Conditions d’acompte / règlement</label>
            <input value={depositTerms} onChange={(e) => setDepositTerms(e.target.value)} placeholder="Ex. 50% au démarrage, 50% à la livraison" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Lieu de livraison client</label>
            <input value={deliveryLocation} onChange={(e) => setDeliveryLocation(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Date de livraison estimée</label>
            <input type="date" value={deliveryTargetDate} onChange={(e) => setDeliveryTargetDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 mb-1 font-medium">Notes de livraison visibles client</label>
            <input value={deliveryNotes} onChange={(e) => setDeliveryNotes(e.target.value)} placeholder="Ex. Réception prévue avec le client sur site" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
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
// EDIT WORKER MODAL (Trades + Secondary Specialties + Availability + Permanent Team)
// ============================================================================
export const EditWorkerModal: React.FC<{
  worker: MusalaWorker;
  permanentTeams: MusalaTeam[];
  trades?: MusalaTrade[];
  onSave: (updated: MusalaWorker) => Promise<void>;
  onClose: () => void;
}> = ({ worker, permanentTeams, trades = [], onSave, onClose }) => {
  const activeTrades = useMemo(() => {
    const src = trades.length > 0 ? trades : (DEFAULT_SEED_TRADES as unknown as MusalaTrade[]);
    return src.filter((t) => t.status === 'active');
  }, [trades]);

  const [fullName, setFullName] = useState(worker.fullName);
  const [primaryTradeId, setPrimaryTradeId] = useState(worker.primaryTradeId || '');
  const [functionTitle, setFunctionTitle] = useState(worker.functionTitle);
  const [specialty, setSpecialty] = useState(worker.specialty);
  const [secondarySpecsText, setSecondarySpecsText] = useState(
    (worker.secondarySpecialties || []).join(', ')
  );
  const [phone, setPhone] = useState(worker.phone);
  const [email, setEmail] = useState(worker.email || '');
  const [status, setStatus] = useState<WorkerStatus>(worker.status);
  const [availability, setAvailability] = useState<WorkerAvailability>(
    worker.availability || (worker.status === 'on_leave' ? 'on_leave' : 'available')
  );
  const [unavailableUntil, setUnavailableUntil] = useState(worker.unavailableUntil || '');
  const [availabilityNote, setAvailabilityNote] = useState(worker.availabilityNote || '');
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
      const resolvedTrade = resolveWorkerTradeSelection({
        primaryTradeId: primaryTradeId || undefined,
        functionTitle: functionTitle.trim(),
        trades: activeTrades,
      });
      const { teamId: _t, primaryTeamName: _pn, primaryTeamLeadName: _pl, ...base } = worker;
      await onSave({
        ...base,
        fullName: fullName.trim(),
        functionTitle: resolvedTrade.functionTitle || functionTitle.trim(),
        ...(resolvedTrade.primaryTradeId ? { primaryTradeId: resolvedTrade.primaryTradeId } : {}),
        ...(resolvedTrade.primaryTradeCode ? { primaryTradeCode: resolvedTrade.primaryTradeCode } : {}),
        ...(resolvedTrade.primaryTradeName ? { primaryTradeName: resolvedTrade.primaryTradeName } : {}),
        specialty: specialty.trim(),
        secondarySpecialties: secondarySpecsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        phone: phone.trim(),
        email: email.trim(),
        status,
        availability,
        ...(unavailableUntil.trim() ? { unavailableUntil: unavailableUntil.trim() } : { unavailableUntil: '' }),
        ...(availabilityNote.trim() ? { availabilityNote: availabilityNote.trim() } : { availabilityNote: '' }),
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
            <label className="block text-slate-300 mb-1 font-medium">Métier principal (référentiel)</label>
            <select
              value={primaryTradeId}
              onChange={(e) => {
                const tid = e.target.value;
                setPrimaryTradeId(tid);
                const found = activeTrades.find((t) => t.id === tid);
                if (found) setFunctionTitle(found.name);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
            >
              <option value="">— Sélectionner un métier —</option>
              {activeTrades.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.code}] {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Fonction officielle</label>
            <input value={functionTitle} onChange={(e) => setFunctionTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Spécialité principale</label>
            <input value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 mb-1 font-medium">Spécialités secondaires (virgules)</label>
            <input
              value={secondarySpecsText}
              onChange={(e) => setSecondarySpecsText(e.target.value)}
              placeholder="Ex. Staff, Enduit décoratif, Pose placo"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Statut RH</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as WorkerStatus)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="active">Actif</option>
              <option value="on_leave">En congé</option>
              <option value="inactive">Inactif / Archivé</option>
              <option value="suspended">Suspendu</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Disponibilité opérationnelle</label>
            <select
              value={availability}
              onChange={(e) => setAvailability(e.target.value as WorkerAvailability)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
            >
              {Object.entries(WORKER_AVAILABILITY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Indisponible jusqu’au (optionnel)</label>
            <input
              type="date"
              value={unavailableUntil}
              onChange={(e) => setUnavailableUntil(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Note disponibilité</label>
            <input
              value={availabilityNote}
              onChange={(e) => setAvailabilityNote(e.target.value)}
              placeholder="Ex. Chantier Gombe jusqu’au..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
            />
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
          <label className="block text-emerald-300 mb-1 font-medium">Compétences validées actives ICDD (virgules)</label>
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
  const availKey = worker.availability || 'available';

  return (
    <ModalShell
      title={worker.fullName}
      subtitle={`${worker.professionalId || worker.id} · ${worker.primaryTradeCode ? `[${worker.primaryTradeCode}] ` : ''}${worker.primaryTradeName || worker.functionTitle} (${worker.specialty})`}
      onClose={onClose}
      maxWidth="2xl"
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
            <div className="text-[10px] text-slate-400">Disponibilité</div>
            <div className="font-bold text-white mt-1">{WORKER_AVAILABILITY_LABELS[availKey]}</div>
            {worker.unavailableUntil && (
              <div className="text-[10px] text-amber-300">Jusqu’au {worker.unavailableUntil}</div>
            )}
          </div>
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

        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-white/10 space-y-2">
          <div className="text-[10px] uppercase font-bold text-slate-400">Compétences & Statuts</div>
          <div className="flex flex-wrap gap-1.5">
            {(worker.skillRecords || []).map((rec) => {
              const eff = getEffectiveSkillStatus(rec);
              return (
                <StatusBadge
                  key={rec.skillName}
                  tone={eff === 'validated' ? 'success' : eff === 'rejected' || eff === 'expired' ? 'danger' : 'info'}
                >
                  {eff === 'validated' && <CheckCircle2 className="w-3 h-3" />}
                  {rec.skillName} ({WORKER_SKILL_STATUS_LABELS[eff]})
                </StatusBadge>
              );
            })}
            {(worker.skills || [])
              .filter(
                (sk) =>
                  !(worker.skillRecords || []).some(
                    (r) => r.skillName.toLowerCase() === sk.toLowerCase()
                  )
              )
              .map((sk) => (
                <StatusBadge key={sk} tone="neutral">{sk}</StatusBadge>
              ))}
          </div>
        </div>

        {worker.teamHistory && worker.teamHistory.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-bold text-white">Historique d’équipes ({worker.teamHistory.length})</div>
            {worker.teamHistory.map((h, i) => (
              <div key={i} className="p-2.5 rounded-xl bg-slate-950/70 border border-white/10 flex flex-wrap justify-between gap-2 text-[11px]">
                <span className="text-slate-200">
                  <strong>{h.teamName}</strong> ({h.type === 'temporary' ? 'Temporaire' : 'Permanente'})
                  {h.missionCode ? ` · ${h.missionCode}` : ''}
                </span>
                <span className="text-slate-400 font-mono">
                  {h.startDate} → {h.endDate || 'En cours'} {h.status ? `(${h.status})` : ''}
                </span>
              </div>
            ))}
          </div>
        )}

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
  staffDirectory?: MusalaStaffDirectoryEntry[];
  users?: Array<{
    uid: string;
    displayName?: string | null;
    email?: string | null;
    phone?: string | null;
    photoUrl?: string | null;
    role: string;
    status: string;
    workerId?: string | null;
  }>;
  onSave: (
    updated: MusalaTeam,
    previousMemberIds: string[],
    pendingUserAdditions?: TeamWorkerCandidate[]
  ) => Promise<void>;
  onClose: () => void;
}> = ({
  team,
  workers,
  assignments,
  projects,
  leadCandidates,
  staffDirectory = [],
  users = [],
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(team.name);
  const [type, setType] = useState<TeamType>(team.type);
  const [department, setDepartment] = useState(team.department);
  const [leadUid, setLeadUid] = useState(team.leadUid || team.leadId || '');
  const [status, setStatus] = useState<MusalaTeam['status']>(team.status);
  const [projectId, setProjectId] = useState(team.projectId || '');
  const [memberIds, setMemberIds] = useState<string[]>(team.memberIds || []);
  const [selectedUserUids, setSelectedUserUids] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const activeWorkerIds = new Set(
    assignments
      .filter((a) => !['validated', 'closed'].includes(a.status))
      .map((a) => a.workerId)
  );

  const unifiedCandidates = useMemo(
    () =>
      resolveTeamWorkerCandidates({
        workers,
        staffDirectory,
        users,
        currentMemberIds: team.memberIds || [],
      }),
    [workers, staffDirectory, users, team.memberIds]
  );

  const toggleCandidate = (cand: TeamWorkerCandidate) => {
    if (cand.kind === 'worker_doc' && cand.workerId) {
      const wid = cand.workerId;
      setMemberIds((prev) => (prev.includes(wid) ? prev.filter((x) => x !== wid) : [...prev, wid]));
    } else if (cand.uid) {
      const uid = cand.uid;
      setSelectedUserUids((prev) =>
        prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
      );
    }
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

    const pendingUserAdditions = unifiedCandidates.filter(
      (c) => c.kind === 'worker_user' && c.uid && selectedUserUids.includes(c.uid)
    );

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
        team.memberIds || [],
        pendingUserAdditions
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour de l’équipe.');
    } finally {
      setSaving(false);
    }
  };

  const totalSelectedCount = memberIds.length + selectedUserUids.length;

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
                  {c.displayName} — {ROLE_LABELS[c.role] || c.role}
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
          <label className="block text-slate-300 font-medium">
            Membres ({totalSelectedCount} sélectionné(s))
          </label>
          <div className="max-h-56 overflow-y-auto custom-scrollbar space-y-1.5 p-2 rounded-xl bg-slate-950/70 border border-white/10">
            {unifiedCandidates.length === 0 ? (
              <p className="text-slate-400 p-2">Aucun travailleur ou compte éligible disponible.</p>
            ) : (
              unifiedCandidates.map((cand) => {
                const isWorkerDoc = cand.kind === 'worker_doc' && Boolean(cand.workerId);
                const checked = isWorkerDoc
                  ? memberIds.includes(cand.workerId!)
                  : Boolean(cand.uid && selectedUserUids.includes(cand.uid));
                const busy = isWorkerDoc && activeWorkerIds.has(cand.workerId!);
                const otherPermanent =
                  isWorkerDoc && type === 'permanent' && cand.teamId && cand.teamId !== team.id
                    ? cand.primaryTeamName || cand.teamId
                    : null;
                return (
                  <label
                    key={cand.selectionKey}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-white/5 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCandidate(cand)}
                      />
                      {cand.professionalId ? (
                        <span className="font-mono text-sky-300 text-[10px]">{cand.professionalId}</span>
                      ) : (
                        <span className="font-mono text-emerald-300 text-[10px]">COMPTE USER</span>
                      )}
                      <span className="text-white truncate">{cand.displayName}</span>
                      <span className="text-[10px] text-slate-400 truncate hidden sm:inline">
                        · {cand.functionTitle}
                      </span>
                      {cand.status !== 'active' && (
                        <StatusBadge tone="danger">{cand.status}</StatusBadge>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {cand.needsProvisioning && (
                        <StatusBadge tone="success">À activer & lier</StatusBadge>
                      )}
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
// EDIT MISSION MODAL (Ranked Matching + Temp Team Filter + Conflict Override)
// ============================================================================
export const EditMissionModal: React.FC<{
  mission: MusalaAssignment;
  workers: MusalaWorker[];
  teams: MusalaTeam[];
  allAssignments?: MusalaAssignment[];
  allConstats?: MusalaConstat[];
  project?: MusalaProject;
  onSave: (params: {
    updated: MusalaAssignment;
    nextWorker: MusalaWorker;
    nextTempTeam?: MusalaTeam;
    isReassignment: boolean;
    reason?: string;
    evaluation?: WorkerMatchingEvaluation;
    conflictOverrideReason?: string;
  }) => Promise<void>;
  onClose: () => void;
}> = ({
  mission,
  workers,
  teams,
  allAssignments = [],
  allConstats = [],
  project,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState(mission.title);
  const [dueDate, setDueDate] = useState(mission.dueDate);
  const [status, setStatus] = useState<MissionStatus>(mission.status);
  const [stageId, setStageId] = useState(mission.stageId || '');
  const [workerId, setWorkerId] = useState(mission.workerId);
  const [tempTeamId, setTempTeamId] = useState(mission.temporaryTeamId || '');
  const [reason, setReason] = useState('');
  const [conflictOverrideReason, setConflictOverrideReason] = useState('');
  const [instructions, setInstructions] = useState(mission.instructions || mission.description || '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isReassignment = workerId !== mission.workerId || tempTeamId !== (mission.temporaryTeamId || '');

  const temporaryTeams = useMemo(
    () => teams.filter((t) => t.type === 'temporary' && (t.status === 'active' || t.id === mission.temporaryTeamId)),
    [teams, mission.temporaryTeamId]
  );

  const rankedEvaluations = useMemo(
    () =>
      rankWorkersForOperation({
        workers,
        criteria: {
          operationType: 'mission',
          startDate: mission.startDate,
          endDate: dueDate,
          serviceType: project?.serviceType,
          requiredTradeId: mission.requiredTradeId,
          requiredSkills: mission.requiredSkills,
          preferredTemporaryTeamId: tempTeamId || undefined,
          ignoreAssignmentId: mission.id,
        },
        allAssignments,
        allConstats,
        allTeams: teams,
      }),
    [workers, mission.startDate, dueDate, project?.serviceType, mission.requiredTradeId, mission.requiredSkills, tempTeamId, mission.id, allAssignments, allConstats, teams]
  );

  const selectedEval = useMemo(
    () => rankedEvaluations.find((e) => e.workerId === workerId),
    [rankedEvaluations, workerId]
  );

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
        evaluation: isReassignment ? selectedEval : undefined,
        conflictOverrideReason: conflictOverrideReason.trim() || undefined,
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
            <label className="block text-slate-300 mb-1 font-medium">Travailleur affecté (Matching) *</label>
            <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              {rankedEvaluations.map((ev) => {
                const isHardBlocked = !ev.eligible && !ev.canOverrideWithJustification && ev.workerId !== mission.workerId;
                return (
                  <option key={ev.workerId} value={ev.workerId} disabled={isHardBlocked}>
                    ★ {ev.score}pts · {ev.workerProfessionalId || ev.workerId} · {ev.workerName}
                    {!ev.eligible ? ` [${ev.blockingReasons[0]?.message}]` : ''}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Équipe temporaire (chantier)</label>
            <select value={tempTeamId} onChange={(e) => setTempTeamId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white">
              <option value="">— Aucune —</option>
              {temporaryTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.teamCode} · {t.name}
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

        {selectedEval && (
          <div className="p-3 rounded-xl bg-slate-900/70 border border-white/10 space-y-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={selectedEval.eligible ? 'success' : 'warning'}>
                Score matching : {selectedEval.score} pts
              </StatusBadge>
              <span className="text-slate-300">
                {selectedEval.justifications.join(' • ') || `${selectedEval.activeMissionCount} mission(s) active(s)`}
              </span>
            </div>
            {selectedEval.warnings.map((w, i) => (
              <div key={i} className="text-amber-300 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" /> {w}
              </div>
            ))}
            {isReassignment && !selectedEval.eligible && (
              <div className="space-y-1.5 text-rose-200 pt-1 border-t border-white/10">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{selectedEval.blockingReasons.map((b) => b.message).join(' | ')}</span>
                </div>
                {selectedEval.canOverrideWithJustification && (
                  <input
                    required
                    minLength={10}
                    value={conflictOverrideReason}
                    onChange={(e) => setConflictOverrideReason(e.target.value)}
                    placeholder="Motif obligatoire (≥ 10 car.) pour forcer malgré conflit de planning..."
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-amber-500/40 text-white"
                  />
                )}
              </div>
            )}
          </div>
        )}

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

// ============================================================================
// PROJECT QUOTES, DEPOSIT TERMS & CLIENT PORTAL PUBLICATION MODAL (PM)
// ============================================================================
export const ProjectClientPortalModal: React.FC<{
  project: MusalaProject;
  linkedOrder: MusalaOrder | null;
  quotes: ClientQuote[];
  defaultDepositPercent: number;
  onLinkQuote: (params: { quoteId: string; quoteCode: string; depositPercent: number }) => Promise<void>;
  onCreateQuote: (params: {
    selectedOffer: string;
    totalAmount: number;
    wallArea: number;
    roomType: string;
    depositPercent: number;
    notes: string;
  }) => Promise<void>;
  onSaveAndPublish: (params: {
    updatedProject: MusalaProject;
    depositPercent: number;
    message?: { title: string; body: string; type: PublishedClientMessage['type'] };
    photo?: { url: string; title: string };
    showFinancials: boolean;
  }) => Promise<{ portalSynced: boolean }>;
  onClose: () => void;
}> = ({
  project,
  linkedOrder,
  quotes,
  defaultDepositPercent,
  onLinkQuote,
  onCreateQuote,
  onSaveAndPublish,
  onClose,
}) => {
  const [section, setSection] = useState<'portal' | 'quote'>('portal');
  const [stages, setStages] = useState<MusalaStage[]>(project.stages || []);
  const [progressPercentage, setProgressPercentage] = useState<number>(project.progressPercentage ?? 0);
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [deliveryLocation, setDeliveryLocation] = useState(
    project.deliveryInfo?.location || project.location || ''
  );
  const [deliveryTargetDate, setDeliveryTargetDate] = useState(
    project.deliveryInfo?.targetDate || project.targetEndDate || ''
  );
  const [deliveryNotes, setDeliveryNotes] = useState(project.deliveryInfo?.notes || '');
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgType, setMsgType] = useState<PublishedClientMessage['type']>('update');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoTitle, setPhotoTitle] = useState('');
  const [showFinancials, setShowFinancials] = useState(true);

  const [depositPercent, setDepositPercent] = useState<number>(
    project.depositRequiredPercent ?? linkedOrder?.depositRequiredPercent ?? defaultDepositPercent ?? 50
  );
  const [depositTerms, setDepositTerms] = useState(project.depositTerms || '');

  // Quote linking / creation
  const [selectedQuoteId, setSelectedQuoteId] = useState(
    linkedOrder?.sourceQuoteId || quotes.find((q) => q.projectId === project.id || q.quoteCode === project.quoteReference)?.id || ''
  );
  const [newQuoteOffer, setNewQuoteOffer] = useState(project.serviceType || 'Décoration & Finition');
  const [newQuoteAmount, setNewQuoteAmount] = useState(
    linkedOrder?.acceptedAmount ? String(linkedOrder.acceptedAmount) : linkedOrder?.estimatedAmount ? String(linkedOrder.estimatedAmount) : ''
  );
  const [newQuoteArea, setNewQuoteArea] = useState('25');
  const [newQuoteRoom, setNewQuoteRoom] = useState('Chantier complet');
  const [newQuoteNotes, setNewQuoteNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const paySummary = linkedOrder
    ? computeOrderPaymentSummary(linkedOrder, depositPercent)
    : null;

  const toggleStagePub = (stageId: string) => {
    const todayIso = new Date().toISOString().split('T')[0];
    setStages((prev) =>
      prev.map((s) =>
        s.id === stageId
          ? {
              ...s,
              publishedToClient: !s.publishedToClient,
              publishedAt: !s.publishedToClient ? todayIso : undefined,
            }
          : s
      )
    );
  };

  const updateStageNote = (stageId: string, clientNote: string) => {
    setStages((prev) => prev.map((s) => (s.id === stageId ? { ...s, clientNote } : s)));
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updatedProject: MusalaProject = {
        ...project,
        status,
        progressPercentage: Math.min(100, Math.max(0, Math.round(progressPercentage))),
        stages,
        depositRequiredPercent: Math.min(100, Math.max(0, Math.round(depositPercent))),
        ...(depositTerms.trim() ? { depositTerms: depositTerms.trim() } : {}),
        deliveryInfo: {
          location: deliveryLocation.trim() || project.location,
          targetDate: deliveryTargetDate || project.targetEndDate || 'À confirmer',
          ...(deliveryNotes.trim() ? { notes: deliveryNotes.trim() } : {}),
        },
      };
      const res = await onSaveAndPublish({
        updatedProject,
        depositPercent,
        ...(msgTitle.trim() && msgBody.trim()
          ? { message: { title: msgTitle.trim(), body: msgBody.trim(), type: msgType } }
          : {}),
        ...(photoUrl.trim()
          ? { photo: { url: photoUrl.trim(), title: photoTitle.trim() || 'Suivi chantier ICDD' } }
          : {}),
        showFinancials,
      });
      setMsgTitle('');
      setMsgBody('');
      setPhotoUrl('');
      setPhotoTitle('');
      setFeedback(
        res.portalSynced
          ? 'Projet sauvegardé et publié sur le portail client.'
          : 'Projet sauvegardé (aucun jeton client actif sur la commande liée pour la synchro portail).'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur lors de la publication.');
    } finally {
      setSaving(false);
    }
  };

  const handleLinkExistingQuote = async () => {
    const q = quotes.find((item) => item.id === selectedQuoteId);
    if (!q) return;
    setSaving(true);
    setFeedback(null);
    try {
      await onLinkQuote({
        quoteId: q.id,
        quoteCode: q.quoteCode || q.id,
        depositPercent,
      });
      setFeedback(`Devis ${q.quoteCode || q.id} associé au projet.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur lors de la liaison du devis.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateProjectQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(newQuoteAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setFeedback('Indiquez un montant total valide pour créer le devis.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await onCreateQuote({
        selectedOffer: newQuoteOffer.trim() || project.serviceType,
        totalAmount: numeric,
        wallArea: Math.max(1, Number(newQuoteArea) || 1),
        roomType: newQuoteRoom.trim() || 'Chantier',
        depositPercent,
        notes: newQuoteNotes.trim(),
      });
      setFeedback('Nouveau devis créé et associé au projet.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur lors de la création du devis.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={`Pilotage client, devis & acompte — ${project.projectCode || project.id}`}
      subtitle={`${project.name} · ${project.clientName}${linkedOrder ? ` · Cmd ${linkedOrder.orderCode}` : ''}`}
      onClose={onClose}
      maxWidth="3xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
          <button
            type="button"
            onClick={() => setSection('portal')}
            className={`px-3.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              section === 'portal' ? 'bg-[#005EA6] text-white' : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            <Eye className="w-3.5 h-3.5" /> Portail client & livraison
          </button>
          <button
            type="button"
            onClick={() => setSection('quote')}
            className={`px-3.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              section === 'quote' ? 'bg-[#005EA6] text-white' : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            <FileText className="w-3.5 h-3.5" /> Devis, acompte & paiements
          </button>
        </div>

        {feedback && (
          <div className="p-3 rounded-xl bg-sky-950/60 border border-sky-400/35 text-sky-100">
            {feedback}
          </div>
        )}

        {section === 'portal' && (
          <form onSubmit={handlePublish} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Statut du projet</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
                >
                  <option value="planning">Planification</option>
                  <option value="prep">Préparation</option>
                  <option value="in_progress">En cours</option>
                  <option value="inspection">Contrôle qualité</option>
                  <option value="delayed">En retard</option>
                  <option value="completed">Terminé</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Avancement ({progressPercentage}%)</label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={progressPercentage}
                  onChange={(e) => setProgressPercentage(Number(e.target.value))}
                  className="w-full accent-[#00D7FF] mt-2"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Date livraison cible</label>
                <input
                  type="date"
                  value={deliveryTargetDate}
                  onChange={(e) => setDeliveryTargetDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Lieu de livraison</label>
                <input
                  value={deliveryLocation}
                  onChange={(e) => setDeliveryLocation(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-300 mb-1 font-medium">Information / note de livraison client</label>
                <input
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="Ex. Livraison & réception finale programmées avec le chef de chantier"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-300 uppercase">
                Étapes visibles par le client ({stages.filter((s) => s.publishedToClient).length}/{stages.length} publiée(s))
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {stages.map((st) => (
                  <div
                    key={st.id}
                    className={`p-2.5 rounded-xl border space-y-1.5 ${
                      st.publishedToClient
                        ? 'bg-emerald-950/25 border-emerald-500/35'
                        : 'bg-slate-950/70 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">
                        {st.order}. {st.name}{' '}
                        <span className="text-[10px] font-normal text-slate-400">({st.status})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleStagePub(st.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase cursor-pointer ${
                          st.publishedToClient
                            ? 'bg-emerald-600/30 text-emerald-200 border border-emerald-400/40'
                            : 'bg-slate-800 text-slate-300 border border-white/10'
                        }`}
                      >
                        {st.publishedToClient ? 'Publiée client ✓' : 'Interne'}
                      </button>
                    </div>
                    {st.publishedToClient && (
                      <input
                        value={st.clientNote || ''}
                        onChange={(e) => updateStageNote(st.id, e.target.value)}
                        placeholder="Note client pour cette étape (optionnel)..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-slate-200 text-[11px]"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10 space-y-2.5">
              <div className="font-bold text-slate-200">Message & photo de chantier (optionnel)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={msgTitle}
                  onChange={(e) => setMsgTitle(e.target.value)}
                  placeholder="Titre du message client"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white"
                />
                <select
                  value={msgType}
                  onChange={(e) => setMsgType(e.target.value as PublishedClientMessage['type'])}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white"
                >
                  <option value="update">Mise à jour d’avancement</option>
                  <option value="planning">Changement de planning</option>
                  <option value="attention">Point d’attention</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Communication officielle du PM destinée au client..."
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="url"
                  value={photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  placeholder="URL photo validée (optionnel)"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white"
                />
                <input
                  value={photoTitle}
                  onChange={(e) => setPhotoTitle(e.target.value)}
                  placeholder="Légende photo"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showFinancials}
                  onChange={(e) => setShowFinancials(e.target.checked)}
                  className="accent-[#00D7FF]"
                />
                <span>Afficher paiements & reste à payer sur le portail client</span>
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 font-semibold cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Enregistrer & Publier</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {section === 'quote' && (
          <div className="space-y-4">
            {/* Read-only payment follow-up */}
            <div className="p-4 rounded-xl bg-slate-950/75 border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-300" />
                  <span>Conditions d’avance & suivi des paiements (lecture seule encaissements)</span>
                </div>
                {project.quoteReference && (
                  <StatusBadge tone="info">Devis lié : {project.quoteReference}</StatusBadge>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Acompte requis (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={depositPercent}
                    onChange={(e) => setDepositPercent(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Conditions de règlement</label>
                  <input
                    value={depositTerms}
                    onChange={(e) => setDepositTerms(e.target.value)}
                    placeholder="Ex. 50% avant chantier, solde à la livraison"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handlePublish({ preventDefault: () => {} } as React.FormEvent)
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  Enregistrer conditions d’avance
                </button>
              </div>
              {paySummary ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Montant référence</div>
                    <div className="font-bold text-white">
                      {paySummary.referenceAmount} {paySummary.currency}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Acompte requis ({paySummary.requiredDepositPercent}%)</div>
                    <div className="font-bold text-amber-300">
                      {paySummary.requiredDepositAmount} {paySummary.currency}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Encaissé</div>
                    <div className="font-bold text-emerald-300">
                      {paySummary.recordedPaymentTotal} {paySummary.currency}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-white/10">
                    <div className="text-slate-400">Reste à payer</div>
                    <div className="font-bold text-sky-300">
                      {paySummary.remainingAmount} {paySummary.currency}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-slate-400 text-[11px]">
                  Ce projet n’est pas encore rattaché à une commande commerciale avec historique d’encaissements.
                </p>
              )}
              {linkedOrder?.paymentHistory && linkedOrder.paymentHistory.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto pt-1 border-t border-white/10 text-[11px]">
                  {linkedOrder.paymentHistory.map((p) => (
                    <div key={p.id} className="flex justify-between gap-2 text-slate-300">
                      <span>
                        {p.date} · {p.method}
                        {p.reference ? ` (${p.reference})` : ''}
                      </span>
                      <span className="font-bold text-emerald-300">
                        {p.amount} {p.currency}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Link existing quote */}
            <div className="p-4 rounded-xl bg-slate-950/75 border border-white/10 space-y-2">
              <div className="font-bold text-white">Associer un devis existant au projet</div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={selectedQuoteId}
                  onChange={(e) => setSelectedQuoteId(e.target.value)}
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                >
                  <option value="">-- Sélectionner un devis ICDD --</option>
                  {quotes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.quoteCode || q.id} · {q.clientName} · {q.totalAmount ?? q.estimatedBudgetMax ?? 0} {q.currency || 'USD'} ({q.status})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedQuoteId || saving}
                  onClick={handleLinkExistingQuote}
                  className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  Associer ce devis
                </button>
              </div>
            </div>

            {/* Create new quote linked to project */}
            <form onSubmit={handleCreateProjectQuote} className="p-4 rounded-xl bg-slate-950/75 border border-white/10 space-y-3">
              <div className="font-bold text-white">Créer un nouveau devis rattaché à ce projet</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  value={newQuoteOffer}
                  onChange={(e) => setNewQuoteOffer(e.target.value)}
                  placeholder="Intitulé / offre *"
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                />
                <input
                  required
                  type="number"
                  min={1}
                  step="any"
                  value={newQuoteAmount}
                  onChange={(e) => setNewQuoteAmount(e.target.value)}
                  placeholder="Montant total (USD) *"
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                />
                <input
                  type="number"
                  min={1}
                  value={newQuoteArea}
                  onChange={(e) => setNewQuoteArea(e.target.value)}
                  placeholder="Surface estimée (m²)"
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                />
                <input
                  value={newQuoteRoom}
                  onChange={(e) => setNewQuoteRoom(e.target.value)}
                  placeholder="Zone / pièce concernée"
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                />
              </div>
              <input
                value={newQuoteNotes}
                onChange={(e) => setNewQuoteNotes(e.target.value)}
                placeholder="Précisions techniques ou modalités du devis..."
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  Créer & associer le devis
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
