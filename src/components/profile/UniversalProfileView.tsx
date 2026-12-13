import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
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
  ModalShell,
  SectionCard,
  StatusBadge,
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

  // Edit profile modal
  const [isEditOpen, setIsEditOpen] = useState(false);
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
      <div className="w-full h-full pt-28 pb-12 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-8 rounded-3xl bg-slate-950/85 border border-white/15 text-center space-y-4">
          <UserIcon className="w-10 h-10 text-sky-300 mx-auto" />
          <h1 className="text-xl font-extrabold">Connexion requise</h1>
          <p className="text-xs text-slate-300">
            Connectez-vous pour accéder à votre profil personnel et à votre espace Musala.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('connexion')}
            className="px-5 py-2.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold cursor-pointer"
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
    setIsEditOpen(true);
  };

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !canSelfEdit) return;
    setEditError(null);
    setSaving(true);
    try {
      const cleanDisplay =
        displayName.trim() || `${firstName.trim()} ${lastName.trim()}`.trim();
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

      // Step 1: Atomic Firestore commit BEFORE deleting old Supabase avatar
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

      // Step 2: Clean up superseded avatar only after Firestore commit succeeded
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
            ? 'Photo de profil mise à jour dans Supabase Storage.'
            : 'Photo de profil enregistrée (aperçu local encodé).',
      });
    } catch (err) {
      // Rollback newly uploaded object if Firestore commit failed (prevents orphan)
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
          'Erreur de permission lors de l’enregistrement de la photo sur votre profil. Vérifiez que votre compte est actif et que les règles Firestore sont à jour.';
      }
      setFeedback({
        tone: 'danger',
        text: friendlyMsg,
      });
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

    // Step 1: Clear Firestore references atomically FIRST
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

    // Step 2: Best-effort physical deletion in Supabase Storage when backend is configured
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
        ? 'Photo de profil supprimée physiquement de Supabase Storage.'
        : physicalDeleteError
        ? `Photo retirée de votre profil, mais la purge physique distante a échoué (${physicalDeleteError}).`
        : 'Photo retirée de votre profil (mode intérimaire sans backend Cloud Functions : le fichier distant n’a pas été purgé physiquement).',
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

  const content = (
    <div className="w-full max-w-5xl mx-auto space-y-6 text-white pb-24 sm:pb-16 min-w-0">
      {/* Top Identity Header — visually tailored per role/grade */}
      <div
        className={`relative overflow-hidden rounded-3xl backdrop-blur-2xl border shadow-2xl ${roleTheme.heroSurfaceClass}`}
      >
        <div className={`h-[3px] w-full ${roleTheme.heroTopHighlightClass}`} aria-hidden="true" />
        <div className="p-5 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <span className={`uppercase tracking-[0.18em] font-bold ${roleTheme.eyebrowClass}`}>
                ICDD · Profil
              </span>
              <span className="text-slate-600" aria-hidden="true">/</span>
              <span className="text-slate-300">{roleTheme.gradeTag}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('accueil')}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Accueil</span>
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-center gap-4 sm:gap-5 min-w-0">
              <div className="relative shrink-0 group">
                {currentAvatar && !avatarLoadError ? (
                  <img
                    src={currentAvatar}
                    alt={userProfile?.displayName || user.displayName || 'Profil'}
                    className={`w-18 h-18 sm:w-22 sm:h-22 object-cover bg-slate-800 ${roleTheme.avatarShapeClass} ${roleTheme.avatarFrameClass}`}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarLoadError(true)}
                  />
                ) : (
                  <div
                    className={`w-18 h-18 sm:w-22 sm:h-22 flex items-center justify-center text-2xl font-black ${roleTheme.avatarShapeClass} ${roleTheme.avatarFallbackClass} ${roleTheme.avatarFrameClass}`}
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
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-slate-900 hover:bg-slate-800 border border-white/25 text-white flex items-center justify-center shadow-lg cursor-pointer transition-transform hover:scale-105"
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
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
                    {userProfile?.displayName || user.displayName || 'Utilisateur ICDD'}
                  </h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${roleTheme.roleTagClass}`}
                  >
                    {roleLabel}
                  </span>
                  <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                </div>
                <p className="text-xs text-slate-300">{roleTheme.profileSubtitle}</p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                  <span className="truncate">{user.email}</span>
                  {linkedWorker?.professionalId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-200">{linkedWorker.professionalId}</span>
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
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${roleTheme.primaryButtonClass}`}
                >
                  <Briefcase className="w-4 h-4" />
                  <span>Ouvrir Mon Musala</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              {isAdmin && (isPrimaryOwner || sessionStatus === 'active') && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-violet-300" />
                  <span>Admin Site</span>
                </button>
              )}
            </div>
          </div>

          {/* Role-specific quick summary bar */}
          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl border ${roleTheme.highlightSurfaceClass}`}>
            {roleTheme.key === 'customer_manager' && (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Espace dédié</div>
                  <div className="text-xs font-bold text-white mt-0.5">{roleTheme.profileHeadline}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Canal client privilégié</div>
                  <div className="text-xs font-bold text-sky-200 mt-0.5 capitalize">
                    {userProfile?.preferredContact || 'whatsapp'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Portail client sans compte</div>
                  <button
                    type="button"
                    onClick={() => onNavigate('musala_client')}
                    className="text-xs font-bold text-[#00D7FF] hover:underline mt-0.5 cursor-pointer"
                  >
                    Ouvrir /musala/client →
                  </button>
                </div>
              </>
            )}
            {roleTheme.key === 'project_manager' && (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Responsabilité</div>
                  <div className="text-xs font-bold text-white mt-0.5">{roleTheme.profileHeadline}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Validation & Équipes</div>
                  <div className="text-xs font-bold text-indigo-200 mt-0.5">
                    Constats D1 · Équipes BOTH · Devis projets
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Autorité financière D2</div>
                  <div className="text-xs font-bold text-emerald-300 mt-0.5">
                    Conversion & dérogation tracée active
                  </div>
                </div>
              </>
            )}
            {roleTheme.key === 'team_lead' && (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Commandement</div>
                  <div className="text-xs font-bold text-white mt-0.5">{roleTheme.profileHeadline}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Actions terrain</div>
                  <div className="text-xs font-bold text-amber-200 mt-0.5">
                    Répartition tâches · Vérification étape 1
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Fiche technicien liée</div>
                  <div className="text-xs font-mono font-bold text-slate-200 mt-0.5">
                    {linkedWorker?.professionalId || 'Encadrement uniquement'}
                  </div>
                </div>
              </>
            )}
            {roleTheme.key === 'worker' && (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Métier officiel ICDD</div>
                  <div className="text-xs font-bold text-white mt-0.5">
                    {linkedWorker?.primaryTradeName || linkedWorker?.functionTitle || 'Technicien ICDD'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Équipe habituelle</div>
                  <div className="text-xs font-bold text-emerald-200 mt-0.5">
                    {linkedWorker?.primaryTeamName || 'En attente d’affectation'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Compétences & demandes</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5 tabular-nums">
                    {linkedWorker?.skills?.length || 0} compétence(s) · {myPendingRequests.length} demande(s)
                  </div>
                </div>
              </>
            )}
            {roleTheme.key === 'admin' && (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Niveau d’autorité</div>
                  <div className="text-xs font-bold text-white mt-0.5">
                    {isPrimaryOwner ? 'Propriétaire principal (OWNER)' : isDG ? 'Direction Générale (DG)' : 'Administrateur technique'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Gouvernance</div>
                  <div className="text-xs font-bold text-violet-200 mt-0.5">
                    {musalaAccess.spaces.length} espace(s) Musala accessibles
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Journal & habilitations</div>
                  <button
                    type="button"
                    onClick={() => onOpenMusalaSpace('admin')}
                    className="text-xs font-bold text-violet-300 hover:underline mt-0.5 cursor-pointer"
                  >
                    Ouvrir la console gouvernance →
                  </button>
                </div>
              </>
            )}
            {roleTheme.key === 'client' && (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Statut du compte</div>
                  <div className="text-xs font-bold text-white mt-0.5">Client ICDD</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Réalisations sauvegardées</div>
                  <div className="text-xs font-bold text-sky-200 mt-0.5 tabular-nums">
                    {favoriteProjects.length} projet(s) favori(s)
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Suivi chantier</div>
                  <button
                    type="button"
                    onClick={() => onNavigate('musala_client')}
                    className="text-xs font-bold text-[#00D7FF] hover:underline mt-0.5 cursor-pointer"
                  >
                    Accéder avec code secret →
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Status warning if account suspended/inactive */}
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
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          }
        >
          {feedback.text}
        </AlertBanner>
      )}

      {/* 4 Universal Profile Tabs (role-accented) */}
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
        <div className="space-y-4">
          <SectionCard
            accent={roleTheme.accent}
            title="Identité & coordonnées"
            subtitle="Vos informations personnelles autorisées (liées à votre UID Firebase Auth)."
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
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5 text-sky-300" />
                    <span>{hasCustomStoredPhoto ? 'Changer photo' : 'Ajouter photo'}</span>
                  </button>
                  {hasCustomStoredPhoto && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => setIsDeletePhotoOpen(true)}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/35 text-xs font-semibold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openEdit}
                    className="px-3.5 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] border border-sky-400/45 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Modifier</span>
                  </button>
                </div>
              )
            }
          >
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <dt className="text-slate-400 text-[11px]">Nom affiché</dt>
                <dd className="text-white font-semibold mt-0.5 break-words">
                  {userProfile?.displayName || user.displayName || 'Non renseigné'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 text-[11px]">Prénom</dt>
                <dd className="text-white font-semibold mt-0.5 break-words">
                  {userProfile?.firstName || linkedWorker?.firstName || 'Non renseigné'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 text-[11px]">Nom</dt>
                <dd className="text-white font-semibold mt-0.5 break-words">
                  {userProfile?.lastName || linkedWorker?.lastName || 'Non renseigné'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 text-[11px] flex items-center gap-1">
                  <Mail className="w-3 h-3 text-sky-400" /> Email (lecture seule)
                </dt>
                <dd className="text-slate-200 mt-0.5 break-all">{user.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-400 text-[11px] flex items-center gap-1">
                  <Phone className="w-3 h-3 text-sky-400" /> Téléphone
                </dt>
                <dd className="text-white font-semibold mt-0.5 break-words">
                  {userProfile?.phone || linkedWorker?.phone || 'Non renseigné'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 text-[11px]">Rôle système (protégé)</dt>
                <dd className="mt-0.5">
                  <StatusBadge tone={isAdmin ? 'accent' : 'info'}>{roleLabel}</StatusBadge>
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-slate-400 text-[11px]">Présentation</dt>
                <dd className="text-slate-200 mt-0.5 leading-relaxed whitespace-pre-line break-words">
                  {userProfile?.bio || linkedWorker?.bio || 'Aucune présentation renseignée.'}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-white/10">
                <dt className="text-slate-500 text-[10px] uppercase tracking-wider">
                  Identifiant Firebase Auth (UID — lecture seule)
                </dt>
                <dd className="text-sky-300/90 font-mono text-[11px] mt-0.5 break-all">
                  {user.uid}
                </dd>
              </div>
            </dl>
          </SectionCard>
        </div>
      )}

      {/* 2. MON MUSALA */}
      {activeTab === 'musala' && (
        <div className="space-y-4">
          <SectionCard
            accent={roleTheme.accent}
            title="Mon Musala"
            subtitle="Vos accès opérationnels sont calculés automatiquement depuis vos rôles et permissions vérifiés côté serveur."
          >
            {musalaAccess.canAccessMusala ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {musalaAccess.spaces.map((space) => {
                    const spaceTheme = getRoleVisualTheme(space.id);
                    return (
                      <button
                        key={space.id}
                        type="button"
                        onClick={() => onOpenMusalaSpace(space.id)}
                        className={`text-left p-4 rounded-2xl border transition-all group cursor-pointer flex flex-col justify-between gap-3 ${spaceTheme.highlightSurfaceClass} hover:bg-slate-800/85`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-white group-hover:underline">
                              {space.label}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${spaceTheme.roleTagClass}`}
                            >
                              {space.isPrimary
                                ? 'Espace principal'
                                : space.grantSource === 'admin_authority'
                                ? 'Supervision admin'
                                : 'Permission accordée'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {space.description}
                          </p>
                        </div>
                        <div className={`inline-flex items-center gap-1.5 text-xs font-bold ${spaceTheme.eyebrowClass} group-hover:text-white`}>
                          <span>Accéder à {spaceTheme.musalaTitle}</span>
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500">
                  Vous ne voyez ici que les espaces autorisés pour votre compte. Tout accès direct à un espace non autorisé est bloqué par les règles serveur.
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
                      : 'Aucun espace interne Musala attribué'
                  }
                >
                  {musalaAccess.blockedMessage}
                </AlertBanner>

                {musalaAccess.blockedReason === 'no_musala_role' && (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('musala_client')}
                      className="px-4 py-2.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] border border-sky-400/45 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4 text-[#00D7FF]" />
                      <span>Ouvrir le Portail Client (/musala/client)</span>
                    </button>
                    {onOpenQuoteModal && (
                      <button
                        type="button"
                        onClick={onOpenQuoteModal}
                        className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 text-xs font-semibold cursor-pointer"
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
        </div>
      )}

      {/* 3. MON ACTIVITÉ */}
      {activeTab === 'activity' && (
        <div className="space-y-4">
          {linkedWorker && (
            <SectionCard
              accent={roleTheme.accent}
              title="Activité professionnelle Musala"
              subtitle={`Fiche liée : ${linkedWorker.professionalId} — ${linkedWorker.functionTitle}`}
              action={
                musalaAccess.spaces.some((s) => s.id === 'worker') && (
                  <button
                    type="button"
                    onClick={() => onOpenMusalaSpace('worker')}
                    className="px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer"
                  >
                    Gérer mon profil pro →
                  </button>
                )
              }
            >
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <span>
                  Équipe habituelle :{' '}
                  <strong className="text-white">
                    {linkedWorker.primaryTeamName || 'Non rattachée'}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Compétences déclarées :{' '}
                  <strong className="text-white">{linkedWorker.skills?.length || 0}</strong>
                </span>
                <span>·</span>
                <span>
                  Demandes de poste en attente :{' '}
                  <strong className="text-amber-300">{myPendingRequests.length}</strong>
                </span>
              </div>
            </SectionCard>
          )}

          <SectionCard
            accent={roleTheme.accent}
            title={`Réalisations favorites (${favoriteProjects.length})`}
            action={
              <button
                type="button"
                onClick={() => onNavigate('realisations')}
                className="text-xs text-sky-300 hover:text-white font-semibold cursor-pointer"
              >
                Voir la galerie →
              </button>
            }
          >
            {favoriteProjects.length === 0 ? (
              <EmptyState
                icon={<Bookmark className="w-5 h-5" />}
                title="Aucun projet sauvegardé"
                description="Enregistrez vos réalisations ICDD préférées depuis la galerie pour les retrouver ici."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {favoriteProjects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      if (onSelectProject) onSelectProject(p);
                      else onNavigate('realisations');
                    }}
                    className="text-left flex items-center gap-3 p-3 rounded-2xl bg-slate-950/60 hover:bg-slate-800/80 border border-white/10 hover:border-sky-400/40 transition cursor-pointer group"
                  >
                    <img
                      src={p.coverImage}
                      alt={p.title}
                      className="w-14 h-14 rounded-xl object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate group-hover:text-sky-300">
                        {p.title}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {p.mainCategory} · {p.location}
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
        <div className="space-y-4">
          <SectionCard
            accent={roleTheme.accent}
            title="Préférences de communication"
            subtitle="Paramètres personnels stockés sur votre profil Firestore."
          >
            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  Canal de contact préféré
                </label>
                <div className="flex flex-wrap gap-2">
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
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition disabled:opacity-45 ${
                          active
                            ? 'bg-[#005EA6] border-sky-400/60 text-white'
                            : 'bg-slate-950/70 border-white/12 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center justify-between gap-4 p-3 rounded-xl bg-slate-950/60 border border-white/10 cursor-pointer">
                <div>
                  <div className="font-semibold text-white">Notifications par e-mail</div>
                  <div className="text-[11px] text-slate-400">
                    Recevoir les informations importantes liées à votre compte ICDD.
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={!canSelfEdit || savingSettings}
                  checked={userProfile?.emailNotifications !== false}
                  onChange={(e) =>
                    handleUpdatePreference({ emailNotifications: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#005EA6]"
                />
              </label>
            </div>
          </SectionCard>

          <SectionCard
            accent={roleTheme.accent}
            title="Sécurité & session"
            subtitle="Gestion de votre mot de passe Firebase Auth et déconnexion."
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {user.email && (
                  <button
                    type="button"
                    disabled={sendingReset}
                    onClick={handlePasswordReset}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {sendingReset ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-sky-300" />
                    )}
                    <span>Réinitialiser mon mot de passe</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => signOut()}
                className="px-4 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-xs font-bold text-rose-200 inline-flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Se déconnecter</span>
              </button>
            </div>
            <div className="mt-3 pt-3 border-t border-white/10 text-[11px] text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Session authentifiée Firebase Auth · Rôle et permissions vérifiés côté serveur (jamais modifiables depuis votre profil).
              </span>
            </div>
          </SectionCard>
        </div>
      )}

      {/* Edit Personal Info Modal */}
      {isEditOpen && (
        <ModalShell
          title="Modifier mes informations personnelles"
          subtitle="Votre rôle, statut et adresse e-mail ne peuvent pas être modifiés ici."
          onClose={() => !saving && setIsEditOpen(false)}
          maxWidth="lg"
        >
          <form onSubmit={handleSaveInfo} className="space-y-4 text-xs">
            {editError && <AlertBanner tone="danger">{editError}</AlertBanner>}

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Nom affiché *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Prénom</label>
                <input
                  type="text"
                  maxLength={80}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nom</label>
                <input
                  type="text"
                  maxLength={80}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Téléphone</label>
              <input
                type="tel"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+243 ..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Présentation ({bio.length}/1000)
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white focus:border-sky-400 resize-y"
              />
            </div>

            <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setIsEditOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] border border-sky-400/50 text-white font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Enregistrer</span>
              </button>
            </div>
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
            : 'Votre photo sera retirée de votre profil Firestore. Sans backend Cloud Functions configuré, le fichier distant ne peut pas être supprimé physiquement depuis le navigateur.'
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
