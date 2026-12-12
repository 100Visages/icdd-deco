import React, { useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Loader2,
  Phone,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_SEED_TRADES,
  MusalaPositionRequest,
  MusalaTrade,
  MusalaWorker,
  OFFICIAL_WORKER_POSITIONS,
  PositionRequestStatus,
  SkillLevel,
  WorkerSkillRecord,
  WorkerSkillStatus,
} from '../../types/musala';
import { formatFirestoreDate } from '../../utils/csvExport';
import { WORKER_AVAILABILITY_LABELS, WORKER_SKILL_STATUS_LABELS } from '../../utils/musalaHelpers';
import {
  getEffectiveSkillStatus,
  isTestWorkerRecord,
  resolveWorkerTradeSelection,
} from '../../utils/musalaCoreLogic';
import { ConfirmModal } from '../shared/ConfirmModal';
import {
  AlertBanner,
  BadgeTone,
  EmptyState,
  ModalShell,
  SearchFilterBar,
  SectionCard,
  StatusBadge,
} from '../shared/ui';

interface AdminWorkerProfilesTabProps {
  workers: MusalaWorker[];
  positionRequests: MusalaPositionRequest[];
  trades?: MusalaTrade[];
  canManage: boolean;
  canValidateSkills?: boolean;
  canDeleteWorker?: boolean;
  currentUid?: string;
  isPrimaryOwner?: boolean;
  onReviewRequest: (
    req: MusalaPositionRequest,
    decision: 'approved' | 'rejected',
    reviewNote: string
  ) => Promise<void>;
  onUpdateOfficialPosition: (params: {
    workerId: string;
    workerUid?: string;
    workerName: string;
    previousTitle: string;
    newTitle: string;
    newSpecialty?: string;
    primaryTradeId?: string;
    primaryTradeCode?: string;
    primaryTradeName?: string;
    note?: string;
  }) => Promise<void>;
  onValidateWorkerSkill?: (params: {
    workerId: string;
    skillName: string;
    nextStatus: Extract<WorkerSkillStatus, 'verified' | 'validated' | 'rejected' | 'expired'>;
    reason?: string;
    expiresAt?: string;
    level?: SkillLevel;
  }) => Promise<void>;
  onDeleteWorker?: (workerId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const REQ_META: Record<PositionRequestStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'En attente', tone: 'warning' },
  approved: { label: 'Approuvée', tone: 'success' },
  rejected: { label: 'Refusée', tone: 'danger' },
};

const SKILL_TONE: Record<WorkerSkillStatus, BadgeTone> = {
  declared: 'neutral',
  documented: 'info',
  verified: 'accent',
  validated: 'success',
  rejected: 'danger',
  expired: 'warning',
};

export const AdminWorkerProfilesTab: React.FC<AdminWorkerProfilesTabProps> = ({
  workers,
  positionRequests,
  trades = [],
  canManage,
  canValidateSkills = false,
  canDeleteWorker = false,
  currentUid,
  isPrimaryOwner = false,
  onReviewRequest,
  onUpdateOfficialPosition,
  onValidateWorkerSkill,
  onDeleteWorker,
  onNotify,
}) => {
  const [reqFilter, setReqFilter] = useState<'pending' | 'all' | 'approved' | 'rejected'>('pending');
  const [workerSearch, setWorkerSearch] = useState('');
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<MusalaWorker | null>(null);
  const [deletingWorker, setDeletingWorker] = useState(false);

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<{
    req: MusalaPositionRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Edit official position modal state
  const [editWorker, setEditWorker] = useState<MusalaWorker | null>(null);
  const [editTradeId, setEditTradeId] = useState('');
  const [editTitleSelect, setEditTitleSelect] = useState('');
  const [editTitleCustom, setEditTitleCustom] = useState('');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Skill validation modal state
  const [skillModalWorkerId, setSkillModalWorkerId] = useState<string | null>(null);
  const [skillActionTarget, setSkillActionTarget] = useState<string | null>(null);
  const [skillNextStatus, setSkillNextStatus] = useState<
    Extract<WorkerSkillStatus, 'verified' | 'validated' | 'rejected' | 'expired'>
  >('validated');
  const [skillExpiresAt, setSkillExpiresAt] = useState('');
  const [skillReason, setSkillReason] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel>('intermediaire');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillStatus, setNewSkillStatus] = useState<'verified' | 'validated'>('validated');
  const [newSkillExpiresAt, setNewSkillExpiresAt] = useState('');
  const [newSkillNote, setNewSkillNote] = useState('');
  const [skillSaving, setSkillSaving] = useState(false);
  const [skillError, setSkillError] = useState<string | null>(null);

  const skillModalWorker = useMemo(
    () => (skillModalWorkerId ? workers.find((w) => w.id === skillModalWorkerId) || null : null),
    [workers, skillModalWorkerId]
  );

  const activeTrades = useMemo(() => {
    const source = trades.length > 0 ? trades : (DEFAULT_SEED_TRADES as unknown as MusalaTrade[]);
    return source.filter((t) => t.status === 'active');
  }, [trades]);

  const allCatalogSkillSuggestions = useMemo(() => {
    const set = new Set<string>();
    activeTrades.forEach((t) => (t.associatedSkills || []).forEach((s) => set.add(s)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeTrades]);

  const pendingCount = useMemo(
    () => positionRequests.filter((r) => r.status === 'pending').length,
    [positionRequests]
  );

  const filteredRequests = useMemo(() => {
    if (reqFilter === 'all') return positionRequests;
    return positionRequests.filter((r) => r.status === reqFilter);
  }, [positionRequests, reqFilter]);

  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    if (!q) return workers;
    return workers.filter(
      (w) =>
        (w.fullName || '').toLowerCase().includes(q) ||
        (w.professionalId || '').toLowerCase().includes(q) ||
        (w.functionTitle || '').toLowerCase().includes(q) ||
        (w.primaryTradeName || '').toLowerCase().includes(q) ||
        (w.primaryTradeCode || '').toLowerCase().includes(q) ||
        (w.declaredSpecialty || '').toLowerCase().includes(q) ||
        (w.skills || []).some((s) => s.toLowerCase().includes(q))
    );
  }, [workers, workerSearch]);

  const openEditWorkerPosition = (w: MusalaWorker) => {
    const matchedTrade =
      activeTrades.find((t) => t.id === w.primaryTradeId) ||
      activeTrades.find((t) => t.name.toLowerCase() === (w.functionTitle || '').toLowerCase());
    const isLegacyPreset = (OFFICIAL_WORKER_POSITIONS as readonly string[]).includes(w.functionTitle);
    setEditWorker(w);
    setEditTradeId(matchedTrade?.id || '');
    setEditTitleSelect(matchedTrade ? matchedTrade.name : isLegacyPreset ? w.functionTitle : '__other__');
    setEditTitleCustom(matchedTrade || isLegacyPreset ? '' : w.functionTitle || '');
    setEditSpecialty(w.specialty || w.declaredSpecialty || '');
    setEditNote('');
    setEditError(null);
  };

  const openSkillModal = (w: MusalaWorker) => {
    setSkillModalWorkerId(w.id);
    setSkillActionTarget(null);
    setSkillNextStatus('validated');
    setSkillExpiresAt('');
    setSkillReason('');
    setSkillLevel('intermediaire');
    setNewSkillName('');
    setNewSkillStatus('validated');
    setNewSkillExpiresAt('');
    setNewSkillNote('');
    setSkillError(null);
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || reviewSaving || !canManage) return;
    setReviewSaving(true);
    setReviewError(null);
    try {
      await onReviewRequest(reviewTarget.req, reviewTarget.decision, reviewNote);
      onNotify(
        reviewTarget.decision === 'approved'
          ? `Demande de ${reviewTarget.req.workerName} approuvée — poste officiel mis à jour.`
          : `Demande de ${reviewTarget.req.workerName} refusée.`
      );
      setReviewTarget(null);
      setReviewNote('');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Erreur lors du traitement.');
    } finally {
      setReviewSaving(false);
    }
  };

  const handleConfirmEditPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editWorker || editSaving || !canManage) return;
    const chosenTitle =
      editTitleSelect === '__other__' ? editTitleCustom.trim() : editTitleSelect.trim();
    if (chosenTitle.length < 2) {
      setEditError('Indiquez un intitulé de poste officiel valide.');
      return;
    }
    const resolvedTrade = resolveWorkerTradeSelection({
      primaryTradeId: editTradeId || undefined,
      functionTitle: chosenTitle,
      trades: activeTrades,
    });
    setEditSaving(true);
    setEditError(null);
    try {
      await onUpdateOfficialPosition({
        workerId: editWorker.id,
        workerUid: editWorker.userId,
        workerName: editWorker.fullName,
        previousTitle: editWorker.functionTitle || '',
        newTitle: resolvedTrade.functionTitle || chosenTitle,
        newSpecialty: editSpecialty.trim() || undefined,
        primaryTradeId: resolvedTrade.primaryTradeId,
        primaryTradeCode: resolvedTrade.primaryTradeCode,
        primaryTradeName: resolvedTrade.primaryTradeName,
        note: editNote.trim() || undefined,
      });
      onNotify(`Poste officiel de ${editWorker.fullName} mis à jour : ${chosenTitle}.`);
      setEditWorker(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleApplySkillDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillModalWorker || !skillActionTarget || !onValidateWorkerSkill || !canValidateSkills) return;
    setSkillSaving(true);
    setSkillError(null);
    try {
      await onValidateWorkerSkill({
        workerId: skillModalWorker.id,
        skillName: skillActionTarget,
        nextStatus: skillNextStatus,
        reason: skillReason.trim() || undefined,
        expiresAt: skillExpiresAt.trim() || undefined,
        level: skillLevel,
      });
      onNotify(`Compétence "${skillActionTarget}" → ${WORKER_SKILL_STATUS_LABELS[skillNextStatus]}.`);
      setSkillActionTarget(null);
      setSkillReason('');
      setSkillExpiresAt('');
    } catch (err) {
      setSkillError(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    } finally {
      setSkillSaving(false);
    }
  };

  const handleAddValidatedSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillModalWorker || !onValidateWorkerSkill || !canValidateSkills) return;
    const clean = newSkillName.trim();
    if (clean.length < 2) {
      setSkillError('Saisissez un nom de compétence valide (min. 2 caractères).');
      return;
    }
    setSkillSaving(true);
    setSkillError(null);
    try {
      await onValidateWorkerSkill({
        workerId: skillModalWorker.id,
        skillName: clean,
        nextStatus: newSkillStatus,
        reason: newSkillNote.trim() || undefined,
        expiresAt: newSkillExpiresAt.trim() || undefined,
        level: skillLevel,
      });
      onNotify(`Compétence "${clean}" enregistrée (${WORKER_SKILL_STATUS_LABELS[newSkillStatus]}).`);
      setNewSkillName('');
      setNewSkillNote('');
      setNewSkillExpiresAt('');
    } catch (err) {
      setSkillError(err instanceof Error ? err.message : 'Erreur lors de l’ajout.');
    } finally {
      setSkillSaving(false);
    }
  };

  const mergedSkillEntries = (w: MusalaWorker): WorkerSkillRecord[] => {
    const records = [...(w.skillRecords || [])];
    const seen = new Set(records.map((r) => r.skillName.trim().toLowerCase()));
    const verifiedSet = new Set((w.verifiedSkills || []).map((s) => s.trim().toLowerCase()));
    (w.skills || []).forEach((s) => {
      const key = s.trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      records.push({
        skillId: `legacy_${key.replace(/[^a-z0-9]+/g, '_')}`,
        skillName: s.trim(),
        status: verifiedSet.has(key) ? 'validated' : 'declared',
        declaredAt: w.hireDate || new Date().toISOString().slice(0, 10),
        validationHistory: [],
      });
    });
    return records;
  };

  return (
    <div className="space-y-6 text-xs">
      {/* 1. Position Change Requests Queue */}
      <SectionCard
        title={`Demandes de changement de poste (${pendingCount} en attente)`}
        subtitle="Validez ou refusez les demandes soumises par les travailleurs. Toute décision est journalisée dans musala_activity_logs."
        action={
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['pending', `En attente (${pendingCount})`],
                ['approved', 'Approuvées'],
                ['rejected', 'Refusées'],
                ['all', 'Toutes'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setReqFilter(id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer border transition ${
                  reqFilter === id
                    ? 'bg-[#005EA6] text-white border-sky-400/50'
                    : 'bg-slate-950/70 text-slate-300 border-white/10 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        {filteredRequests.length === 0 ? (
          <EmptyState
            icon={<Clock className="w-5 h-5" />}
            title="Aucune demande dans cette vue"
            description="Les travailleurs peuvent soumettre une demande de changement de poste depuis leur onglet « Mon profil »."
          />
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => {
              const meta = REQ_META[req.status] || { label: req.status, tone: 'neutral' as BadgeTone };
              return (
                <div
                  key={req.id}
                  className="p-4 rounded-2xl bg-slate-950/75 border border-white/10 flex flex-col md:flex-row md:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-sm">{req.workerName}</span>
                      {req.workerProfessionalId && (
                        <StatusBadge tone="accent" mono>
                          {req.workerProfessionalId}
                        </StatusBadge>
                      )}
                      <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                    </div>
                    <div className="text-xs text-slate-300">
                      <span className="text-slate-400">Poste :</span>{' '}
                      <strong>{req.currentFunctionTitle || 'Non défini'}</strong>{' '}
                      <span className="text-slate-500">→</span>{' '}
                      <strong className="text-[#00D7FF]">{req.requestedFunctionTitle}</strong>
                      {req.requestedSpecialty && (
                        <span className="text-slate-400"> ({req.requestedSpecialty})</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed break-words">
                      {req.reason}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>Soumise : {formatFirestoreDate(req.createdAt) || '—'}</span>
                      {req.reviewedByName && (
                        <span>
                          Décision par <strong className="text-slate-300">{req.reviewedByName}</strong>
                        </span>
                      )}
                      {req.reviewNote && (
                        <span className="text-slate-300">Note : {req.reviewNote}</span>
                      )}
                    </div>
                  </div>

                  {req.status === 'pending' && canManage && (
                    !isPrimaryOwner && currentUid && req.workerUid === currentUid ? (
                      <div className="shrink-0">
                        <StatusBadge tone="warning">Auto-validation interdite</StatusBadge>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setReviewTarget({ req, decision: 'approved' });
                            setReviewNote('');
                            setReviewError(null);
                          }}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approuver</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewTarget({ req, decision: 'rejected' });
                            setReviewNote('');
                            setReviewError(null);
                          }}
                          className="px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Refuser</span>
                        </button>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* 2. Worker Profiles Directory */}
      <SectionCard
        title={`Profils professionnels des travailleurs (${filteredWorkers.length})`}
        subtitle="Consultez les métiers officiels, disponibilités, compétences déclarées/validées et ajustez les postes ICDD."
      >
        <div className="space-y-4">
          <SearchFilterBar
            value={workerSearch}
            onChange={setWorkerSearch}
            placeholder="Rechercher par nom, ID pro, métier, poste, spécialité ou compétence..."
            ariaLabel="Rechercher un profil travailleur"
          />

          {filteredWorkers.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="Aucun profil travailleur trouvé"
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filteredWorkers.map((w) => {
                const skillList = mergedSkillEntries(w);
                const availKey = w.availability || 'available';
                return (
                  <div
                    key={w.id}
                    className="p-4 rounded-2xl bg-slate-950/75 border border-white/10 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {w.photoUrl && !brokenAvatarIds[w.id] ? (
                          <img
                            src={w.photoUrl}
                            alt={w.fullName}
                            className="w-12 h-12 rounded-xl object-cover border border-white/15 shrink-0"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenAvatarIds((prev) => ({ ...prev, [w.id]: true }))
                            }
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-slate-800 text-sky-300 flex items-center justify-center font-extrabold shrink-0 border border-white/10">
                            {(w.fullName || 'T').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-white truncate">{w.fullName}</span>
                            {isTestWorkerRecord(w) && (
                              <StatusBadge tone="warning">Compte test</StatusBadge>
                            )}
                            {w.professionalId && (
                              <StatusBadge tone="accent" mono>
                                {w.professionalId}
                              </StatusBadge>
                            )}
                            <StatusBadge
                              tone={
                                availKey === 'available'
                                  ? 'success'
                                  : availKey === 'busy'
                                    ? 'warning'
                                    : 'danger'
                              }
                            >
                              {WORKER_AVAILABILITY_LABELS[availKey]}
                            </StatusBadge>
                          </div>
                          <div className="text-[11px] text-sky-200 font-semibold flex items-center gap-1 mt-0.5">
                            <Briefcase className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {w.primaryTradeCode ? `[${w.primaryTradeCode}] ` : ''}
                              {w.primaryTradeName || w.functionTitle || 'Non attribué'}
                            </span>
                          </div>
                          {w.declaredSpecialty && (
                            <div className="text-[11px] text-slate-400 truncate">
                              Spécialité déclarée : {w.declaredSpecialty}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openSkillModal(w)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/80 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>Compétences ({skillList.length})</span>
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openEditWorkerPosition(w)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3 text-sky-300" />
                            <span>Poste</span>
                          </button>
                        )}
                        {canDeleteWorker && onDeleteWorker && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(w)}
                            title="Supprimer cette fiche travailleur"
                            aria-label={`Supprimer ${w.fullName}`}
                            className="px-2 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 border border-rose-500/35 text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {w.bio && (
                      <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-2 break-words">
                        {w.bio}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      {w.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-sky-400" /> {w.phone}
                        </span>
                      )}
                      <span>
                        Équipe : <strong className="text-slate-200">{w.primaryTeamName || '—'}</strong>
                      </span>
                      <StatusBadge tone={w.userId ? 'success' : 'warning'}>
                        {w.userId ? 'UID lié' : 'Non lié Auth'}
                      </StatusBadge>
                    </div>

                    {skillList.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1 border-t border-white/5">
                        {skillList.slice(0, 6).map((rec) => {
                          const eff = getEffectiveSkillStatus(rec);
                          return (
                            <StatusBadge key={rec.skillName} tone={SKILL_TONE[eff]}>
                              {rec.skillName} · {WORKER_SKILL_STATUS_LABELS[eff]}
                            </StatusBadge>
                          );
                        })}
                        {skillList.length > 6 && (
                          <StatusBadge tone="info">+{skillList.length - 6}</StatusBadge>
                        )}
                      </div>
                    )}

                    {w.verifiedSkills && w.verifiedSkills.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 text-[10px] text-emerald-300">
                        <Award className="w-3 h-3" />
                        <span>Validées actives : {w.verifiedSkills.join(', ')}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SectionCard>

      {/* Review Request Modal */}
      {reviewTarget && (
        <ModalShell
          title={
            reviewTarget.decision === 'approved'
              ? 'Approuver la demande de poste'
              : 'Refuser la demande de poste'
          }
          subtitle={`${reviewTarget.req.workerName} : ${reviewTarget.req.currentFunctionTitle || '—'} → ${reviewTarget.req.requestedFunctionTitle}`}
          onClose={() => !reviewSaving && setReviewTarget(null)}
          maxWidth="md"
        >
          <form onSubmit={handleConfirmReview} className="space-y-4 text-xs">
            {reviewError && <AlertBanner tone="danger">{reviewError}</AlertBanner>}

            <AlertBanner tone={reviewTarget.decision === 'approved' ? 'success' : 'warning'}>
              {reviewTarget.decision === 'approved'
                ? `Le poste officiel de ${reviewTarget.req.workerName} passera immédiatement à « ${reviewTarget.req.requestedFunctionTitle} » et l’action sera enregistrée dans le journal d’audit.`
                : `La demande sera marquée comme refusée et le poste officiel actuel (« ${reviewTarget.req.currentFunctionTitle || '—'} ») restera inchangé.`}
            </AlertBanner>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Commentaire / motif (visible par le travailleur)
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  reviewTarget.decision === 'approved'
                    ? 'Ex. Validé suite aux derniers chantiers...'
                    : 'Ex. Justification insuffisante pour le moment...'
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={reviewSaving}
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={reviewSaving}
                className={`px-4 py-2 rounded-xl text-white font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                  reviewTarget.decision === 'approved'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {reviewSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {reviewTarget.decision === 'approved' ? 'Confirmer l’approbation' : 'Confirmer le refus'}
                </span>
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Direct Official Position Edit Modal */}
      {editWorker && (
        <ModalShell
          title="Modifier le poste officiel & métier ICDD"
          subtitle={`${editWorker.fullName} (${editWorker.professionalId || editWorker.id})`}
          onClose={() => !editSaving && setEditWorker(null)}
          maxWidth="md"
        >
          <form onSubmit={handleConfirmEditPosition} className="space-y-4 text-xs">
            {editError && <AlertBanner tone="danger">{editError}</AlertBanner>}

            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Métier du référentiel / Poste officiel *
              </label>
              <select
                value={editTitleSelect}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditTitleSelect(val);
                  const found = activeTrades.find((t) => t.name === val);
                  setEditTradeId(found?.id || '');
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
              >
                {activeTrades.map((t) => (
                  <option key={t.id} value={t.name}>
                    [{t.code}] {t.name}
                  </option>
                ))}
                {OFFICIAL_WORKER_POSITIONS.filter(
                  (p) => !activeTrades.some((t) => t.name.toLowerCase() === p.toLowerCase())
                ).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value="__other__">Autre intitulé…</option>
              </select>
            </div>

            {editTitleSelect === '__other__' && (
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Intitulé personnalisé *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editTitleCustom}
                  onChange={(e) => setEditTitleCustom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
                />
              </div>
            )}

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Spécialité officielle</label>
              <input
                type="text"
                maxLength={120}
                value={editSpecialty}
                onChange={(e) => setEditSpecialty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Note d’audit (optionnel)</label>
              <input
                type="text"
                maxLength={200}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="Ex. Promotion terrain Q4..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditWorker(null)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {editSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Enregistrer le poste</span>
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Skills Lifecycle & Validation Modal (M9-03 / M9-05) */}
      {skillModalWorker && (
        <ModalShell
          title={`Compétences & validation — ${skillModalWorker.fullName}`}
          subtitle={`${skillModalWorker.professionalId || skillModalWorker.id} · ${skillModalWorker.primaryTradeName || skillModalWorker.functionTitle}`}
          onClose={() => !skillSaving && setSkillModalWorkerId(null)}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs">
            {skillError && <AlertBanner tone="danger">{skillError}</AlertBanner>}

            {!canValidateSkills && (
              <AlertBanner tone="warning">
                Lecture seule : un administrateur technique sans rôle métier (PM / DG / OWNER) ni
                permission explicite <code>skills.validate</code> ne peut pas valider, refuser ou expirer une compétence.
              </AlertBanner>
            )}

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {mergedSkillEntries(skillModalWorker).length === 0 ? (
                <EmptyState
                  title="Aucune compétence enregistrée"
                  description="Le travailleur peut déclarer ses compétences ou l’autorité habilitée peut en ajouter une ci-dessous."
                />
              ) : (
                mergedSkillEntries(skillModalWorker).map((rec) => {
                  const eff = getEffectiveSkillStatus(rec);
                  const isEditingThis = skillActionTarget === rec.skillName;
                  return (
                    <div
                      key={rec.skillName}
                      className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-white">{rec.skillName}</span>
                          <StatusBadge tone={SKILL_TONE[eff]}>
                            {WORKER_SKILL_STATUS_LABELS[eff]}
                          </StatusBadge>
                          {rec.level && <StatusBadge tone="neutral">{rec.level}</StatusBadge>}
                          {rec.expiresAt && (
                            <span className="text-[11px] text-slate-400">
                              Expire : <strong className="text-slate-200">{rec.expiresAt}</strong>
                            </span>
                          )}
                        </div>
                        {canValidateSkills && onValidateWorkerSkill && (
                          <button
                            type="button"
                            onClick={() => {
                              setSkillActionTarget(isEditingThis ? null : rec.skillName);
                              setSkillNextStatus(eff === 'validated' ? 'expired' : 'validated');
                              setSkillExpiresAt(rec.expiresAt || '');
                              setSkillReason('');
                              setSkillLevel(rec.level || 'intermediaire');
                              setSkillError(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 font-bold cursor-pointer"
                          >
                            {isEditingThis ? 'Fermer' : 'Décider'}
                          </button>
                        )}
                      </div>

                      {(rec.evidenceNote || rec.evidenceUrl || rec.rejectionReason) && (
                        <div className="text-[11px] text-slate-300 space-y-0.5">
                          {rec.evidenceNote && <p>Justificatif : {rec.evidenceNote}</p>}
                          {rec.evidenceUrl && (
                            <a
                              href={rec.evidenceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-300 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" /> Pièce jointe
                            </a>
                          )}
                          {rec.rejectionReason && (
                            <p className="text-rose-300">Motif de refus : {rec.rejectionReason}</p>
                          )}
                        </div>
                      )}

                      {rec.validationHistory && rec.validationHistory.length > 0 && (
                        <div className="text-[10px] text-slate-400 pt-1 border-t border-white/5 space-y-0.5">
                          {rec.validationHistory.slice(-3).map((h, i) => (
                            <div key={i}>
                              [{h.date.slice(0, 10)}] {h.authorName} ({h.authorRole}) :{' '}
                              {h.previousStatus || '—'} → <strong>{h.newStatus}</strong>
                              {h.reason ? ` — ${h.reason}` : ''}
                            </div>
                          ))}
                        </div>
                      )}

                      {isEditingThis && canValidateSkills && (
                        <form
                          onSubmit={handleApplySkillDecision}
                          className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2"
                        >
                          <div>
                            <label className="block text-[11px] text-slate-300 mb-1">Décision</label>
                            <select
                              value={skillNextStatus}
                              onChange={(e) =>
                                setSkillNextStatus(
                                  e.target.value as Extract<
                                    WorkerSkillStatus,
                                    'verified' | 'validated' | 'rejected' | 'expired'
                                  >
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                            >
                              <option value="verified">Vérifiée (sur pièces/terrain)</option>
                              <option value="validated">Validée (active pour matching)</option>
                              <option value="rejected">Refusée (motif ≥ 5 car.)</option>
                              <option value="expired">Expirée (bloquée)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-300 mb-1">Niveau</label>
                            <select
                              value={skillLevel}
                              onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                            >
                              <option value="debutant">Débutant</option>
                              <option value="intermediaire">Intermédiaire</option>
                              <option value="confirme">Confirmé</option>
                              <option value="expert">Expert</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-300 mb-1">
                              Expiration (optionnel)
                            </label>
                            <input
                              type="date"
                              value={skillExpiresAt}
                              onChange={(e) => setSkillExpiresAt(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-300 mb-1">
                              Motif / commentaire {skillNextStatus === 'rejected' ? '*' : ''}
                            </label>
                            <input
                              type="text"
                              required={skillNextStatus === 'rejected'}
                              value={skillReason}
                              onChange={(e) => setSkillReason(e.target.value)}
                              placeholder={
                                skillNextStatus === 'rejected'
                                  ? 'Motif obligatoire (min. 5 caractères)...'
                                  : 'Observation terrain...'
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                            />
                          </div>
                          <div className="sm:col-span-2 flex justify-end gap-2">
                            <button
                              type="submit"
                              disabled={skillSaving}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              {skillSaving && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>Enregistrer la décision</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {canValidateSkills && onValidateWorkerSkill && (
              <form
                onSubmit={handleAddValidatedSkill}
                className="p-3 rounded-xl bg-slate-900/70 border border-white/15 space-y-2.5"
              >
                <div className="font-bold text-sky-300 text-[11px] uppercase tracking-wider">
                  Ajouter / certifier une compétence directement
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      list="musala-catalog-skills"
                      value={newSkillName}
                      onChange={(e) => setNewSkillName(e.target.value)}
                      placeholder="Nom de compétence (ex. Pose de carrelage grand format)"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-white"
                    />
                    <datalist id="musala-catalog-skills">
                      {allCatalogSkillSuggestions.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>
                  <select
                    value={newSkillStatus}
                    onChange={(e) => setNewSkillStatus(e.target.value as 'verified' | 'validated')}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-white"
                  >
                    <option value="validated">Validée</option>
                    <option value="verified">Vérifiée</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={newSkillExpiresAt}
                    onChange={(e) => setNewSkillExpiresAt(e.target.value)}
                    title="Date d’expiration optionnelle"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-white"
                  />
                  <input
                    type="text"
                    value={newSkillNote}
                    onChange={(e) => setNewSkillNote(e.target.value)}
                    placeholder="Commentaire de validation (optionnel)"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-white"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={skillSaving}
                    className="px-3.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {skillSaving && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>Certifier cette compétence</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </ModalShell>
      )}

      {deleteTarget && onDeleteWorker && (
        <ConfirmModal
          isOpen
          onClose={() => !deletingWorker && setDeleteTarget(null)}
          onConfirm={async () => {
            setDeletingWorker(true);
            try {
              await onDeleteWorker(deleteTarget.id);
              onNotify(`Fiche travailleur « ${deleteTarget.fullName} » supprimée.`);
              setDeleteTarget(null);
            } catch (err) {
              onNotify(
                err instanceof Error ? err.message : 'Impossible de supprimer ce travailleur.'
              );
            } finally {
              setDeletingWorker(false);
            }
          }}
          title="Supprimer cette fiche travailleur"
          itemName={`${deleteTarget.professionalId || deleteTarget.id} — ${deleteTarget.fullName}`}
          message="La fiche sera supprimée définitivement de Firestore (bloqué automatiquement si des missions ou constats sont déjà liés)."
          confirmLabel={deletingWorker ? 'Suppression...' : 'Supprimer'}
          variant="danger"
        />
      )}
    </div>
  );
};
