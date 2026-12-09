import React, { useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  Phone,
  Users,
  XCircle,
} from 'lucide-react';
import {
  MusalaPositionRequest,
  MusalaWorker,
  OFFICIAL_WORKER_POSITIONS,
  PositionRequestStatus,
} from '../../types/musala';
import { formatFirestoreDate } from '../../utils/csvExport';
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
  canManage: boolean;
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
    note?: string;
  }) => Promise<void>;
  onNotify: (msg: string) => void;
}

const REQ_META: Record<PositionRequestStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'En attente', tone: 'warning' },
  approved: { label: 'Approuvée', tone: 'success' },
  rejected: { label: 'Refusée', tone: 'danger' },
};

export const AdminWorkerProfilesTab: React.FC<AdminWorkerProfilesTabProps> = ({
  workers,
  positionRequests,
  canManage,
  currentUid,
  isPrimaryOwner = false,
  onReviewRequest,
  onUpdateOfficialPosition,
  onNotify,
}) => {
  const [reqFilter, setReqFilter] = useState<'pending' | 'all' | 'approved' | 'rejected'>('pending');
  const [workerSearch, setWorkerSearch] = useState('');
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});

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
  const [editTitleSelect, setEditTitleSelect] = useState('');
  const [editTitleCustom, setEditTitleCustom] = useState('');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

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
        (w.declaredSpecialty || '').toLowerCase().includes(q) ||
        (w.skills || []).some((s) => s.toLowerCase().includes(q))
    );
  }, [workers, workerSearch]);

  const openEditWorkerPosition = (w: MusalaWorker) => {
    const isPreset = (OFFICIAL_WORKER_POSITIONS as readonly string[]).includes(w.functionTitle);
    setEditWorker(w);
    setEditTitleSelect(isPreset ? w.functionTitle : '__other__');
    setEditTitleCustom(isPreset ? '' : w.functionTitle || '');
    setEditSpecialty(w.specialty || w.declaredSpecialty || '');
    setEditNote('');
    setEditError(null);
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
    setEditSaving(true);
    setEditError(null);
    try {
      await onUpdateOfficialPosition({
        workerId: editWorker.id,
        workerUid: editWorker.userId,
        workerName: editWorker.fullName,
        previousTitle: editWorker.functionTitle || '',
        newTitle: chosenTitle,
        newSpecialty: editSpecialty.trim() || undefined,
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
        subtitle="Consultez les photos, compétences déclarées, bios et ajustez les postes officiels ICDD."
      >
        <div className="space-y-4">
          <SearchFilterBar
            value={workerSearch}
            onChange={setWorkerSearch}
            placeholder="Rechercher par nom, ID pro, poste, spécialité ou compétence..."
            ariaLabel="Rechercher un profil travailleur"
          />

          {filteredWorkers.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="Aucun profil travailleur trouvé"
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filteredWorkers.map((w) => (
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
                          {w.professionalId && (
                            <StatusBadge tone="accent" mono>
                              {w.professionalId}
                            </StatusBadge>
                          )}
                        </div>
                        <div className="text-[11px] text-sky-200 font-semibold flex items-center gap-1 mt-0.5">
                          <Briefcase className="w-3 h-3 shrink-0" />
                          <span className="truncate">{w.functionTitle || 'Non attribué'}</span>
                        </div>
                        {w.declaredSpecialty && (
                          <div className="text-[11px] text-slate-400 truncate">
                            Spécialité déclarée : {w.declaredSpecialty}
                          </div>
                        )}
                      </div>
                    </div>

                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEditWorkerPosition(w)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Edit3 className="w-3 h-3 text-sky-300" />
                        <span>Poste</span>
                      </button>
                    )}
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

                  {w.skills && w.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 border-t border-white/5">
                      {w.skills.slice(0, 8).map((s) => (
                        <StatusBadge key={s} tone="neutral">
                          {s}
                        </StatusBadge>
                      ))}
                      {w.skills.length > 8 && (
                        <StatusBadge tone="info">+{w.skills.length - 8}</StatusBadge>
                      )}
                    </div>
                  )}

                  {w.verifiedSkills && w.verifiedSkills.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 text-[10px] text-emerald-300">
                      <Award className="w-3 h-3" />
                      <span>{w.verifiedSkills.join(', ')}</span>
                    </div>
                  )}
                </div>
              ))}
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
          title="Modifier le poste officiel ICDD"
          subtitle={`${editWorker.fullName} (${editWorker.professionalId || editWorker.id})`}
          onClose={() => !editSaving && setEditWorker(null)}
          maxWidth="md"
        >
          <form onSubmit={handleConfirmEditPosition} className="space-y-4 text-xs">
            {editError && <AlertBanner tone="danger">{editError}</AlertBanner>}

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Poste officiel *</label>
              <select
                value={editTitleSelect}
                onChange={(e) => setEditTitleSelect(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
              >
                {OFFICIAL_WORKER_POSITIONS.map((p) => (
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
    </div>
  );
};
