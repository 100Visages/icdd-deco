import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Bookmark,
  Briefcase,
  Camera,
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Phone,
  Settings,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { mergeFavoriteProjects } from '../../data/projects';
import { uploadUserAvatar } from '../../lib/supabase';
import { NavTab, Project } from '../../types';
import {
  isTrustedPortalBackendConfigured,
  requestOwnAvatarDeletion,
} from '../../utils/clientPortalService';
import { ROLE_LABELS } from '../../utils/musalaHelpers';
import { getRoleVisualTheme } from '../../utils/roleTheme';
import {
  MusalaInternalSpace,
  resolveAuthorizedMusalaSpaces,
  validateAvatarFile,
} from '../../utils/profileAccess';
import { useRealisations } from '../../utils/useAppData';
import { useMusalaPositionRequests, useMusalaWorkers } from '../../utils/useMusala';
import { ConfirmModal } from '../shared/ConfirmModal';
import {
  AlertBanner,
  BadgeTone,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SectionCard,
  StatusBadge,
  StepFormWizard,
  TabStrip,
} from '../shared/ui';

interface UniversalProfileViewProps {
  onNavigate: (tab: NavTab) => void;
  onOpenMusalaSpace: (space: MusalaInternalSpace) => void;
  onOpenQuoteModal?: () => void;
  onSelectProject?: (project: Project) => void;
  embedded?: boolean;
}

type ProfileTab = 'info' | 'musala' | 'activity' | 'settings';

const STATUS_BADGE_MAP: Record<string, { label: string; tone: BadgeTone }> = {
  active: { label: 'Actif', tone: 'success' },
  inactive: { label: 'Désactivé', tone: 'neutral' },
  suspended: { label: 'Suspendu', tone: 'danger' },
};

const EDIT_PROFILE_STEPS = [
  { id: 'identity', label: 'Identité' },
  { id: 'contact', label: 'Coordonnées' },
  { id: 'bio', label: 'Présentation' },
];

export const UniversalProfileView: React.FC<UniversalProfileViewProps> = ({
  onNavigate,
  onOpenMusalaSpace,
  onOpenQuoteModal,
  onSelectProject,
  embedded = false,
}) => {
  const {
    user,
    userProfile,
    isAdmin,
    isPrimaryOwner,
    isDG,
    sessionStatus,
    permissions,
    favorites,
    updateMyUserProfile,
    syncOwnProfileAtomic,
    resetPassword,
    signOut,
  } = useAuth();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('info');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);

  // Only subscribe to worker/position request docs when user is active internal staff
  const isInternalStaff =
    sessionStatus === 'active' &&
    (isAdmin || (userProfile?.role && userProfile.role !== 'client'));
  const { workers } = useMusalaWorkers(Boolean(isInternalStaff));
  const { requests: positionRequests } = useMusalaPositionRequests(Boolean(isInternalStaff));

  const linkedWorker = useMemo(
    () => workers.find((w) => w.userId === user?.uid) || null,
    [workers, user?.uid]
  );

  const myPendingRequests = useMemo(
    () => positionRequests.filter((r) => r.workerUid === user?.uid && r.status === 'pending'),
    [positionRequests, user?.uid]
  );

  // Strictly server-backed Musala access resolution (NEVER free choice)
  const musalaAccess = useMemo(
    () =>
      resolveAuthorizedMusalaSpaces({
        userProfile,
        sessionStatus,
        isAdmin,
        isPrimaryOwner,
        permissions,
      }),
    [userProfile, sessionStatus, isAdmin, isPrimaryOwner, permissions]
  );

  // Edit profile 3-step modal
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editStep, setEditStep] = useState(0);
  const [displayName, setDisplayName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Photo controls
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [isDeletePhotoOpen, setIsDeletePhotoOpen] = useState(false);

  // Settings
  const [savingSettings, setSavingSettings] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  const { realisations: liveRealisations } = useRealisations();
  const favoriteProjects = useMemo(
    () => mergeFavoriteProjects(favorites, liveRealisations),
    [favorites, liveRealisations]
  );

  if (!user) {
    return (
      <div className="w-full h-full pt-24 pb-24 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-7 sm:p-8 rounded-[28px] bg-slate-950/85 backdrop-blur-2xl border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.5)] text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#005EA6]/25 border border-[#00D7FF]/35 flex items-center justify-center mx-auto">
            <UserIcon className="w-6 h-6 text-[#00D7FF]" />
          </div>
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#00D7FF]">
              ICDD · Espace Personnel
            </div>
            <h1 className="font-display text-xl font-extrabold text-white">Connexion requise</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Connectez-vous pour accéder à votre profil personnel, vos favoris et votre espace Musala.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('connexion')}
            className="w-full min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold cursor-pointer shadow-[0_12px_28px_rgba(0,94,166,0.35)] transition-colors"
          >
            Aller à la connexion
          </button>
        </div>
      </div>
    );
  }

  const effectiveRole = isDG ? 'dg' : isAdmin ? 'admin' : userProfile?.role || 'client';
  const roleTheme = getRoleVisualTheme(effectiveRole);
  const roleLabel = isPrimaryOwner
    ? 'Propriétaire principal'
    : ROLE_LABELS[effectiveRole] || effectiveRole;
  const accountStatus = userProfile?.status || (sessionStatus === 'active' ? 'active' : 'inactive');
  const statusMeta = STATUS_BADGE_MAP[accountStatus] || { label: accountStatus, tone: 'neutral' as BadgeTone };
  const canSelfEdit = sessionStatus === 'active' && Boolean(userProfile);

  const currentAvatar =
    photoPreviewUrl ||
    userProfile?.photoUrl ||
    linkedWorker?.photoUrl ||
    user.photoURL ||
    '';

  const hasCustomStoredPhoto = Boolean(userProfile?.photoUrl || linkedWorker?.photoUrl);

  const openEdit = () => {
    setDisplayName(userProfile?.displayName || user.displayName || '');
    setFirstName(userProfile?.firstName || linkedWorker?.firstName || '');
    setLastName(userProfile?.lastName || linkedWorker?.lastName || '');
    setPhone(userProfile?.phone || linkedWorker?.phone || '');
    setBio(userProfile?.bio || linkedWorker?.bio || '');
    setEditError(null);
    setEditStep(0);
    setIsEditOpen(true);
  };

  const handleSaveInfo = async () => {
    if (saving || !canSelfEdit) return;
    const cleanDisplay =
      displayName.trim() || `${firstName.trim()} ${lastName.trim()}`.trim();
    if (!cleanDisplay) {
      setEditError('Veuillez indiquer un nom affiché ou votre prénom.');
      setEditStep(0);
      return;
    }

    setEditError(null);
    setSaving(true);
    try {
      const hasOwnedWorker = Boolean(linkedWorker && linkedWorker.userId === user.uid);

      await syncOwnProfileAtomic({
        userPatch: {
          displayName: cleanDisplay,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          bio: bio.trim(),
        },
        ...(hasOwnedWorker
          ? {
              workerId: linkedWorker!.id,
              workerPatch: {
                fullName: cleanDisplay,
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                phone: phone.trim(),
                bio: bio.trim(),
              },
            }
          : {}),
      });

      setIsEditOpen(false);
      setFeedback({ tone: 'success', text: 'Votre profil personnel a été enregistré.' });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canSelfEdit || uploadingPhoto) return;

    const check = validateAvatarFile(file);
    if (!check.ok) {
      setFeedback({ tone: 'danger', text: check.error });
      return;
    }

    const preview = URL.createObjectURL(file);
    setPhotoPreviewUrl(preview);
    setAvatarLoadError(false);
    setUploadingPhoto(true);
    setFeedback(null);

    const prevUrl = userProfile?.photoUrl || linkedWorker?.photoUrl || '';
    const prevPath = userProfile?.photoStoragePath || linkedWorker?.photoStoragePath || '';
    const hasOwnedWorker = Boolean(linkedWorker && linkedWorker.userId === user.uid);
    let uploaded: Awaited<ReturnType<typeof uploadUserAvatar>> | null = null;

    try {
      uploaded = await uploadUserAvatar(file, user.uid);

      await syncOwnProfileAtomic({
        userPatch: {
          photoUrl: uploaded.url,
          photoStoragePath: uploaded.objectPath,
        },
        ...(hasOwnedWorker
          ? {
              workerId: linkedWorker!.id,
              workerPatch: {
                photoUrl: uploaded.url,
                photoStoragePath: uploaded.objectPath,
              },
            }
          : {}),
      });

      if (prevUrl && prevUrl !== uploaded.url && isTrustedPortalBackendConfigured) {
        try {
          const idToken = await user.getIdToken();
          await requestOwnAvatarDeletion({ url: prevUrl, objectPath: prevPath, idToken });
        } catch {
          // Non-blocking cleanup
        }
      }

      setFeedback({
        tone: 'success',
        text:
          uploaded.source === 'supabase'
            ? 'Photo de profil mise à jour.'
            : 'Photo de profil enregistrée.',
      });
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
      const rawMsg = err instanceof Error ? err.message : 'Échec du téléversement.';
      let friendlyMsg = rawMsg;
      if (rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions')) {
        friendlyMsg =
          'Erreur de permission lors de l’enregistrement de la photo sur votre profil. Vérifiez que votre compte est actif.';
      }
      setFeedback({ tone: 'danger', text: friendlyMsg });
    } finally {
      setUploadingPhoto(false);
      URL.revokeObjectURL(preview);
      setPhotoPreviewUrl(null);
    }
  };

  const handleConfirmDeletePhoto = async () => {
    const targetUrl = userProfile?.photoUrl || linkedWorker?.photoUrl;
    const targetPath = userProfile?.photoStoragePath || linkedWorker?.photoStoragePath;
    const hasOwnedWorker = Boolean(linkedWorker && linkedWorker.userId === user.uid);

    await syncOwnProfileAtomic({
      userPatch: { photoUrl: '', photoStoragePath: '' },
      ...(hasOwnedWorker
        ? {
            workerId: linkedWorker!.id,
            workerPatch: { photoUrl: '', photoStoragePath: '' },
          }
        : {}),
    });
    setAvatarLoadError(false);

    let deletedPhysically = false;
    let physicalDeleteError: string | null = null;
    if (targetUrl && isTrustedPortalBackendConfigured) {
      try {
        const idToken = await user.getIdToken();
        const res = await requestOwnAvatarDeletion({
          url: targetUrl,
          objectPath: targetPath,
          idToken,
        });
        deletedPhysically = res.deletedPhysically;
      } catch (err) {
        physicalDeleteError = err instanceof Error ? err.message : 'Erreur distante';
      }
    }

    setFeedback({
      tone: 'info',
      text: deletedPhysically
        ? 'Photo de profil supprimée.'
        : physicalDeleteError
          ? `Photo retirée de votre profil (${physicalDeleteError}).`
          : 'Photo retirée de votre profil.',
    });
  };

  const handleUpdatePreference = async (patch: {
    preferredContact?: 'whatsapp' | 'phone' | 'email';
    emailNotifications?: boolean;
  }) => {
    if (!canSelfEdit || savingSettings) return;
    setSavingSettings(true);
    try {
      await updateMyUserProfile(patch);
      setFeedback({ tone: 'success', text: 'Préférences enregistrées.' });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Impossible de sauvegarder les préférences.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!user.email || sendingReset) return;
    setSendingReset(true);
    try {
      await resetPassword(user.email);
      setFeedback({
        tone: 'success',
        text: `Un lien de réinitialisation de mot de passe a été envoyé à ${user.email}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Échec de l’envoi du lien de réinitialisation.',
      });
    } finally {
      setSendingReset(false);
    }
  };

  const editStepValid =
    editStep === 0
      ? Boolean(displayName.trim() || firstName.trim() || lastName.trim())
      : true;

  const content = (
    <div className="w-full max-w-5xl mx-auto space-y-6 text-white pb-24 sm:pb-16 min-w-0">
      {/* Architectural Profile Hero — unified with ICDD Homepage */}
      <header className="relative overflow-hidden rounded-[28px] bg-slate-950/82 backdrop-blur-2xl border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.45)] p-5 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[11px]">
            <span className="font-mono font-bold uppercase tracking-[0.18em] text-[#00D7FF]">
              01 · Profil ICDD
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-300 font-medium">{roleTheme.gradeTag}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('accueil')}
            className="min-h-[40px] px-3.5 py-2 rounded-2xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Accueil</span>
          </button>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            <div className="relative shrink-0">
              {currentAvatar && !avatarLoadError ? (
                <img
                  src={currentAvatar}
                  alt={userProfile?.displayName || user.displayName || 'Profil'}
                  className={`w-20 h-20 sm:w-24 sm:h-24 object-cover bg-slate-900 border border-white/20 shadow-xl ${roleTheme.avatarShapeClass}`}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadError(true)}
                />
              ) : (
                <div
                  className={`w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center font-display text-2xl sm:text-3xl font-extrabold border border-white/15 shadow-xl ${roleTheme.avatarShapeClass} ${roleTheme.avatarFallbackClass}`}
                >
                  {(userProfile?.displayName || user.displayName || user.email || 'U')
                    .charAt(0)
                    .toUpperCase()}
                </div>
              )}
              {canSelfEdit && !uploadingPhoto && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Changer la photo de profil"
                  aria-label="Changer la photo de profil"
                  className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-slate-900 hover:bg-[#005EA6] border border-white/25 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              )}
              {uploadingPhoto && (
                <div
                  className={`absolute inset-0 bg-slate-950/75 flex items-center justify-center ${roleTheme.avatarShapeClass}`}
                >
                  <Loader2 className="w-5 h-5 text-[#00D7FF] animate-spin" />
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white truncate">
                  {userProfile?.displayName || user.displayName || 'Utilisateur ICDD'}
                </h1>
                <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
                {roleLabel}
                <span className="text-slate-600 mx-2" aria-hidden="true">·</span>
                <span className="text-slate-400">{roleTheme.profileSubtitle}</span>
              </p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                <span className="truncate">{user.email}</span>
                {linkedWorker?.professionalId && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#00D7FF]">{linkedWorker.professionalId}</span>
                  </>
                )}
                {linkedWorker?.functionTitle && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-200 font-medium">{linkedWorker.functionTitle}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {musalaAccess.canAccessMusala && musalaAccess.defaultSpace && (
              <button
                type="button"
                onClick={() => onOpenMusalaSpace(musalaAccess.defaultSpace!)}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] border border-[#00D7FF]/40 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_12px_28px_rgba(0,94,166,0.35)] transition-colors"
              >
                <Briefcase className="w-4 h-4 text-[#00D7FF]" />
                <span>Ouvrir Mon Musala</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {isAdmin && (isPrimaryOwner || sessionStatus === 'active') && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-violet-300" />
                <span>Admin Site</span>
              </button>
            )}
          </div>
        </div>

        {/* Hairline 3-column summary strip (matches homepage contrast strip) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10">
          {roleTheme.key === 'customer_manager' && (
            <>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Espace dédié</div>
                <div className="text-xs font-bold text-white mt-1">{roleTheme.profileHeadline}</div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Canal privilégié</div>
                <div className="text-xs font-bold text-[#00D7FF] mt-1 capitalize">
                  {userProfile?.preferredContact || 'whatsapp'}
                </div>
              </div>
              <div className="p-3.5 sm:px-4 flex flex-col justify-center">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Portail client</div>
                <button
                  type="button"
                  onClick={() => onNavigate('musala_client')}
                  className="text-left text-xs font-bold text-[#00D7FF] hover:underline mt-1 cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Ouvrir /musala/client</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
          {roleTheme.key === 'project_manager' && (
            <>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Responsabilité</div>
                <div className="text-xs font-bold text-white mt-1">{roleTheme.profileHeadline}</div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Validation & Équipes</div>
                <div className="text-xs font-bold text-indigo-200 mt-1">
                  Constats D1 · Équipes BOTH · Devis
                </div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Autorité D2</div>
                <div className="text-xs font-bold text-emerald-300 mt-1">
                  Conversion & dérogation tracée active
                </div>
              </div>
            </>
          )}
          {roleTheme.key === 'team_lead' && (
            <>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Commandement</div>
                <div className="text-xs font-bold text-white mt-1">{roleTheme.profileHeadline}</div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Actions terrain</div>
                <div className="text-xs font-bold text-amber-200 mt-1">
                  Répartition tâches · Vérification étape 1
                </div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Fiche liée</div>
                <div className="text-xs font-mono font-bold text-slate-200 mt-1">
                  {linkedWorker?.professionalId || 'Encadrement uniquement'}
                </div>
              </div>
            </>
          )}
          {roleTheme.key === 'worker' && (
            <>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Métier officiel</div>
                <div className="text-xs font-bold text-white mt-1">
                  {linkedWorker?.primaryTradeName || linkedWorker?.functionTitle || 'Technicien ICDD'}
                </div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Équipe habituelle</div>
                <div className="text-xs font-bold text-emerald-300 mt-1">
                  {linkedWorker?.primaryTeamName || 'En attente d’affectation'}
                </div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Compétences</div>
                <div className="text-xs font-bold text-slate-200 mt-1 tabular-nums">
                  {linkedWorker?.skills?.length || 0} compétence(s) · {myPendingRequests.length} demande(s)
                </div>
              </div>
            </>
          )}
          {roleTheme.key === 'admin' && (
            <>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Autorité</div>
                <div className="text-xs font-bold text-white mt-1">
                  {isPrimaryOwner ? 'Propriétaire principal (OWNER)' : isDG ? 'Direction Générale (DG)' : 'Administrateur'}
                </div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Gouvernance</div>
                <div className="text-xs font-bold text-violet-200 mt-1 tabular-nums">
                  {musalaAccess.spaces.length} espace(s) Musala accessibles
                </div>
              </div>
              <div className="p-3.5 sm:px-4 flex flex-col justify-center">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Supervision</div>
                <button
                  type="button"
                  onClick={() => onOpenMusalaSpace('admin')}
                  className="text-left text-xs font-bold text-violet-300 hover:underline mt-1 cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Console gouvernance</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
          {roleTheme.key === 'client' && (
            <>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Statut</div>
                <div className="text-xs font-bold text-white mt-1">Client ICDD</div>
              </div>
              <div className="p-3.5 sm:px-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Favoris</div>
                <div className="text-xs font-bold text-[#00D7FF] mt-1 tabular-nums">
                  {favoriteProjects.length} réalisation(s) sauvegardée(s)
                </div>
              </div>
              <div className="p-3.5 sm:px-4 flex flex-col justify-center">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Suivi chantier</div>
                <button
                  type="button"
                  onClick={() => onNavigate('musala_client')}
                  className="text-left text-xs font-bold text-[#00D7FF] hover:underline mt-1 cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Accéder avec code secret</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {(sessionStatus === 'suspended' || sessionStatus === 'inactive') && (
        <AlertBanner
          tone="danger"
          title={sessionStatus === 'suspended' ? 'Compte suspendu' : 'Compte désactivé'}
        >
          {musalaAccess.blockedMessage} La modification du profil et l’accès à Musala sont bloqués côté serveur.
        </AlertBanner>
      )}

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          action={
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          }
        >
          {feedback.text}
        </AlertBanner>
      )}

      {/* Navigation Tabs */}
      <TabStrip
        ariaLabel="Sections du profil personnel"
        activeId={activeTab}
        accent={roleTheme.accent}
        onSelect={(id) => setActiveTab(id as ProfileTab)}
        items={[
          { id: 'info', label: 'Mes informations', icon: UserIcon },
          {
            id: 'musala',
            label: 'Mon Musala',
            icon: Briefcase,
            badge: musalaAccess.spaces.length > 0 ? musalaAccess.spaces.length : undefined,
          },
          {
            id: 'activity',
            label: 'Mon activité',
            icon: Activity,
            badge: favorites.length + myPendingRequests.length || undefined,
          },
          { id: 'settings', label: 'Mes paramètres', icon: Settings },
        ]}
      />

      {/* 1. MES INFORMATIONS */}
      {activeTab === 'info' && (
        <SectionCard
          accent={roleTheme.accent}
          kicker="02 · Identité & coordonnées"
          title="Vos informations personnelles"
          subtitle="Données synchronisées avec votre compte authentifié ICDD."
          action={
            canSelfEdit && (
              <div className="flex flex-wrap items-center gap-2">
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
                  className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5 text-[#00D7FF]" />
                  <span>{hasCustomStoredPhoto ? 'Changer photo' : 'Ajouter photo'}</span>
                </button>
                {hasCustomStoredPhoto && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => setIsDeletePhotoOpen(true)}
                    aria-label="Supprimer la photo de profil"
                    className="min-h-[42px] px-3 py-2 rounded-2xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/35 text-xs font-semibold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={openEdit}
                  className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] border border-[#00D7FF]/40 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer shadow-[0_8px_20px_rgba(0,94,166,0.3)]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Modifier</span>
                </button>
              </div>
            )
          }
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5 text-xs">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Nom affiché</dt>
              <dd className="text-white font-bold text-sm mt-1 break-words">
                {userProfile?.displayName || user.displayName || 'Non renseigné'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Prénom</dt>
              <dd className="text-white font-semibold mt-1 break-words">
                {userProfile?.firstName || linkedWorker?.firstName || 'Non renseigné'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Nom</dt>
              <dd className="text-white font-semibold mt-1 break-words">
                {userProfile?.lastName || linkedWorker?.lastName || 'Non renseigné'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <Mail className="w-3 h-3 text-[#00D7FF]" /> E-mail (protégé)
              </dt>
              <dd className="text-slate-200 mt-1 break-all">{user.email || '—'}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 inline-flex items-center gap-1">
                <Phone className="w-3 h-3 text-[#00D7FF]" /> Téléphone
              </dt>
              <dd className="text-white font-semibold mt-1 break-words">
                {userProfile?.phone || linkedWorker?.phone || 'Non renseigné'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Rôle système</dt>
              <dd className="mt-1">
                <StatusBadge tone={isAdmin ? 'accent' : 'info'}>{roleLabel}</StatusBadge>
              </dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-3 pt-4 border-t border-white/10">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Présentation</dt>
              <dd className="text-slate-200 mt-1.5 leading-relaxed whitespace-pre-line break-words">
                {userProfile?.bio || linkedWorker?.bio || 'Aucune présentation renseignée.'}
              </dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-3 pt-3 border-t border-white/10">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                Identifiant unique (UID)
              </dt>
              <dd className="text-[#00D7FF]/90 font-mono text-[11px] mt-1 break-all">
                {user.uid}
              </dd>
            </div>
          </dl>
        </SectionCard>
      )}

      {/* 2. MON MUSALA */}
      {activeTab === 'musala' && (
        <SectionCard
          accent={roleTheme.accent}
          kicker="03 · Espaces opérationnels"
          title="Mon Musala"
          subtitle="Vos espaces disponibles sont déterminés automatiquement selon votre rôle vérifié."
        >
          {musalaAccess.canAccessMusala ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {musalaAccess.spaces.map((space, idx) => {
                  const spaceTheme = getRoleVisualTheme(space.id);
                  return (
                    <button
                      key={space.id}
                      type="button"
                      onClick={() => onOpenMusalaSpace(space.id)}
                      className="text-left p-5 rounded-[22px] bg-white/[0.03] hover:bg-white/[0.07] border border-white/12 hover:border-[#00D7FF]/45 transition-all group cursor-pointer flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#00D7FF]">
                            0{idx + 1} · {space.isPrimary ? 'Principal' : space.grantSource === 'admin_authority' ? 'Supervision' : 'Autorisé'}
                          </span>
                          <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-[#00D7FF] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                        </div>
                        <div className="font-display text-base font-extrabold text-white">
                          {space.label}
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {space.description}
                        </p>
                      </div>
                      <div className="text-xs font-bold text-[#00D7FF] inline-flex items-center gap-1.5">
                        <span>Accéder à {spaceTheme.musalaTitle}</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400">
                Seuls les espaces associés à votre compte sont affichés ici.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <AlertBanner
                tone={
                  musalaAccess.blockedReason === 'suspended' ||
                  musalaAccess.blockedReason === 'inactive'
                    ? 'danger'
                    : 'info'
                }
                title={
                  musalaAccess.blockedReason === 'suspended'
                    ? 'Accès Musala suspendu'
                    : musalaAccess.blockedReason === 'inactive'
                      ? 'Compte désactivé'
                      : 'Portail client disponible'
                }
              >
                {musalaAccess.blockedMessage}
              </AlertBanner>

              {musalaAccess.blockedReason === 'no_musala_role' && (
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('musala_client')}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] border border-[#00D7FF]/40 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-[0_10px_24px_rgba(0,94,166,0.3)]"
                  >
                    <KeyRound className="w-4 h-4 text-[#00D7FF]" />
                    <span>Suivre ma commande (Portail Client)</span>
                  </button>
                  {onOpenQuoteModal && (
                    <button
                      type="button"
                      onClick={onOpenQuoteModal}
                      className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-100 text-xs font-semibold cursor-pointer"
                    >
                      Demander un devis
                    </button>
                  )}
                </div>
              )}

              {(musalaAccess.blockedReason === 'suspended' ||
                musalaAccess.blockedReason === 'inactive') && (
                <div className="inline-flex items-center gap-2 text-xs text-rose-300">
                  <Ban className="w-4 h-4" />
                  <span>Contactez la direction ICDD pour toute demande de réactivation.</span>
                </div>
              )}
            </div>
          )}
        </SectionCard>
      )}

      {/* 3. MON ACTIVITÉ */}
      {activeTab === 'activity' && (
        <div className="space-y-5">
          {linkedWorker && (
            <SectionCard
              accent={roleTheme.accent}
              kicker="03 · Fiche métier"
              title="Activité professionnelle Musala"
              subtitle={`${linkedWorker.professionalId} · ${linkedWorker.functionTitle}`}
              action={
                musalaAccess.spaces.some((s) => s.id === 'worker') && (
                  <button
                    type="button"
                    onClick={() => onOpenMusalaSpace('worker')}
                    className="min-h-[40px] px-3.5 py-2 rounded-2xl bg-[#005EA6]/25 hover:bg-[#005EA6]/40 border border-[#00D7FF]/35 text-[#00D7FF] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <span>Mon carnet terrain</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10">
                <div className="p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Équipe habituelle</div>
                  <div className="text-xs font-bold text-white mt-1">
                    {linkedWorker.primaryTeamName || 'Non rattachée'}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Compétences</div>
                  <div className="text-xs font-bold text-white mt-1 tabular-nums">
                    {linkedWorker.skills?.length || 0} déclarée(s)
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Évolution de poste</div>
                  <div className="text-xs font-bold text-amber-300 mt-1 tabular-nums">
                    {myPendingRequests.length} demande(s) en attente
                  </div>
                </div>
              </div>
            </SectionCard>
          )}

          <SectionCard
            accent={roleTheme.accent}
            kicker="04 · Inspirations"
            title={`Réalisations favorites (${favoriteProjects.length})`}
            action={
              <button
                type="button"
                onClick={() => onNavigate('realisations')}
                className="text-xs text-[#00D7FF] hover:text-white font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <span>Voir la galerie</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            }
          >
            {favoriteProjects.length === 0 ? (
              <EmptyState
                icon={<Bookmark className="w-5 h-5" />}
                title="Aucun projet sauvegardé"
                description="Enregistrez vos réalisations ICDD préférées depuis le catalogue pour les retrouver ici."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {favoriteProjects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      if (onSelectProject) onSelectProject(p);
                      else onNavigate('realisations');
                    }}
                    className="text-left rounded-[22px] overflow-hidden bg-slate-900/70 border border-white/12 hover:border-[#00D7FF]/45 transition-all cursor-pointer group"
                  >
                    <div className="relative aspect-[16/9] overflow-hidden bg-slate-900">
                      <img
                        src={p.coverImage}
                        alt={p.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent" />
                      <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#00D7FF] truncate">
                            {p.mainCategory} · {p.location}
                          </div>
                          <div className="font-display text-sm font-extrabold text-white truncate mt-0.5">
                            {p.title}
                          </div>
                        </div>
                        <span className="w-8 h-8 rounded-full bg-white/15 backdrop-blur-md flex items-center justify-center text-white shrink-0 group-hover:bg-[#005EA6] transition-colors">
                          <ArrowUpRight className="w-4 h-4" />
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* 4. MES PARAMÈTRES */}
      {activeTab === 'settings' && (
        <div className="space-y-5">
          <SectionCard
            accent={roleTheme.accent}
            kicker="05 · Préférences"
            title="Préférences de communication"
            subtitle="Choisissez comment notre équipe peut vous joindre rapidement."
          >
            <div className="space-y-4 text-xs">
              <div>
                <label className={ICDD_LABEL_CLASS}>Canal de contact préféré</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['whatsapp', 'WhatsApp'],
                      ['phone', 'Téléphone'],
                      ['email', 'E-mail'],
                    ] as const
                  ).map(([val, label]) => {
                    const active = (userProfile?.preferredContact || 'whatsapp') === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        disabled={!canSelfEdit || savingSettings}
                        onClick={() => handleUpdatePreference({ preferredContact: val })}
                        className={`min-h-[44px] px-3 py-2 rounded-2xl border text-xs font-bold cursor-pointer transition-all disabled:opacity-45 ${
                          active
                            ? 'bg-[#005EA6] border-[#00D7FF]/50 text-white shadow-[0_8px_20px_rgba(0,94,166,0.3)]'
                            : 'bg-white/[0.04] border-white/12 text-slate-300 hover:bg-white/[0.08]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.03] border border-white/10 cursor-pointer hover:bg-white/[0.05] transition-colors">
                <div>
                  <div className="font-bold text-white">Notifications par e-mail</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Recevoir les alertes importantes liées à votre compte ICDD.
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={!canSelfEdit || savingSettings}
                  checked={userProfile?.emailNotifications !== false}
                  onChange={(e) =>
                    handleUpdatePreference({ emailNotifications: e.target.checked })
                  }
                  className="w-5 h-5 accent-[#005EA6] shrink-0"
                />
              </label>
            </div>
          </SectionCard>

          <SectionCard
            accent={roleTheme.accent}
            kicker="06 · Sécurité"
            title="Sécurité & session"
            subtitle="Gestion de votre mot de passe et déconnexion sécurisée."
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              {user.email && (
                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={handlePasswordReset}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {sendingReset ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Lock className="w-4 h-4 text-[#00D7FF]" />
                  )}
                  <span>Réinitialiser mon mot de passe</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => signOut()}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-rose-950/60 hover:bg-rose-900/75 border border-rose-500/40 text-xs font-bold text-rose-200 inline-flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Se déconnecter</span>
              </button>
            </div>
            <div className="mt-4 pt-3.5 border-t border-white/10 text-[11px] text-slate-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Session authentifiée · Rôle et accès vérifiés côté serveur.
              </span>
            </div>
          </SectionCard>
        </div>
      )}

      {/* 3-Step Edit Personal Info Modal */}
      {isEditOpen && (
        <ModalShell
          kicker="Profil personnel"
          title="Modifier mes informations"
          subtitle="Formulaire simplifié en 3 étapes rapides."
          onClose={() => !saving && setIsEditOpen(false)}
          maxWidth="lg"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveInfo();
            }}
          >
            {editError && (
              <div className="mb-4">
                <AlertBanner tone="danger">{editError}</AlertBanner>
              </div>
            )}

            <StepFormWizard
              steps={EDIT_PROFILE_STEPS}
              currentStep={editStep}
              onStepChange={(idx) => {
                setEditError(null);
                setEditStep(idx);
              }}
              canProceed={editStepValid}
              validationMessage={
                !editStepValid ? 'Indiquez un nom affiché ou un prénom pour continuer.' : null
              }
              submitting={saving}
              submitLabel="Enregistrer le profil"
              onSubmit={handleSaveInfo}
              onCancel={() => setIsEditOpen(false)}
            >
              {editStep === 0 && (
                <div className="space-y-4">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Nom affiché *</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex. Jean Mukendi"
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Prénom</label>
                      <input
                        type="text"
                        maxLength={80}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Prénom"
                        className={ICDD_INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Nom</label>
                      <input
                        type="text"
                        maxLength={80}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Nom"
                        className={ICDD_INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>
              )}

              {editStep === 1 && (
                <div className="space-y-4">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Téléphone (WhatsApp / Appel)</label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+243 ..."
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 text-xs space-y-1">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                      Adresse e-mail liée (lecture seule)
                    </div>
                    <div className="text-slate-200 font-medium break-all">{user.email || '—'}</div>
                  </div>
                </div>
              )}

              {editStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>
                      Présentation ({bio.length}/1000)
                    </label>
                    <textarea
                      rows={4}
                      maxLength={1000}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Parlez brièvement de votre activité ou de vos attentes..."
                      className={ICDD_TEXTAREA_CLASS}
                    />
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-400">Aperçu :</span>
                    <span className="font-bold text-white">
                      {displayName.trim() || `${firstName} ${lastName}`.trim() || '—'} · {phone.trim() || 'Sans téléphone'}
                    </span>
                  </div>
                </div>
              )}
            </StepFormWizard>
          </form>
        </ModalShell>
      )}

      {/* Delete Photo Confirm */}
      <ConfirmModal
        isOpen={isDeletePhotoOpen}
        title="Supprimer votre photo de profil ?"
        itemName={userProfile?.displayName || user.email || undefined}
        message={
          isTrustedPortalBackendConfigured
            ? 'Votre photo sera retirée de votre profil et supprimée physiquement de Supabase Storage.'
            : 'Votre photo sera retirée de votre profil Firestore.'
        }
        confirmLabel="Supprimer"
        severity="danger"
        onConfirm={handleConfirmDeletePhoto}
        onCancel={() => setIsDeletePhotoOpen(false)}
      />
    </div>
  );

  if (embedded) return content;

  return (
    <div
      id="profil-view-container"
      className="w-full h-full min-h-0 overflow-y-auto pt-24 sm:pt-28 px-3.5 sm:px-6 md:px-10 custom-scrollbar"
    >
      {content}
    </div>
  );
};
