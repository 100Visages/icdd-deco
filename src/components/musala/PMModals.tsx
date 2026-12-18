import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
  Wallet,
} from 'lucide-react';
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
import {
  AlertBanner,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  StatusBadge,
  StepFormWizard,
} from '../shared/ui';

// ============================================================================
// EDIT PROJECT MODAL (3-Step Wizard)
// ============================================================================
export interface MentorOption {
  key: string; // unique selector key
  uid?: string;
  workerId?: string;
  name: string;
  phone?: string;
  label: string;
}

export const EditProjectModal: React.FC<{
  project: MusalaProject;
  mentorOptions?: MentorOption[];
  onSave: (updated: MusalaProject) => Promise<void>;
  onClose: () => void;
}> = ({ project, mentorOptions = [], onSave, onClose }) => {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(project.name);
  const [clientName, setClientName] = useState(project.clientName);
  const [location, setLocation] = useState(project.location);
  const [serviceType, setServiceType] = useState(project.serviceType);
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [priority, setPriority] = useState<ProjectPriority>(project.priority);
  const [progressPercentage, setProgressPercentage] = useState<number>(project.progressPercentage ?? 0);
  const [targetEndDate, setTargetEndDate] = useState(project.targetEndDate);
  const initialMentorKey = useMemo(() => {
    const match = mentorOptions.find(
      (m) =>
        (project.mentorUid && m.uid === project.mentorUid) ||
        (project.mentorWorkerId && m.workerId === project.mentorWorkerId) ||
        (project.mentorName && m.name === project.mentorName)
    );
    return match?.key || '';
  }, [mentorOptions, project.mentorUid, project.mentorWorkerId, project.mentorName]);
  const [mentorKey, setMentorKey] = useState(initialMentorKey);
  const [customMentorName, setCustomMentorName] = useState(initialMentorKey ? '' : project.mentorName || '');
  const [appointmentDate, setAppointmentDate] = useState(project.appointmentDate || '');
  const [appointmentTimeSlot, setAppointmentTimeSlot] = useState(project.appointmentTimeSlot || '');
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

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const parsedPct = depositRequiredPercent.trim()
        ? Math.min(100, Math.max(0, Math.round(Number(depositRequiredPercent) || 0)))
        : undefined;
      const chosenMentor = mentorOptions.find((m) => m.key === mentorKey);
      const nextMentorName = chosenMentor?.name || customMentorName.trim() || undefined;
      const nextAssignedUids = chosenMentor?.uid
        ? Array.from(new Set([...(project.assignedUids || []), chosenMentor.uid]))
        : project.assignedUids;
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
        mentorUid: chosenMentor?.uid || (customMentorName.trim() ? undefined : project.mentorUid),
        mentorWorkerId: chosenMentor?.workerId || (customMentorName.trim() ? undefined : project.mentorWorkerId),
        mentorName: nextMentorName,
        mentorPhone: chosenMentor?.phone || (customMentorName.trim() ? undefined : project.mentorPhone),
        appointmentDate: appointmentDate || undefined,
        appointmentTimeSlot: appointmentTimeSlot.trim() || undefined,
        ...(nextAssignedUids ? { assignedUids: nextAssignedUids } : {}),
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
      kicker={`Projet · ${project.projectCode || project.id}`}
      title="Modifier le projet"
      subtitle={`${project.name} · ${project.clientName}`}
      onClose={onClose}
      maxWidth="xl"
    >
      <StepFormWizard
        steps={[
          { id: 'info', label: 'Chantier & Statut' },
          { id: 'terms', label: 'Devis & Avance' },
          { id: 'delivery', label: 'Livraison & Notes' },
        ]}
        currentStep={step}
        onStepChange={setStep}
        canProceed={step === 0 ? Boolean(name.trim()) : true}
        validationMessage={step === 0 && !name.trim() ? 'Le nom du chantier est obligatoire.' : null}
        submitting={saving}
        submitLabel="Enregistrer"
        onSubmit={handleSave}
        onCancel={onClose}
      >
        {step === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className={ICDD_LABEL_CLASS}>Nom du chantier *</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Client</label>
              <input value={clientName} onChange={(e) => setClientName(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Lieu / Commune</label>
              <input value={location} onChange={(e) => setLocation(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Type de prestation</label>
              <input value={serviceType} onChange={(e) => setServiceType(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Statut</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)} className={ICDD_SELECT_CLASS}>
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
              <label className={ICDD_LABEL_CLASS}>Priorité</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as ProjectPriority)} className={ICDD_SELECT_CLASS}>
                <option value="normal">Normale</option>
                <option value="high">Haute</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>
            <div className="sm:col-span-2 pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ICDD_LABEL_CLASS}>Mentor du projet (pour le rendez-vous)</label>
                <select
                  value={mentorKey}
                  onChange={(e) => {
                    setMentorKey(e.target.value);
                    if (e.target.value) setCustomMentorName('');
                  }}
                  className={ICDD_SELECT_CLASS}
                >
                  <option value="">— Sélectionner un mentor —</option>
                  {mentorOptions.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Ou saisir un nom manuellement</label>
                <input
                  value={customMentorName}
                  onChange={(e) => {
                    setCustomMentorName(e.target.value);
                    if (e.target.value) setMentorKey('');
                  }}
                  placeholder="Nom du mentor..."
                  className={ICDD_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Date du rendez-vous</label>
                <input
                  type="date"
                  value={appointmentDate}
                  onChange={(e) => setAppointmentDate(e.target.value)}
                  className={ICDD_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Créneau horaire</label>
                <input
                  value={appointmentTimeSlot}
                  onChange={(e) => setAppointmentTimeSlot(e.target.value)}
                  placeholder="Ex. 09:00 - 11:00"
                  className={ICDD_INPUT_CLASS}
                />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2 p-3.5 rounded-2xl bg-white/[0.03] border border-white/10">
              <div className="flex items-center justify-between mb-2">
                <label className="text-[11px] font-semibold text-slate-300">Avancement global</label>
                <span className="font-mono font-bold text-[#00D7FF] tabular-nums">{progressPercentage}%</span>
              </div>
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
              <label className={ICDD_LABEL_CLASS}>Date cible de fin</label>
              <input type="date" value={targetEndDate} onChange={(e) => setTargetEndDate(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Réf. devis lié</label>
              <input value={quoteReference} onChange={(e) => setQuoteReference(e.target.value)} placeholder="ICDD-D-..." className={`${ICDD_INPUT_CLASS} font-mono`} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Condition d’avance (%)</label>
              <input type="number" min={0} max={100} value={depositRequiredPercent} onChange={(e) => setDepositRequiredPercent(e.target.value)} placeholder="50" className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Conditions de règlement</label>
              <input value={depositTerms} onChange={(e) => setDepositTerms(e.target.value)} placeholder="Ex. 50% au démarrage" className={ICDD_INPUT_CLASS} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ICDD_LABEL_CLASS}>Lieu de livraison client</label>
                <input value={deliveryLocation} onChange={(e) => setDeliveryLocation(e.target.value)} className={ICDD_INPUT_CLASS} />
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Date de livraison estimée</label>
                <input type="date" value={deliveryTargetDate} onChange={(e) => setDeliveryTargetDate(e.target.value)} className={ICDD_INPUT_CLASS} />
              </div>
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Notes de livraison visibles client</label>
              <input value={deliveryNotes} onChange={(e) => setDeliveryNotes(e.target.value)} placeholder="Ex. Réception prévue avec le client sur site" className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Description technique</label>
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={ICDD_TEXTAREA_CLASS} />
            </div>
          </div>
        )}
      </StepFormWizard>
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
      kicker={`Détail chantier · ${project.projectCode || project.id}`}
      title={project.name}
      subtitle={`${project.clientName} · ${project.location}`}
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
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl font-bold cursor-pointer whitespace-nowrap ${
                sub === t.id ? 'bg-[#005EA6] text-white' : 'bg-white/[0.04] text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {sub === 'overview' && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
              <div className="p-3.5">
                <dt className="text-[10px] font-mono uppercase text-slate-400">Avancement</dt>
                <dd className="text-lg font-mono font-extrabold text-[#00D7FF] tabular-nums mt-0.5">{project.progressPercentage}%</dd>
              </div>
              <div className="p-3.5">
                <dt className="text-[10px] font-mono uppercase text-slate-400">Statut</dt>
                <dd className="font-bold text-white mt-1 text-xs">
                  {
                    (
                      {
                        planning: 'Planification',
                        prep: 'Préparation',
                        in_progress: 'En cours',
                        inspection: 'Contrôle qualité',
                        delayed: 'En retard',
                        completed: 'Terminé',
                        archived: 'Archivé',
                      } as Record<ProjectStatus, string>
                    )[project.status] || project.status
                  }
                </dd>
              </div>
              <div className="p-3.5">
                <dt className="text-[10px] font-mono uppercase text-slate-400">Début</dt>
                <dd className="font-mono font-semibold text-white tabular-nums mt-1">{project.startDate}</dd>
              </div>
              <div className="p-3.5">
                <dt className="text-[10px] font-mono uppercase text-slate-400">Échéance</dt>
                <dd className="font-mono font-semibold text-white tabular-nums mt-1">{project.targetEndDate}</dd>
              </div>
            </dl>
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="font-mono text-[10px] uppercase font-bold text-slate-400">Description &amp; contexte</div>
              <p className="text-slate-200 leading-relaxed">{project.description || 'Aucune description.'}</p>
              <p className="text-slate-400 pt-1">
                Chef de projet : <strong className="text-white">{project.managerName}</strong>
                {project.mentorName && (
                  <>
                    {' '}· Mentor RDV : <strong className="text-emerald-300">{project.mentorName}</strong>
                    {project.mentorPhone ? <span className="font-mono text-slate-300"> ({project.mentorPhone})</span> : null}
                  </>
                )}
                {project.appointmentDate && (
                  <>
                    {' '}· Rendez-vous : <strong className="text-[#00D7FF] font-mono">{project.appointmentDate}</strong>
                    {project.appointmentTimeSlot ? ` (${project.appointmentTimeSlot})` : ''}
                  </>
                )}
                {project.sourceOrderCode && <> · Commande source : <strong className="text-[#00D7FF] font-mono">{project.sourceOrderCode}</strong></>}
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
                  <div className="text-[#00D7FF] font-semibold">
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
          <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
            {project.stages.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onToggleStage(project, st.id)}
                className="w-full p-3.5 hover:bg-white/[0.04] flex items-center justify-between gap-3 text-left cursor-pointer min-h-[48px]"
              >
                <div>
                  <div className="font-semibold text-white">{st.order}. {st.name}</div>
                  <div className="text-[11px] text-slate-400">{st.description} · Échéance : {st.dueDate}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <StatusBadge tone={st.status === 'completed_internal' || st.status === 'completed' ? 'success' : st.status === 'in_progress' ? 'info' : 'warning'}>
                    {st.status === 'completed_internal'
                      ? 'Terminée (interne)'
                      : st.status === 'completed'
                        ? 'Terminée'
                        : st.status === 'in_progress'
                          ? 'En cours'
                          : 'À faire'}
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
          <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
            {pMissions.length === 0 ? (
              <p className="text-slate-400 py-6 text-center">Aucune mission rattachée à ce projet.</p>
            ) : (
              pMissions.map((m) => (
                <div key={m.id} className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[#00D7FF] font-bold mr-2">{m.missionCode}</span>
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
          <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
            {pTasks.length === 0 ? (
              <p className="text-slate-400 py-6 text-center">Aucune tâche rattachée à ce projet.</p>
            ) : (
              pTasks.map((t) => (
                <div key={t.id} className="p-3.5 flex items-center justify-between gap-2">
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
          <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
            {pReports.length === 0 ? (
              <p className="text-slate-400 py-6 text-center">Aucun rapport soumis pour ce projet.</p>
            ) : (
              pReports.map((r) => (
                <div key={r.id} className="p-3.5 space-y-1">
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
// EDIT WORKER MODAL (3-Step Wizard)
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

  const [step, setStep] = useState(0);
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

  const handleSave = async () => {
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
      kicker={`Travailleur · ${worker.professionalId || worker.id}`}
      title="Modifier la fiche travailleur"
      subtitle={worker.fullName}
      onClose={onClose}
      maxWidth="xl"
    >
      <StepFormWizard
        steps={[
          { id: 'identity', label: 'Identité & Métier' },
          { id: 'availability', label: 'Statut & Dispo' },
          { id: 'skills', label: 'Équipe & Compétences' },
        ]}
        currentStep={step}
        onStepChange={setStep}
        canProceed={step === 0 ? Boolean(fullName.trim()) : true}
        validationMessage={step === 0 && !fullName.trim() ? 'Le nom complet est obligatoire.' : null}
        submitting={saving}
        submitLabel="Enregistrer"
        onSubmit={handleSave}
        onCancel={onClose}
      >
        {step === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className={ICDD_LABEL_CLASS}>Nom complet *</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Métier principal (référentiel)</label>
              <select
                value={primaryTradeId}
                onChange={(e) => {
                  const tid = e.target.value;
                  setPrimaryTradeId(tid);
                  const found = activeTrades.find((t) => t.id === tid);
                  if (found) setFunctionTitle(found.name);
                }}
                className={ICDD_SELECT_CLASS}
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
              <label className={ICDD_LABEL_CLASS}>Fonction officielle</label>
              <input value={functionTitle} onChange={(e) => setFunctionTitle(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Spécialité principale</label>
              <input value={specialty} onChange={(e) => setSpecialty(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label className={ICDD_LABEL_CLASS}>Spécialités secondaires (virgules)</label>
              <input
                value={secondarySpecsText}
                onChange={(e) => setSecondarySpecsText(e.target.value)}
                placeholder="Ex. Staff, Enduit décoratif, Pose placo"
                className={ICDD_INPUT_CLASS}
              />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className={ICDD_LABEL_CLASS}>Statut RH</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as WorkerStatus)} className={ICDD_SELECT_CLASS}>
                <option value="active">Actif</option>
                <option value="on_leave">En congé</option>
                <option value="inactive">Inactif / Archivé</option>
                <option value="suspended">Suspendu</option>
              </select>
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Disponibilité opérationnelle</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value as WorkerAvailability)}
                className={ICDD_SELECT_CLASS}
              >
                {Object.entries(WORKER_AVAILABILITY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Indisponible jusqu’au (optionnel)</label>
              <input type="date" value={unavailableUntil} onChange={(e) => setUnavailableUntil(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Note disponibilité</label>
              <input
                value={availabilityNote}
                onChange={(e) => setAvailabilityNote(e.target.value)}
                placeholder="Ex. Chantier Gombe jusqu’au..."
                className={ICDD_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Téléphone pro</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Email pro</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ICDD_LABEL_CLASS}>Niveau</label>
                <select value={skillLevel} onChange={(e) => setSkillLevel(e.target.value as SkillLevel)} className={ICDD_SELECT_CLASS}>
                  <option value="junior">Junior</option>
                  <option value="intermediaire">Intermédiaire</option>
                  <option value="senior">Senior</option>
                  <option value="expert">Expert</option>
                </select>
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Équipe habituelle (permanente)</label>
                <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className={ICDD_SELECT_CLASS}>
                  <option value="">— Non rattaché —</option>
                  {permanentTeams.map((t) => (
                    <option key={t.id} value={t.id}>{t.teamCode} · {t.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>Compétences (séparées par des virgules)</label>
              <input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-emerald-300 mb-1.5">Compétences validées actives ICDD (virgules)</label>
              <input value={verifiedText} onChange={(e) => setVerifiedText(e.target.value)} className={ICDD_INPUT_CLASS} />
            </div>
          </div>
        )}
      </StepFormWizard>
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
      kicker={`Profil travailleur · ${worker.professionalId || worker.id}`}
      title={worker.fullName}
      subtitle={`${worker.primaryTradeCode ? `[${worker.primaryTradeCode}] ` : ''}${worker.primaryTradeName || worker.functionTitle} (${worker.specialty})`}
      onClose={onClose}
      maxWidth="2xl"
    >
      <div className="space-y-4 text-xs">
        <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
          <div className="p-3.5">
            <dt className="text-[10px] font-mono uppercase text-slate-400">Disponibilité</dt>
            <dd className="font-bold text-white mt-1">{WORKER_AVAILABILITY_LABELS[availKey]}</dd>
            {worker.unavailableUntil && (
              <div className="text-[10px] text-amber-300 mt-0.5">Jusqu’au {worker.unavailableUntil}</div>
            )}
          </div>
          <div className="p-3.5">
            <dt className="text-[10px] font-mono uppercase text-slate-400">Note moyenne</dt>
            <dd className="text-lg font-mono font-extrabold text-amber-300 flex items-center gap-1 mt-0.5 tabular-nums">
              <Star className="w-4 h-4 fill-amber-300" /> {avg} / 5
            </dd>
          </div>
          <div className="p-3.5">
            <dt className="text-[10px] font-mono uppercase text-slate-400">Missions totales</dt>
            <dd className="text-lg font-mono font-extrabold text-white mt-0.5 tabular-nums">{wMissions.length}</dd>
          </div>
          <div className="p-3.5">
            <dt className="text-[10px] font-mono uppercase text-slate-400">Avis vérifiés</dt>
            <dd className="text-lg font-mono font-extrabold text-emerald-300 mt-0.5 tabular-nums">{wReviews.length}</dd>
          </div>
        </dl>

        <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
          <div className="font-mono text-[10px] uppercase font-bold text-slate-400">Compétences & Statuts</div>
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
            <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
              {worker.teamHistory.map((h, i) => (
                <div key={i} className="p-3 flex flex-wrap justify-between gap-2 text-[11px]">
                  <span className="text-slate-200">
                    <strong>{h.teamName}</strong> ({h.type === 'temporary' ? 'Temporaire' : 'Permanente'})
                    {h.missionCode ? ` · ${h.missionCode}` : ''}
                  </span>
                  <span className="text-slate-400 font-mono tabular-nums">
                    {h.startDate} → {h.endDate || 'En cours'} {h.status ? `(${h.status})` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="font-bold text-white">Historique des missions ({wMissions.length})</div>
          {wMissions.length === 0 ? (
            <p className="text-slate-400">Aucune mission enregistrée.</p>
          ) : (
            <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
              {wMissions.map((m) => (
                <div key={m.id} className="p-3 flex justify-between gap-2">
                  <div>
                    <span className="font-mono text-[#00D7FF] font-bold mr-2">{m.missionCode}</span>
                    <span className="text-white font-semibold">{m.title}</span>
                    <div className="text-[11px] text-slate-400">{m.projectName} · {m.startDate} → {m.dueDate}</div>
                  </div>
                  <StatusBadge tone={m.status === 'validated' || m.status === 'closed' ? 'success' : 'info'}>
                    {MISSION_STATUS_LABELS[m.status]}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="font-bold text-white">Évaluations AFTER_MISSION ({wReviews.length})</div>
          {wReviews.length === 0 ? (
            <p className="text-slate-400">Aucune évaluation enregistrée.</p>
          ) : (
            <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
              {wReviews.map((rev) => (
                <div key={rev.id} className="p-3 space-y-1">
                  <div className="flex justify-between">
                    <span className="font-mono text-[#00D7FF]">{rev.missionCode} · {rev.reviewType === 'client' ? 'Client' : 'Interne'}</span>
                    <span className="font-mono font-bold text-amber-300 tabular-nums">{rev.ratings.overall} / 5 ★</span>
                  </div>
                  {rev.comment && <p className="text-slate-300 italic">“{rev.comment}”</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

// ============================================================================
// EDIT TEAM MODAL (3-Step Wizard · BOTH Model + Real Authenticated Team Lead)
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
  const [step, setStep] = useState(0);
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

  const handleSave = async () => {
    if (!name.trim()) return;
    setError(null);

    const candidate = leadCandidates.find((c) => c.uid === leadUid);
    const check = validateTeamLeadCandidate(candidate);
    if (!check.ok) {
      setError('error' in check ? check.error : 'Chef d’équipe invalide.');
      setStep(1);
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
  const selectedLead = leadCandidates.find((c) => c.uid === leadUid);
  const canProceed = step === 0 ? Boolean(name.trim()) : step === 1 ? Boolean(leadUid) : true;
  const validationMessage =
    step === 0 && !name.trim()
      ? 'Le nom de l’équipe est requis.'
      : step === 1 && !leadUid
        ? 'Sélectionnez un chef d’équipe authentifié.'
        : null;

  return (
    <ModalShell
      kicker={`Modèle BOTH · ${team.teamCode || team.id}`}
      title="Modifier l’équipe"
      subtitle={team.name}
      onClose={onClose}
      maxWidth="xl"
    >
      <div className="space-y-4">
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}

        <StepFormWizard
          steps={[
            { id: 'identity', label: 'Identité équipe' },
            { id: 'lead', label: 'Chef d’équipe' },
            { id: 'members', label: `Membres (${totalSelectedCount})` },
          ]}
          currentStep={step}
          onStepChange={setStep}
          canProceed={canProceed}
          validationMessage={validationMessage}
          submitting={saving}
          submitLabel="Enregistrer"
          onSubmit={handleSave}
          onCancel={onClose}
        >
          {step === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className={ICDD_LABEL_CLASS}>Nom de l’équipe *</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} className={ICDD_INPUT_CLASS} />
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Type</label>
                <select value={type} onChange={(e) => setType(e.target.value as TeamType)} className={ICDD_SELECT_CLASS}>
                  <option value="permanent">Habituelle (permanente)</option>
                  <option value="temporary">Temporaire (chantier)</option>
                </select>
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Spécialité / département</label>
                <input value={department} onChange={(e) => setDepartment(e.target.value)} className={ICDD_INPUT_CLASS} />
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Statut</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as MusalaTeam['status'])} className={ICDD_SELECT_CLASS}>
                  <option value="active">Active</option>
                  <option value="archived">Archivée</option>
                </select>
              </div>
              {type === 'temporary' && (
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Projet associé</label>
                  <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={ICDD_SELECT_CLASS}>
                    <option value="">— Aucun —</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.projectCode || p.id} · {p.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3 text-xs">
              <div>
                <label className={ICDD_LABEL_CLASS}>Chef d’équipe (UID authentifié) *</label>
                <select
                  required
                  value={leadUid}
                  onChange={(e) => setLeadUid(e.target.value)}
                  className={ICDD_SELECT_CLASS}
                >
                  <option value="">-- Sélectionner un chef d’équipe --</option>
                  {leadCandidates.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {c.displayName} — {ROLE_LABELS[c.role] || c.role}
                    </option>
                  ))}
                </select>
              </div>
              {selectedLead && (
                <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                  <div className="px-3.5 py-2.5 flex justify-between gap-2">
                    <dt className="text-slate-400">Responsable désigné</dt>
                    <dd className="font-semibold text-white">{selectedLead.displayName}</dd>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-2">
                    <dt className="text-slate-400">Rôle</dt>
                    <dd className="text-[#00D7FF] font-semibold">{ROLE_LABELS[selectedLead.role] || selectedLead.role}</dd>
                  </div>
                </dl>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-slate-300">
                Membres sélectionnés : <span className="font-mono text-[#00D7FF] tabular-nums">{totalSelectedCount}</span>
              </div>
              <div className="max-h-64 overflow-y-auto custom-scrollbar divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                {unifiedCandidates.length === 0 ? (
                  <p className="text-slate-400 p-4">Aucun travailleur ou compte éligible disponible.</p>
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
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-white/[0.04] cursor-pointer min-h-[44px]"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCandidate(cand)}
                            className="accent-[#00D7FF]"
                          />
                          {cand.professionalId ? (
                            <span className="font-mono text-[#00D7FF] text-[10px] shrink-0">{cand.professionalId}</span>
                          ) : (
                            <span className="font-mono text-emerald-300 text-[10px] shrink-0">COMPTE USER</span>
                          )}
                          <span className="text-white truncate font-semibold">{cand.displayName}</span>
                          <span className="text-[10px] text-slate-400 truncate hidden sm:inline">
                            · {cand.functionTitle}
                          </span>
                          {cand.status !== 'active' && (
                            <StatusBadge tone="danger">{cand.status}</StatusBadge>
                          )}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {cand.needsProvisioning && (
                            <StatusBadge tone="success">À activer</StatusBadge>
                          )}
                          {otherPermanent && (
                            <StatusBadge tone="info">{otherPermanent}</StatusBadge>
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
          )}
        </StepFormWizard>
      </div>
    </ModalShell>
  );
};

// ============================================================================
// EDIT MISSION MODAL (3-Step Wizard · Ranked Matching + Conflict Override)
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
  const [step, setStep] = useState(0);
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

  const handleSave = async () => {
    if (!title.trim()) return;
    setError(null);
    const nextWorker = workers.find((w) => w.id === workerId);
    if (!nextWorker) {
      setError('Sélectionnez un travailleur valide.');
      setStep(1);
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

  const needsOverrideReason =
    isReassignment &&
    Boolean(selectedEval && !selectedEval.eligible && selectedEval.canOverrideWithJustification);

  const canProceed =
    step === 0
      ? Boolean(title.trim())
      : step === 1
        ? Boolean(workerId) && (!needsOverrideReason || conflictOverrideReason.trim().length >= 10)
        : true;

  const validationMessage =
    step === 0 && !title.trim()
      ? 'L’intitulé de la mission est obligatoire.'
      : step === 1 && needsOverrideReason && conflictOverrideReason.trim().length < 10
        ? 'Saisissez un motif de dérogation (≥ 10 caractères) pour forcer malgré le conflit.'
        : null;

  return (
    <ModalShell
      kicker={`Mission · ${mission.missionCode}`}
      title="Modifier / Réaffecter la mission"
      subtitle={`${mission.workerName} (${mission.workerProfessionalId})`}
      onClose={onClose}
      maxWidth="xl"
    >
      <div className="space-y-4">
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}

        <StepFormWizard
          steps={[
            { id: 'mission', label: 'Mission & Projet' },
            { id: 'worker', label: 'Travailleur (Matching)' },
            { id: 'instructions', label: 'Instructions & Suivi' },
          ]}
          currentStep={step}
          onStepChange={setStep}
          canProceed={canProceed}
          validationMessage={validationMessage}
          submitting={saving}
          submitLabel="Enregistrer"
          onSubmit={handleSave}
          onCancel={onClose}
        >
          {step === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className={ICDD_LABEL_CLASS}>Intitulé de la mission *</label>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} className={ICDD_INPUT_CLASS} />
              </div>
              {project && project.stages.length > 0 && (
                <div>
                  <label className={ICDD_LABEL_CLASS}>Étape projet liée</label>
                  <select value={stageId} onChange={(e) => setStageId(e.target.value)} className={ICDD_SELECT_CLASS}>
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
                <label className={ICDD_LABEL_CLASS}>Échéance</label>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={ICDD_INPUT_CLASS} />
              </div>
              <div className="sm:col-span-2">
                <label className={ICDD_LABEL_CLASS}>Statut</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as MissionStatus)} className={ICDD_SELECT_CLASS}>
                  {Object.entries(MISSION_STATUS_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Travailleur affecté (Matching) *</label>
                  <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className={ICDD_SELECT_CLASS}>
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
                  <label className={ICDD_LABEL_CLASS}>Équipe temporaire (chantier)</label>
                  <select value={tempTeamId} onChange={(e) => setTempTeamId(e.target.value)} className={ICDD_SELECT_CLASS}>
                    <option value="">— Aucune —</option>
                    {temporaryTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.teamCode} · {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isReassignment && (
                <div>
                  <label className="block text-[11px] font-semibold text-amber-300 mb-1.5">Motif de réaffectation</label>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Disponibilité, compétence requise..."
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              )}

              {selectedEval && (
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={selectedEval.eligible ? 'success' : 'warning'}>
                      Score matching : {selectedEval.score} pts
                    </StatusBadge>
                    <span className="text-slate-300">
                      {selectedEval.justifications.join(' · ') || `${selectedEval.activeMissionCount} mission(s) active(s)`}
                    </span>
                  </div>
                  {selectedEval.warnings.map((w, i) => (
                    <div key={i} className="text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {w}
                    </div>
                  ))}
                  {isReassignment && !selectedEval.eligible && (
                    <div className="space-y-2 text-rose-200 pt-2 border-t border-white/10">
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
                          className={ICDD_INPUT_CLASS}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3 text-xs">
              <div>
                <label className={ICDD_LABEL_CLASS}>Instructions techniques</label>
                <textarea rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} className={ICDD_TEXTAREA_CLASS} />
              </div>
              {mission.assignmentHistory && mission.assignmentHistory.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-1.5">
                  <div className="font-mono text-[10px] uppercase font-bold text-slate-400">Historique des affectations</div>
                  <div className="divide-y divide-white/10">
                    {mission.assignmentHistory.map((h, i) => (
                      <div key={`${h.date}-${i}`} className="py-1.5 text-[11px] text-slate-300">
                        <span className="font-mono text-[#00D7FF]">{h.date}</span> · {h.workerName} ({h.workerProfessionalId || h.workerId}) — {h.reason || 'Affectation'}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </StepFormWizard>
      </div>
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
  canManageClientAccess?: boolean;
  onIssueClientToken?: (order: MusalaOrder, validityDays: number) => Promise<{ token: string; url: string }>;
  onRevokeClientToken?: (order: MusalaOrder) => Promise<void>;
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
  canManageClientAccess = false,
  onIssueClientToken,
  onRevokeClientToken,
  onLinkQuote,
  onCreateQuote,
  onSaveAndPublish,
  onClose,
}) => {
  const [section, setSection] = useState<'portal' | 'quote'>('portal');
  const [portalStep, setPortalStep] = useState(0);
  const [quoteMode, setQuoteMode] = useState<'link' | 'create'>('link');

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

  // Client access token helper inside modal
  const [tokenValidityDays, setTokenValidityDays] = useState(60);
  const [issuedSecret, setIssuedSecret] = useState<{ token: string; url: string } | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);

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

  const handlePublish = async () => {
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
          : 'Projet sauvegardé (aucun code client actif sur la commande liée pour la synchro portail).'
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
      kicker={`Pilotage client · ${project.projectCode || project.id}`}
      title="Portail client, devis & accès"
      subtitle={`${project.name} · ${project.clientName}${linkedOrder ? ` · Cmd ${linkedOrder.orderCode}` : ''}`}
      onClose={onClose}
      maxWidth="3xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
          <button
            type="button"
            onClick={() => setSection('portal')}
            className={`min-h-[44px] px-4 py-2 rounded-2xl font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              section === 'portal' ? 'bg-[#005EA6] text-white' : 'bg-white/[0.04] text-slate-300 hover:text-white'
            }`}
          >
            <Eye className="w-4 h-4" /> Portail client & livraison
          </button>
          <button
            type="button"
            onClick={() => setSection('quote')}
            className={`min-h-[44px] px-4 py-2 rounded-2xl font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              section === 'quote' ? 'bg-[#005EA6] text-white' : 'bg-white/[0.04] text-slate-300 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" /> Devis, acompte & paiements
          </button>
        </div>

        {feedback && <AlertBanner tone="info">{feedback}</AlertBanner>}

        {section === 'portal' && (
          <div className="space-y-5">
            {/* Client Access Link & Secret Status */}
            {linkedOrder ? (
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#00D7FF]" />
                    <span>Accès portail client ({linkedOrder.orderCode})</span>
                  </div>
                  <StatusBadge tone={linkedOrder.activeAccessTokenHash ? 'success' : 'neutral'}>
                    {linkedOrder.activeAccessTokenHash ? 'Accès actif' : 'Aucun code actif'}
                  </StatusBadge>
                </div>
                <p className="text-[11px] text-slate-400">
                  Lien public client : <code className="text-[#00D7FF] font-mono">/musala/client?order={linkedOrder.orderCode}</code>
                </p>

                {canManageClientAccess && onIssueClientToken ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      aria-label="Validité en jours"
                      value={tokenValidityDays}
                      onChange={(e) => setTokenValidityDays(Number(e.target.value) || 60)}
                      className="w-20 min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-white font-mono text-center"
                    />
                    <button
                      type="button"
                      disabled={tokenBusy}
                      onClick={async () => {
                        setTokenBusy(true);
                        try {
                          const res = await onIssueClientToken(linkedOrder, tokenValidityDays);
                          setIssuedSecret(res);
                          setFeedback(`Code secret client généré pour ${linkedOrder.orderCode}.`);
                        } catch (err) {
                          setFeedback(err instanceof Error ? err.message : 'Erreur génération code secret.');
                        } finally {
                          setTokenBusy(false);
                        }
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{linkedOrder.activeAccessTokenHash ? 'Renouveler le code' : 'Générer lien & code'}</span>
                    </button>
                    {linkedOrder.activeAccessTokenHash && onRevokeClientToken && (
                      <button
                        type="button"
                        disabled={tokenBusy}
                        onClick={async () => {
                          setTokenBusy(true);
                          try {
                            await onRevokeClientToken(linkedOrder);
                            setIssuedSecret(null);
                            setFeedback(`Accès révoqué pour ${linkedOrder.orderCode}.`);
                          } finally {
                            setTokenBusy(false);
                          }
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        Révoquer
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    La génération ou révocation du code secret client est réservée au Responsable Clientèle / Direction.
                  </p>
                )}

                {issuedSecret && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/10">
                    <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-400/35 flex items-center justify-between gap-2">
                      <span className="font-mono text-emerald-200 truncate">{issuedSecret.token}</span>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(issuedSecret.token)}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1 cursor-pointer shrink-0 font-bold"
                      >
                        <Copy className="w-3 h-3" /> Code
                      </button>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-400/35 flex items-center justify-between gap-2">
                      <span className="font-mono text-sky-200 truncate">{issuedSecret.url}</span>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(issuedSecret.url)}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1 cursor-pointer shrink-0 font-bold"
                      >
                        <Copy className="w-3 h-3" /> Lien
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <AlertBanner tone="warning">
                Ce projet n’est pas encore lié à une commande client. Les modifications restent enregistrées en interne sans lien portail public.
              </AlertBanner>
            )}

            <StepFormWizard
              steps={[
                { id: 'status', label: 'Statut & Livraison' },
                { id: 'stages', label: 'Étapes visibles' },
                { id: 'publish', label: 'Message & Publier' },
              ]}
              currentStep={portalStep}
              onStepChange={setPortalStep}
              submitting={saving}
              submitLabel="Enregistrer & Publier"
              onSubmit={handlePublish}
              onCancel={onClose}
            >
              {portalStep === 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Statut du projet</label>
                    <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)} className={ICDD_SELECT_CLASS}>
                      <option value="planning">Planification</option>
                      <option value="prep">Préparation</option>
                      <option value="in_progress">En cours</option>
                      <option value="inspection">Contrôle qualité</option>
                      <option value="delayed">En retard</option>
                      <option value="completed">Terminé</option>
                    </select>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                    <div className="flex justify-between mb-1.5">
                      <label className="text-[11px] font-semibold text-slate-300">Avancement client</label>
                      <span className="font-mono font-bold text-[#00D7FF] tabular-nums">{progressPercentage}%</span>
                    </div>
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
                    <label className={ICDD_LABEL_CLASS}>Date livraison cible</label>
                    <input type="date" value={deliveryTargetDate} onChange={(e) => setDeliveryTargetDate(e.target.value)} className={ICDD_INPUT_CLASS} />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Lieu de livraison</label>
                    <input value={deliveryLocation} onChange={(e) => setDeliveryLocation(e.target.value)} className={ICDD_INPUT_CLASS} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={ICDD_LABEL_CLASS}>Information / note de livraison client</label>
                    <input
                      value={deliveryNotes}
                      onChange={(e) => setDeliveryNotes(e.target.value)}
                      placeholder="Ex. Livraison & réception finale programmées avec le chef de chantier"
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                </div>
              )}

              {portalStep === 1 && (
                <div className="space-y-2.5">
                  <div className="font-mono text-[11px] font-bold text-slate-300 uppercase">
                    Étapes visibles par le client ({stages.filter((s) => s.publishedToClient).length}/{stages.length})
                  </div>
                  <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                    {stages.map((st) => (
                      <div
                        key={st.id}
                        className={`p-3 rounded-2xl border space-y-2 ${
                          st.publishedToClient
                            ? 'bg-emerald-950/25 border-emerald-400/35'
                            : 'bg-white/[0.02] border-white/10'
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
                            className={`min-h-[36px] px-3 py-1 rounded-xl text-[10px] font-extrabold uppercase cursor-pointer whitespace-nowrap ${
                              st.publishedToClient
                                ? 'bg-emerald-600/30 text-emerald-200 border border-emerald-400/40'
                                : 'bg-white/[0.06] text-slate-300 border border-white/12'
                            }`}
                          >
                            {st.publishedToClient ? 'Publiée client' : 'Interne'}
                          </button>
                        </div>
                        {st.publishedToClient && (
                          <input
                            value={st.clientNote || ''}
                            onChange={(e) => updateStageNote(st.id, e.target.value)}
                            placeholder="Note client pour cette étape (optionnel)..."
                            className={ICDD_INPUT_CLASS}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {portalStep === 2 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Titre du message client (optionnel)</label>
                      <input value={msgTitle} onChange={(e) => setMsgTitle(e.target.value)} placeholder="Ex. Point d’étape chantier" className={ICDD_INPUT_CLASS} />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Type d’avis</label>
                      <select value={msgType} onChange={(e) => setMsgType(e.target.value as PublishedClientMessage['type'])} className={ICDD_SELECT_CLASS}>
                        <option value="update">Mise à jour d’avancement</option>
                        <option value="planning">Changement de planning</option>
                        <option value="attention">Point d’attention</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Message officiel destiné au client</label>
                    <textarea
                      rows={2}
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      placeholder="Communication officielle du PM destinée au client..."
                      className={ICDD_TEXTAREA_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>URL photo validée (optionnel)</label>
                      <input type="url" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="https://..." className={ICDD_INPUT_CLASS} />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Légende photo</label>
                      <input value={photoTitle} onChange={(e) => setPhotoTitle(e.target.value)} placeholder="Suivi chantier ICDD" className={ICDD_INPUT_CLASS} />
                    </div>
                  </div>
                  <label className="min-h-[44px] p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center gap-2.5 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showFinancials}
                      onChange={(e) => setShowFinancials(e.target.checked)}
                      className="accent-[#00D7FF]"
                    />
                    <span>Afficher paiements & reste à payer sur le portail client</span>
                  </label>
                </div>
              )}
            </StepFormWizard>
          </div>
        )}

        {section === 'quote' && (
          <div className="space-y-4">
            {/* Read-only payment follow-up */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-300" />
                  <span>Conditions d’avance & suivi des paiements</span>
                </div>
                {project.quoteReference && (
                  <StatusBadge tone="info">Devis lié : {project.quoteReference}</StatusBadge>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Acompte requis (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={depositPercent}
                    onChange={(e) => setDepositPercent(Number(e.target.value) || 0)}
                    className={`${ICDD_INPUT_CLASS} font-mono font-bold tabular-nums`}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Conditions de règlement</label>
                  <input
                    value={depositTerms}
                    onChange={(e) => setDepositTerms(e.target.value)}
                    placeholder="Ex. 50% avant chantier, solde à la livraison"
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handlePublish}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  Enregistrer conditions d’avance
                </button>
              </div>
              {paySummary ? (
                <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-slate-950/60 border border-white/10 overflow-hidden text-[11px]">
                  <div className="p-3">
                    <dt className="text-slate-400">Montant référence</dt>
                    <dd className="font-mono font-bold text-white tabular-nums mt-0.5">
                      {paySummary.referenceAmount} {paySummary.currency}
                    </dd>
                  </div>
                  <div className="p-3">
                    <dt className="text-slate-400">Acompte requis ({paySummary.requiredDepositPercent}%)</dt>
                    <dd className="font-mono font-bold text-amber-300 tabular-nums mt-0.5">
                      {paySummary.requiredDepositAmount} {paySummary.currency}
                    </dd>
                  </div>
                  <div className="p-3">
                    <dt className="text-slate-400">Encaissé</dt>
                    <dd className="font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
                      {paySummary.recordedPaymentTotal} {paySummary.currency}
                    </dd>
                  </div>
                  <div className="p-3">
                    <dt className="text-slate-400">Reste à payer</dt>
                    <dd className="font-mono font-bold text-[#00D7FF] tabular-nums mt-0.5">
                      {paySummary.remainingAmount} {paySummary.currency}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-slate-400 text-[11px]">
                  Ce projet n’est pas encore rattaché à une commande commerciale avec historique d’encaissements.
                </p>
              )}
              {linkedOrder?.paymentHistory && linkedOrder.paymentHistory.length > 0 && (
                <div className="divide-y divide-white/10 max-h-28 overflow-y-auto pt-1 border-t border-white/10 text-[11px]">
                  {linkedOrder.paymentHistory.map((p) => (
                    <div key={p.id} className="py-1.5 flex justify-between gap-2 text-slate-300">
                      <span>
                        {p.date} · {p.method}
                        {p.reference ? ` (${p.reference})` : ''}
                      </span>
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">
                        {p.amount} {p.currency}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Clean Sub-Tabs: Link vs Create Quote */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setQuoteMode('link')}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl font-bold cursor-pointer ${
                    quoteMode === 'link' ? 'bg-[#005EA6] text-white' : 'bg-white/[0.04] text-slate-300'
                  }`}
                >
                  Associer un devis existant
                </button>
                <button
                  type="button"
                  onClick={() => setQuoteMode('create')}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl font-bold cursor-pointer ${
                    quoteMode === 'create' ? 'bg-[#005EA6] text-white' : 'bg-white/[0.04] text-slate-300'
                  }`}
                >
                  Créer un nouveau devis
                </button>
              </div>

              {quoteMode === 'link' ? (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <select
                    value={selectedQuoteId}
                    onChange={(e) => setSelectedQuoteId(e.target.value)}
                    className={ICDD_SELECT_CLASS}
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
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Associer ce devis
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCreateProjectQuote} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Intitulé / offre *</label>
                      <input required value={newQuoteOffer} onChange={(e) => setNewQuoteOffer(e.target.value)} className={ICDD_INPUT_CLASS} />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Montant total (USD) *</label>
                      <input required type="number" min={1} step="any" value={newQuoteAmount} onChange={(e) => setNewQuoteAmount(e.target.value)} className={ICDD_INPUT_CLASS} />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Surface estimée (m²)</label>
                      <input type="number" min={1} value={newQuoteArea} onChange={(e) => setNewQuoteArea(e.target.value)} className={ICDD_INPUT_CLASS} />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Zone / pièce concernée</label>
                      <input value={newQuoteRoom} onChange={(e) => setNewQuoteRoom(e.target.value)} className={ICDD_INPUT_CLASS} />
                    </div>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Précisions techniques ou modalités</label>
                    <input value={newQuoteNotes} onChange={(e) => setNewQuoteNotes(e.target.value)} className={ICDD_INPUT_CLASS} />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      <span>Créer & associer le devis</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
