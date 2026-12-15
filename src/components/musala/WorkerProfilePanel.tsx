import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  Briefcase,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Edit3,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { uploadUserAvatar } from '../../lib/supabase';
import {
  DEFAULT_SEED_TRADES,
  MusalaAssignment,
  MusalaPositionRequest,
  MusalaTeam,
  MusalaTrade,
  MusalaWorker,
  MusalaWorkerReview,
  OFFICIAL_WORKER_POSITIONS,
  PositionRequestStatus,
} from '../../types/musala';
import {
  isTrustedPortalBackendConfigured,
  requestOwnAvatarDeletion,
} from '../../utils/clientPortalService';
import { formatFirestoreDate } from '../../utils/csvExport';
import { logMusalaActivity } from '../../utils/useMusala';
import {
  WORKER_AVAILABILITY_LABELS,
  WORKER_SKILL_STATUS_LABELS,
} from '../../utils/musalaHelpers';
import { getEffectiveSkillStatus } from '../../utils/musalaCoreLogic';
import {
  validateAvatarFile,
  validatePositionRequestInput,
  WorkerSelfEditablePayload,
} from '../../utils/profileAccess';
import { ConfirmModal } from '../shared/ConfirmModal';
import {
  AlertBanner,
  BadgeTone,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SectionCard,
  StatCard,
  StatusBadge,
  StepFormWizard,
} from '../shared/ui';

interface WorkerProfilePanelProps {
  worker: MusalaWorker | null;
  primaryTeam: MusalaTeam | null;
  allTeams: MusalaTeam[];
  trades?: MusalaTrade[];
  assignments: MusalaAssignment[];
  reviews: MusalaWorkerReview[];
  positionRequests: MusalaPositionRequest[];
  onUpdateMyWorkerProfile: (workerId: string, payload: WorkerSelfEditablePayload) => Promise<void>;
  onSubmitPositionRequest: (params: {
    worker: MusalaWorker;
    requestedFunctionTitle: string;
    requestedSpecialty?: string;
    reason: string;
  }) => Promise<string>;
  onNotify: (msg: string) => void;
}

const WORKER_STATUS_LABEL: Record<string, { label: string; tone: BadgeTone }> = {
  active: { label: 'Actif', tone: 'success' },
  on_leave: { label: 'En congé', tone: 'warning' },
  inactive: { label: 'Inactif', tone: 'neutral' },
  suspended: { label: 'Suspendu', tone: 'danger' },
};

const REQ_STATUS_META: Record<PositionRequestStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'En attente', tone: 'warning' },
  approved: { label: 'Approuvée', tone: 'success' },
  rejected: { label: 'Refusée', tone: 'danger' },
};

const EDIT_WORKER_STEPS = [
  { id: 'identity', label: 'Identité' },
  { id: 'specialty', label: 'Spécialité & Bio' },
  { id: 'skills', label: 'Compétences' },
];

const POSITION_REQ_STEPS = [
  { id: 'role', label: 'Poste souhaité' },
  { id: 'reason', label: 'Justification' },
  { id: 'confirm', label: 'Confirmation' },
];

function splitFullName(fullName?: string): { first: string; last: string } {
  const clean = (fullName || '').trim();
  if (!clean) return { first: '', last: '' };
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { first: parts[0], last: '' };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

export const WorkerProfilePanel: React.FC<WorkerProfilePanelProps> = ({
  worker,
  primaryTeam,
  allTeams,
  trades = [],
  assignments,
  reviews,
  positionRequests,
  onUpdateMyWorkerProfile,
  onSubmitPositionRequest,
  onNotify,
}) => {
  const { user, userProfile, syncOwnProfileAtomic } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editStep, setEditStep] = useState(0);
  const [isRequestOpen, setIsRequestOpen] = useState(false);
  const [reqStep, setReqStep] = useState(0);
  const [isDeletePhotoOpen, setIsDeletePhotoOpen] = useState(false);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  // Edit profile form states
  const derivedNames = splitFullName(worker?.fullName);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [declaredSpecialty, setDeclaredSpecialty] = useState('');
  const [bio, setBio] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [newSkill, setNewSkill] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Avatar upload states
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  // Position request form states
  const [reqTitle, setReqTitle] = useState('');
  const [reqCustomTitle, setReqCustomTitle] = useState('');
  const [reqSpecialty, setReqSpecialty] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqError, setReqError] = useState<string | null>(null);
  const [submittingReq, setSubmittingReq] = useState(false);

  const isOwnWorkerDoc = Boolean(worker && user && worker.userId === user.uid);

  const temporaryTeams = useMemo(() => {
    if (!worker) return [];
    return allTeams.filter(
      (t) =>
        t.type === 'temporary' &&
        t.status === 'active' &&
        Array.isArray(t.memberIds) &&
        t.memberIds.includes(worker.id)
    );
  }, [allTeams, worker]);

  const completedMissionsCount = useMemo(
    () => assignments.filter((a) => ['validated', 'closed'].includes(a.status)).length,
    [assignments]
  );

  const visibleReviews = useMemo(
    () => reviews.filter((r) => r.moderationStatus !== 'hidden'),
    [reviews]
  );

  const avgScore = useMemo(() => {
    if (!visibleReviews.length) return '—';
    const sum = visibleReviews.reduce((s, r) => s + (r.ratings?.overall || 0), 0);
    return (sum / visibleReviews.length).toFixed(1);
  }, [visibleReviews]);

  const myRequests = useMemo(() => {
    if (!user) return [];
    return positionRequests.filter((r) => r.workerUid === user.uid);
  }, [positionRequests, user]);

  const hasPendingRequest = myRequests.some((r) => r.status === 'pending');

  if (!worker) {
    return (
      <EmptyState
        icon={<UserIcon className="w-5 h-5" />}
        title="Aucune fiche travailleur liée à ce compte"
        description="Votre compte n’est pas encore associé à une fiche travailleur. Contactez un administrateur ICDD."
      />
    );
  }

  const displayFirstName = worker.firstName || derivedNames.first || 'Non renseigné';
  const displayLastName = worker.lastName || derivedNames.last || 'Non renseigné';
  const statusMeta = WORKER_STATUS_LABEL[worker.status] || { label: worker.status, tone: 'neutral' as BadgeTone };
  const availabilityKey = worker.availability || (worker.status === 'on_leave' ? 'on_leave' : 'available');
  const availabilityLabel = WORKER_AVAILABILITY_LABELS[availabilityKey] || availabilityKey;
  const availabilityTone: BadgeTone =
    availabilityKey === 'available' ? 'success' : availabilityKey === 'busy' ? 'warning' : 'danger';
  const tempHistory = (worker.teamHistory || []).filter((h) => h.type === 'temporary');
  const todayIso = new Date().toISOString().slice(0, 10);
  const positionChoices = Array.from(
    new Set([
      ...(trades.length > 0 ? trades : DEFAULT_SEED_TRADES)
        .filter((t) => t.status === 'active')
        .map((t) => t.name),
      ...OFFICIAL_WORKER_POSITIONS,
    ])
  );
  const currentAvatar = isOwnWorkerDoc
    ? photoPreviewUrl || worker.photoUrl || userProfile?.photoUrl || user?.photoURL || ''
    : worker.photoUrl || '';
  const hasRemovablePhoto = Boolean(worker.photoUrl);

  const openEditModal = () => {
    const names = splitFullName(worker.fullName);
    setFirstName(worker.firstName ?? names.first);
    setLastName(worker.lastName ?? names.last);
    setPhone(worker.phone || userProfile?.phone || '');
    setAddress(worker.address || '');
    setDeclaredSpecialty(worker.declaredSpecialty || '');
    setBio(worker.bio || userProfile?.bio || '');
    setSkills(Array.isArray(worker.skills) ? [...worker.skills] : []);
    setNewSkill('');
    setEditError(null);
    setEditStep(0);
    setIsEditOpen(true);
  };

  const handleAddSkill = () => {
    const clean = newSkill.trim();
    if (!clean) return;
    if (clean.length > 60) {
      setEditError('Une compétence ne doit pas dépasser 60 caractères.');
      return;
    }
    if (skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setNewSkill('');
      return;
    }
    if (skills.length >= 30) {
      setEditError('Maximum 30 compétences déclarées.');
      return;
    }
    setSkills((prev) => [...prev, clean]);
    setNewSkill('');
    setEditError(null);
  };

  const handleRemoveSkill = (skill: string) => {
    setSkills((prev) => prev.filter((s) => s !== skill));
  };

  const handleSaveProfile = async () => {
    if (savingProfile || !isOwnWorkerDoc) return;
    setEditError(null);

    const combinedName = `${firstName.trim()} ${lastName.trim()}`.trim();
    if (combinedName.length < 2) {
      setEditError('Indiquez au moins un prénom ou un nom valide (2 caractères minimum).');
      setEditStep(0);
      return;
    }

    setSavingProfile(true);
    try {
      const workerPatch: WorkerSelfEditablePayload = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        fullName: combinedName,
        phone: phone.trim(),
        address: address.trim(),
        declaredSpecialty: declaredSpecialty.trim(),
        bio: bio.trim(),
        skills,
      };
      if (userProfile) {
        await syncOwnProfileAtomic({
          userPatch: {
            displayName: combinedName,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            phone: phone.trim(),
            bio: bio.trim(),
          },
          workerId: worker.id,
          workerPatch,
        });
        await logMusalaActivity({
          action: 'worker.profile_self_update',
          resourceType: 'musala_workers',
          resourceId: worker.id,
          details: `Mise à jour atomique profil travailleur + utilisateur (champs: ${Object.keys(workerPatch).join(', ')})`,
          actorRole: userProfile.role || 'worker',
        });
      } else {
        await onUpdateMyWorkerProfile(worker.id, workerPatch);
      }

      setIsEditOpen(false);
      const msg = 'Votre profil professionnel a été mis à jour.';
      setFeedback({ tone: 'success', text: msg });
      onNotify(msg);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !isOwnWorkerDoc || uploadingPhoto) return;

    const check = validateAvatarFile(file);
    if (!check.ok) {
      setFeedback({ tone: 'danger', text: check.error });
      return;
    }

    const localPreview = URL.createObjectURL(file);
    setPhotoPreviewUrl(localPreview);
    setAvatarLoadError(false);
    setUploadingPhoto(true);
    setFeedback(null);

    const previousUrl = worker.photoUrl;
    const previousPath = worker.photoStoragePath;
    let uploaded: Awaited<ReturnType<typeof uploadUserAvatar>> | null = null;

    try {
      uploaded = await uploadUserAvatar(file, user.uid);

      if (userProfile) {
        await syncOwnProfileAtomic({
          userPatch: {
            photoUrl: uploaded.url,
            photoStoragePath: uploaded.objectPath,
          },
          workerId: worker.id,
          workerPatch: {
            photoUrl: uploaded.url,
            photoStoragePath: uploaded.objectPath,
          },
        });
        await logMusalaActivity({
          action: 'worker.avatar_update',
          resourceType: 'musala_workers',
          resourceId: worker.id,
          details: `Mise à jour atomique de la photo de profil (${uploaded.source})`,
          actorRole: userProfile.role || 'worker',
        });
      } else {
        await onUpdateMyWorkerProfile(worker.id, {
          photoUrl: uploaded.url,
          photoStoragePath: uploaded.objectPath,
        });
      }

      if (previousUrl && previousUrl !== uploaded.url && isTrustedPortalBackendConfigured) {
        try {
          const idToken = await user.getIdToken();
          await requestOwnAvatarDeletion({
            url: previousUrl,
            objectPath: previousPath,
            idToken,
          });
        } catch {
          // Non-blocking cleanup
        }
      }

      const msg =
        uploaded.source === 'supabase'
          ? 'Photo de profil enregistrée.'
          : 'Photo de profil enregistrée.';
      setFeedback({ tone: 'success', text: msg });
      onNotify(msg);
    } catch (err) {
      if (uploaded?.source === 'supabase' && isTrustedPortalBackendConfigured) {
        try {
          const idToken = await user.getIdToken();
          await requestOwnAvatarDeletion({
            url: uploaded.url,
            objectPath: uploaded.objectPath,
            bucket: uploaded.bucket,
            idToken,
          });
        } catch {
          // Best-effort rollback
        }
      }
      const rawMsg = err instanceof Error ? err.message : 'Échec du téléversement de la photo.';
      const friendlyMsg =
        rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions')
          ? 'Erreur de permission lors de l’enregistrement de la photo.'
          : rawMsg;
      setFeedback({ tone: 'danger', text: friendlyMsg });
    } finally {
      setUploadingPhoto(false);
      URL.revokeObjectURL(localPreview);
      setPhotoPreviewUrl(null);
    }
  };

  const handleConfirmDeletePhoto = async () => {
    if (!user || !isOwnWorkerDoc) return;
    const prevUrl = worker.photoUrl;
    const prevPath = worker.photoStoragePath;

    if (userProfile) {
      await syncOwnProfileAtomic({
        userPatch: { photoUrl: '', photoStoragePath: '' },
        workerId: worker.id,
        workerPatch: { photoUrl: '', photoStoragePath: '' },
      });
      await logMusalaActivity({
        action: 'worker.avatar_remove',
        resourceType: 'musala_workers',
        resourceId: worker.id,
        details: 'Suppression de la référence photo de profil',
        actorRole: userProfile.role || 'worker',
      });
    } else {
      await onUpdateMyWorkerProfile(worker.id, { photoUrl: '', photoStoragePath: '' });
    }
    setAvatarLoadError(false);

    let deletedPhysically = false;
    let physicalDeleteError: string | null = null;
    if (prevUrl && isTrustedPortalBackendConfigured) {
      try {
        const idToken = await user.getIdToken();
        const res = await requestOwnAvatarDeletion({
          url: prevUrl,
          objectPath: prevPath,
          idToken,
        });
        deletedPhysically = res.deletedPhysically;
      } catch (err) {
        physicalDeleteError = err instanceof Error ? err.message : 'Erreur distante';
      }
    }

    const msg = deletedPhysically
      ? 'Photo de profil supprimée.'
      : physicalDeleteError
        ? `Photo retirée de votre profil (${physicalDeleteError}).`
        : 'Photo retirée de votre profil.';
    setFeedback({ tone: 'info', text: msg });
    onNotify(msg);
  };

  const openPositionRequestModal = () => {
    setReqTitle('');
    setReqCustomTitle('');
    setReqSpecialty(worker.declaredSpecialty || '');
    setReqReason('');
    setReqError(null);
    setReqStep(0);
    setIsRequestOpen(true);
  };

  const chosenReqTitle = reqTitle === '__other__' ? reqCustomTitle.trim() : reqTitle.trim();

  const handleSubmitRequest = async () => {
    if (submittingReq || !isOwnWorkerDoc) return;

    const check = validatePositionRequestInput({
      currentFunctionTitle: worker.functionTitle || '',
      requestedFunctionTitle: chosenReqTitle,
      requestedSpecialty: reqSpecialty,
      reason: reqReason,
    });
    if (!check.ok) {
      setReqError(check.error);
      return;
    }

    setSubmittingReq(true);
    setReqError(null);
    try {
      await onSubmitPositionRequest({
        worker,
        requestedFunctionTitle: check.requestedFunctionTitle,
        requestedSpecialty: check.requestedSpecialty || undefined,
        reason: check.reason,
      });
      setIsRequestOpen(false);
      const msg = 'Demande de changement de poste envoyée à l’administration.';
      setFeedback({ tone: 'success', text: msg });
      onNotify(msg);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Erreur lors de l’envoi de la demande.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const editStepValid =
    editStep === 0 ? `${firstName.trim()} ${lastName.trim()}`.trim().length >= 2 : true;

  const reqStepValid =
    reqStep === 0
      ? Boolean(chosenReqTitle)
      : reqStep === 1
        ? reqReason.trim().length >= 10
        : Boolean(chosenReqTitle && reqReason.trim().length >= 10);

  return (
    <div className="space-y-6 min-w-0">
      {!isOwnWorkerDoc && (
        <AlertBanner tone="warning" title="Mode aperçu supervision">
          Vous consultez la fiche de <strong>{worker.fullName}</strong>. Les actions d’auto-édition sont réservées au titulaire.
        </AlertBanner>
      )}

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          action={
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Fermer le message"
            >
              <X className="w-4 h-4" />
            </button>
          }
        >
          {feedback.text}
        </AlertBanner>
      )}

      {/* Header card with avatar controls */}
      <SectionCard accent="emerald">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              {currentAvatar && !avatarLoadError ? (
                <img
                  src={currentAvatar}
                  alt={worker.fullName}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-white/20 bg-slate-900 shadow-xl"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadError(true)}
                />
              ) : (
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-400 text-slate-950 flex items-center justify-center font-display text-2xl font-extrabold border border-white/15 shadow-xl">
                  {(worker.fullName || 'T').charAt(0).toUpperCase()}
                </div>
              )}
              {isOwnWorkerDoc && !uploadingPhoto && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Changer la photo"
                  aria-label="Changer la photo"
                  className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-slate-900 hover:bg-[#005EA6] border border-white/25 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              )}
              {uploadingPhoto && (
                <div className="absolute inset-0 rounded-2xl bg-slate-950/75 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-[#00D7FF] animate-spin" />
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white truncate">
                  {worker.fullName}
                </h2>
                <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                <StatusBadge tone={availabilityTone}>{availabilityLabel}</StatusBadge>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300">
                {worker.professionalId && (
                  <>
                    <span className="font-mono font-bold text-[#00D7FF]">{worker.professionalId}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                  </>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <strong className="text-white">
                    {worker.primaryTradeCode ? `[${worker.primaryTradeCode}] ` : ''}
                    {worker.primaryTradeName || worker.functionTitle || 'Non attribué'}
                  </strong>
                </span>
              </div>
              {worker.unavailableUntil && (
                <p className="text-[11px] text-amber-300">
                  Indisponible jusqu’au : <strong>{worker.unavailableUntil}</strong>
                  {worker.availabilityNote ? ` (${worker.availabilityNote})` : ''}
                </p>
              )}
              {worker.declaredSpecialty && (
                <p className="text-xs text-slate-400">
                  Spécialité : <span className="text-emerald-300 font-semibold">{worker.declaredSpecialty}</span>
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                JPG, PNG ou WEBP · 2 Mo max.
              </p>
            </div>
          </div>

          {isOwnWorkerDoc && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleAvatarSelected}
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5 text-[#00D7FF]" />
                <span>{worker.photoUrl ? 'Remplacer photo' : 'Ajouter photo'}</span>
              </button>
              {hasRemovablePhoto && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => setIsDeletePhotoOpen(true)}
                  aria-label="Supprimer la photo"
                  className="min-h-[42px] px-3 py-2 rounded-2xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/35 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={openEditModal}
                className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] border border-[#00D7FF]/40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-[0_8px_20px_rgba(0,94,166,0.3)]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Modifier</span>
              </button>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Real KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          accent="emerald"
          label="Missions"
          value={assignments.length}
          sub="Total affectations"
          icon={<Compass className="w-4 h-4" />}
        />
        <StatCard
          accent="emerald"
          label="Terminées"
          value={completedMissionsCount}
          sub="Validées ou clôturées"
          tone="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <StatCard
          accent="emerald"
          label="Moyenne avis"
          value={avgScore === '—' ? '—' : `${avgScore} / 5`}
          sub={`${visibleReviews.length} avis visible(s)`}
          tone={avgScore !== '—' ? 'info' : 'default'}
          icon={<Star className="w-4 h-4" />}
        />
        <StatCard
          accent="emerald"
          label="Équipes temp."
          value={temporaryTeams.length}
          sub="Chantiers actifs"
          icon={<Users className="w-4 h-4" />}
        />
      </div>

      {/* Personal + Professional Info Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SectionCard
          accent="emerald"
          kicker="01 · Coordonnées"
          title="Informations personnelles"
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Prénom</dt>
              <dd className="text-white font-semibold mt-1 break-words">{displayFirstName}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Nom</dt>
              <dd className="text-white font-semibold mt-1 break-words">{displayLastName}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <Phone className="w-3 h-3 text-[#00D7FF]" /> Téléphone
              </dt>
              <dd className="text-white font-semibold mt-1 break-words">
                {worker.phone || 'Non renseigné'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <Mail className="w-3 h-3 text-[#00D7FF]" /> E-mail (protégé)
              </dt>
              <dd className="text-slate-200 mt-1 break-all">
                {worker.email || user?.email || 'Non renseignée'}
              </dd>
            </div>
            <div className="sm:col-span-2 pt-3 border-t border-white/10">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#00D7FF]" /> Adresse / Commune
              </dt>
              <dd className="text-slate-200 mt-1 break-words">
                {worker.address || 'Non renseignée'}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard
          accent="emerald"
          kicker="02 · Statut officiel"
          title="Informations professionnelles"
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Matricule</dt>
              <dd className="text-[#00D7FF] font-mono font-bold mt-1">
                {worker.professionalId || 'Non attribué'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Statut</dt>
              <dd className="mt-1">
                <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400" /> Métier officiel
              </dt>
              <dd className="text-white font-bold mt-1">
                {worker.primaryTradeCode ? `[${worker.primaryTradeCode}] ` : ''}
                {worker.primaryTradeName || worker.functionTitle || 'Non attribué'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Disponibilité</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                <StatusBadge tone={availabilityTone}>{availabilityLabel}</StatusBadge>
                {worker.unavailableUntil && (
                  <span className="text-[10px] text-amber-300">jusqu’au {worker.unavailableUntil}</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Spécialité</dt>
              <dd className="text-emerald-200 font-semibold mt-1">
                {worker.declaredSpecialty || worker.specialty || 'Non renseignée'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <Users className="w-3 h-3 text-[#00D7FF]" /> Équipe habituelle
              </dt>
              <dd className="text-white font-semibold mt-1">
                {primaryTeam?.name || worker.primaryTeamName || 'Non rattachée'}
              </dd>
            </div>
            <div className="sm:col-span-2 pt-3 border-t border-white/10">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#00D7FF]" /> Date d’intégration
              </dt>
              <dd className="text-slate-200 font-mono mt-1">{worker.hireDate || 'Non renseignée'}</dd>
            </div>
          </dl>
        </SectionCard>
      </div>

      {/* Bio & Skills */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SectionCard
          accent="emerald"
          kicker="03 · Parcours"
          title="Présentation professionnelle"
        >
          {worker.bio ? (
            <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line break-words">
              {worker.bio}
            </p>
          ) : (
            <p className="text-xs text-slate-400 italic">
              Aucune présentation renseignée. Utilisez « Modifier » pour décrire votre expérience.
            </p>
          )}
        </SectionCard>

        <SectionCard
          accent="emerald"
          kicker="04 · Savoir-faire"
          title="Compétences"
        >
          <div className="space-y-3">
            {(worker.skillRecords || []).length > 0 ? (
              <div className="divide-y divide-white/10">
                {worker.skillRecords!.map((rec) => {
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
                    <div key={rec.skillId || rec.skillName} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">{rec.skillName}</span>
                        <StatusBadge tone={tone}>
                          {WORKER_SKILL_STATUS_LABELS[eff] || eff}
                        </StatusBadge>
                      </div>
                      {rec.expiresAt && (
                        <div className="text-[10px] text-slate-400">Expiration : {rec.expiresAt}</div>
                      )}
                      {rec.rejectionReason && eff === 'rejected' && (
                        <div className="text-[10px] text-rose-300">Motif : {rec.rejectionReason}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : worker.skills && worker.skills.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {worker.skills.map((s) => (
                  <span key={s} className="px-3 py-1 rounded-xl bg-white/[0.04] border border-white/10 text-slate-200 text-xs">
                    {s}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Aucune compétence déclarée.</p>
            )}

            {worker.verifiedSkills && worker.verifiedSkills.length > 0 && (
              <div className="pt-3 border-t border-white/10">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-300 mb-2 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5" /> Validées ICDD
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {worker.verifiedSkills.map((s) => (
                    <StatusBadge key={s} tone="success">
                      ✓ {s}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            )}
          </div>
        </SectionCard>
      </div>

      {/* Official Position Change Request section */}
      <SectionCard
        accent="emerald"
        kicker="05 · Évolution"
        title="Poste officiel & demandes"
        subtitle="Le poste officiel est validé par la direction ICDD."
        action={
          isOwnWorkerDoc && (
            <button
              type="button"
              disabled={hasPendingRequest}
              onClick={openPositionRequestModal}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#005EA6]/25 hover:bg-[#005EA6]/40 border border-[#00D7FF]/35 text-[#00D7FF] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {hasPendingRequest ? 'Demande en attente' : 'Demander un changement'}
              </span>
            </button>
          )
        }
      >
        {myRequests.length === 0 ? (
          <p className="text-xs text-slate-400">
            Aucune demande de changement de poste enregistrée.
          </p>
        ) : (
          <div className="divide-y divide-white/10">
            {myRequests.map((req) => {
              const meta = REQ_STATUS_META[req.status] || { label: req.status, tone: 'neutral' as BadgeTone };
              return (
                <div key={req.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-white">
                      {req.currentFunctionTitle || 'Non défini'}{' '}
                      <span className="text-slate-500">→</span>{' '}
                      <span className="text-[#00D7FF]">{req.requestedFunctionTitle}</span>
                      {req.requestedSpecialty && (
                        <span className="text-slate-400 font-normal"> ({req.requestedSpecialty})</span>
                      )}
                    </div>
                    <StatusBadge tone={meta.tone}>
                      <Clock className="w-3 h-3" /> {meta.label}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed break-words">{req.reason}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>Soumise le : {formatFirestoreDate(req.createdAt) || '—'}</span>
                    {req.reviewedByName && (
                      <span>Traitée par : <strong className="text-slate-300">{req.reviewedByName}</strong></span>
                    )}
                    {req.reviewNote && (
                      <span className="text-slate-300">Note : {req.reviewNote}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* 3-Step Edit Profile Modal */}
      {isEditOpen && (
        <ModalShell
          kicker="Profil professionnel"
          title="Modifier mon profil"
          subtitle="3 étapes rapides · Votre poste officiel reste protégé."
          onClose={() => !savingProfile && setIsEditOpen(false)}
          maxWidth="lg"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveProfile();
            }}
          >
            {editError && (
              <div className="mb-4">
                <AlertBanner tone="danger">{editError}</AlertBanner>
              </div>
            )}

            <StepFormWizard
              steps={EDIT_WORKER_STEPS}
              currentStep={editStep}
              onStepChange={(idx) => {
                setEditError(null);
                setEditStep(idx);
              }}
              canProceed={editStepValid}
              validationMessage={
                !editStepValid ? 'Indiquez votre prénom et votre nom (2 caractères min.).' : null
              }
              submitting={savingProfile}
              submitLabel="Enregistrer"
              onSubmit={handleSaveProfile}
              onCancel={() => setIsEditOpen(false)}
            >
              {editStep === 0 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Prénom *</label>
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        maxLength={80}
                        className={ICDD_INPUT_CLASS}
                        placeholder="Ex. Jean"
                      />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Nom</label>
                      <input
                        type="text"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        maxLength={80}
                        className={ICDD_INPUT_CLASS}
                        placeholder="Ex. Mukendi"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Téléphone</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        maxLength={40}
                        className={ICDD_INPUT_CLASS}
                        placeholder="+243 ..."
                      />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Adresse / Commune</label>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        maxLength={200}
                        className={ICDD_INPUT_CLASS}
                        placeholder="Ex. Gombe, Kinshasa"
                      />
                    </div>
                  </div>
                </div>
              )}

              {editStep === 1 && (
                <div className="space-y-4">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Spécialité déclarée</label>
                    <input
                      type="text"
                      value={declaredSpecialty}
                      onChange={(e) => setDeclaredSpecialty(e.target.value)}
                      maxLength={120}
                      className={ICDD_INPUT_CLASS}
                      placeholder="Ex. Éclairage LED encastré, staff décoratif..."
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>
                      Présentation professionnelle ({bio.length}/1200)
                    </label>
                    <textarea
                      rows={4}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      maxLength={1200}
                      className={ICDD_TEXTAREA_CLASS}
                      placeholder="Décrivez votre parcours et votre expérience terrain..."
                    />
                  </div>
                </div>
              )}

              {editStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>
                      Compétences déclarées ({skills.length}/30)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newSkill}
                        onChange={(e) => setNewSkill(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSkill();
                          }
                        }}
                        maxLength={60}
                        className={ICDD_INPUT_CLASS}
                        placeholder="Ajouter une compétence puis Entrée..."
                      />
                      <button
                        type="button"
                        onClick={handleAddSkill}
                        className="min-h-[44px] px-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" /> Ajouter
                      </button>
                    </div>
                    {skills.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-3">
                        {skills.map((s) => (
                          <span
                            key={s}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/12 text-slate-200 text-xs"
                          >
                            <span>{s}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveSkill(s)}
                              className="text-slate-400 hover:text-rose-300 cursor-pointer"
                              aria-label={`Retirer ${s}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </StepFormWizard>
          </form>
        </ModalShell>
      )}

      {/* 3-Step Position Change Request Modal */}
      {isRequestOpen && (
        <ModalShell
          kicker="Évolution de poste"
          title="Demander un changement de poste"
          subtitle={`Poste actuel : ${worker.functionTitle || 'Non attribué'}`}
          onClose={() => !submittingReq && setIsRequestOpen(false)}
          maxWidth="lg"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitRequest();
            }}
          >
            {reqError && (
              <div className="mb-4">
                <AlertBanner tone="danger">{reqError}</AlertBanner>
              </div>
            )}

            <StepFormWizard
              steps={POSITION_REQ_STEPS}
              currentStep={reqStep}
              onStepChange={(idx) => {
                setReqError(null);
                setReqStep(idx);
              }}
              canProceed={reqStepValid}
              validationMessage={
                !reqStepValid
                  ? reqStep === 0
                    ? 'Choisissez le poste souhaité.'
                    : 'Saisissez une justification d’au moins 10 caractères.'
                  : null
              }
              submitting={submittingReq}
              submitLabel="Envoyer la demande"
              onSubmit={handleSubmitRequest}
              onCancel={() => setIsRequestOpen(false)}
            >
              {reqStep === 0 && (
                <div className="space-y-4">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Poste officiel souhaité *</label>
                    <select
                      value={reqTitle}
                      onChange={(e) => setReqTitle(e.target.value)}
                      required
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="">— Choisir un métier / poste —</option>
                      {positionChoices.map((pos) => (
                        <option key={pos} value={pos}>
                          {pos}
                        </option>
                      ))}
                      <option value="__other__">Autre poste (préciser)…</option>
                    </select>
                  </div>

                  {reqTitle === '__other__' && (
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Intitulé du poste *</label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={reqCustomTitle}
                        onChange={(e) => setReqCustomTitle(e.target.value)}
                        className={ICDD_INPUT_CLASS}
                        placeholder="Ex. Poseur aluminium / vitrier"
                      />
                    </div>
                  )}

                  <div>
                    <label className={ICDD_LABEL_CLASS}>Spécialité associée (optionnel)</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={reqSpecialty}
                      onChange={(e) => setReqSpecialty(e.target.value)}
                      className={ICDD_INPUT_CLASS}
                      placeholder="Ex. Haute tension résidentielle, froid commercial..."
                    />
                  </div>
                </div>
              )}

              {reqStep === 1 && (
                <div>
                  <label className={ICDD_LABEL_CLASS}>
                    Justification / expérience ({reqReason.length}/1000) *
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={10}
                    maxLength={1000}
                    value={reqReason}
                    onChange={(e) => setReqReason(e.target.value)}
                    className={ICDD_TEXTAREA_CLASS}
                    placeholder="Expliquez vos qualifications ou chantiers récents (min. 10 caractères)..."
                  />
                </div>
              )}

              {reqStep === 2 && (
                <div className="space-y-3">
                  <AlertBanner tone="info">
                    Votre poste officiel sera mis à jour uniquement après approbation de la direction ICDD.
                  </AlertBanner>
                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Poste actuel :</span>
                      <span className="font-semibold text-white">{worker.functionTitle || 'Non attribué'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Poste demandé :</span>
                      <span className="font-bold text-[#00D7FF]">{chosenReqTitle}</span>
                    </div>
                    {reqSpecialty.trim() && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Spécialité :</span>
                        <span className="text-slate-200">{reqSpecialty}</span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-white/10 text-slate-300">
                      {reqReason}
                    </div>
                  </div>
                </div>
              )}
            </StepFormWizard>
          </form>
        </ModalShell>
      )}

      {/* Delete Photo Confirmation */}
      <ConfirmModal
        isOpen={isDeletePhotoOpen}
        title="Supprimer votre photo de profil ?"
        itemName={worker.fullName}
        message={
          isTrustedPortalBackendConfigured
            ? 'Votre photo actuelle sera retirée de votre profil et supprimée physiquement de Supabase Storage.'
            : 'Votre photo actuelle sera retirée de votre profil Firestore.'
        }
        confirmLabel="Supprimer"
        severity="danger"
        onConfirm={handleConfirmDeletePhoto}
        onCancel={() => setIsDeletePhotoOpen(false)}
      />
    </div>
  );
};
