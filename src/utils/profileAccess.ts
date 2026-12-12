/**
 * Pure access resolution, avatar validation, and strict allowlist payload builders
 * for the Universal ICDD Profile ("Mon profil" / "Mon Musala") and Worker Professional Profile.
 *
 * Security invariants:
 * - Zero reliance on email comparison for privileges; strictly based on verified role, status, and permissions.
 * - Self-update builders strictly strip all sensitive/privileged fields (role, status, uid, workerId, salary,
 *   official functionTitle, verifiedSkills, teamId, admin flags, review/mission histories).
 * - Directly unit-testable without Firebase client runtime.
 */

import type { SessionStatus, UserProfile } from '../types';
import type { MusalaPermission } from '../types/musala';

export type MusalaInternalSpace =
  | 'admin'
  | 'project_manager'
  | 'customer_manager'
  | 'team_lead'
  | 'worker';

export interface AuthorizedSpaceDescriptor {
  id: MusalaInternalSpace;
  label: string;
  description: string;
  isPrimary: boolean;
  grantSource: 'role' | 'admin_authority' | 'permission';
}

export interface MusalaAccessResolution {
  canAccessMusala: boolean;
  defaultSpace: MusalaInternalSpace | null;
  spaces: AuthorizedSpaceDescriptor[];
  blockedReason:
    | null
    | 'unauthenticated'
    | 'loading'
    | 'suspended'
    | 'inactive'
    | 'missing_profile'
    | 'error'
    | 'no_musala_role';
  blockedMessage: string | null;
}

const SPACE_META: Record<MusalaInternalSpace, { label: string; description: string }> = {
  admin: {
    label: 'Administration Musala',
    description: 'Gouvernance centrale, utilisateurs, permissions, demandes de poste et journaux d’audit.',
  },
  project_manager: {
    label: 'Project Manager',
    description: 'Pilotage des projets, équipes, affectations, validations techniques et portail client.',
  },
  customer_manager: {
    label: 'Espace Commercial',
    description: 'Suivi des commandes, rendez-vous de constat (mar/jeu/sam) et relation client.',
  },
  team_lead: {
    label: 'Chef d’équipe',
    description: 'Coordination de votre équipe, tâches terrain et vérification des rapports.',
  },
  worker: {
    label: 'Espace Travailleur',
    description: 'Vos missions, tâches assignées, rapports d’avancement, évaluations et profil pro.',
  },
};

/**
 * Resolves the exact Musala workspaces an authenticated user is authorized to open.
 * Never allows free choice of unauthorized roles and strictly blocks suspended/inactive accounts.
 */
export function resolveAuthorizedMusalaSpaces(params: {
  userProfile: Pick<UserProfile, 'role' | 'status' | 'workerId'> | null;
  sessionStatus: SessionStatus;
  isAdmin: boolean;
  isPrimaryOwner?: boolean;
  permissions?: MusalaPermission[];
}): MusalaAccessResolution {
  const { userProfile, sessionStatus, isAdmin, isPrimaryOwner = false, permissions = [] } = params;

  if (sessionStatus === 'loading') {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'loading',
      blockedMessage: 'Vérification de vos autorisations en cours…',
    };
  }

  if (sessionStatus === 'unauthenticated') {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'unauthenticated',
      blockedMessage: 'Connectez-vous pour accéder à votre espace Musala.',
    };
  }

  if (sessionStatus === 'suspended' || userProfile?.status === 'suspended') {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'suspended',
      blockedMessage:
        'Votre compte est actuellement suspendu. L’accès aux espaces Musala est désactivé jusqu’à réactivation par la direction ICDD.',
    };
  }

  if (sessionStatus === 'inactive' || userProfile?.status === 'inactive') {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'inactive',
      blockedMessage:
        'Votre compte est désactivé. Contactez un administrateur ICDD pour rétablir votre accès Musala.',
    };
  }

  if (sessionStatus === 'missing_profile') {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'missing_profile',
      blockedMessage:
        'Profil utilisateur introuvable dans Firestore. Aucun accès Musala n’est accordé par défaut.',
    };
  }

  if (sessionStatus === 'error') {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'error',
      blockedMessage:
        'Impossible de vérifier vos permissions pour le moment. Réessayez ou contactez un administrateur.',
    };
  }

  // Active Primary Owner can supervise all operational spaces.
  // Technical secondary Admin (`/admins/{uid}.role == 'admin'`) only gets 'admin' (plus any explicit grants).
  const isDgCaller = userProfile?.role === 'dg';
  if (isPrimaryOwner || (isAdmin && isDgCaller)) {
    const order: MusalaInternalSpace[] = [
      'admin',
      'project_manager',
      'customer_manager',
      'team_lead',
      'worker',
    ];
    return {
      canAccessMusala: true,
      defaultSpace: 'admin',
      spaces: order.map((id) => ({
        id,
        label: SPACE_META[id].label,
        description: SPACE_META[id].description,
        isPrimary: id === 'admin',
        grantSource: 'admin_authority',
      })),
      blockedReason: null,
      blockedMessage: null,
    };
  }

  if (isAdmin && !isPrimaryOwner && userProfile?.role !== 'dg') {
    const permSet = new Set<MusalaPermission>(permissions);
    const spaces: AuthorizedSpaceDescriptor[] = [
      {
        id: 'admin',
        label: SPACE_META.admin.label,
        description: SPACE_META.admin.description,
        isPrimary: true,
        grantSource: 'admin_authority',
      },
    ];
    if (permSet.has('projects.create') || permSet.has('projects.validate')) {
      spaces.push({
        id: 'project_manager',
        label: SPACE_META.project_manager.label,
        description: SPACE_META.project_manager.description,
        isPrimary: false,
        grantSource: 'permission',
      });
    }
    if (permSet.has('orders.create') || permSet.has('orders.financials')) {
      spaces.push({
        id: 'customer_manager',
        label: SPACE_META.customer_manager.label,
        description: SPACE_META.customer_manager.description,
        isPrimary: false,
        grantSource: 'permission',
      });
    }
    if (userProfile?.workerId) {
      spaces.push({
        id: 'worker',
        label: SPACE_META.worker.label,
        description: SPACE_META.worker.description,
        isPrimary: false,
        grantSource: 'permission',
      });
    }
    return {
      canAccessMusala: true,
      defaultSpace: 'admin',
      spaces,
      blockedReason: null,
      blockedMessage: null,
    };
  }

  if (!userProfile || userProfile.status !== 'active') {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'no_musala_role',
      blockedMessage: 'Votre compte ne dispose d’aucun accès interne Musala actif.',
    };
  }

  const permSet = new Set<MusalaPermission>(permissions);
  const spaces: AuthorizedSpaceDescriptor[] = [];
  const added = new Set<MusalaInternalSpace>();

  const pushSpace = (
    id: MusalaInternalSpace,
    isPrimary: boolean,
    grantSource: AuthorizedSpaceDescriptor['grantSource']
  ) => {
    if (added.has(id)) return;
    added.add(id);
    spaces.push({
      id,
      label: SPACE_META[id].label,
      description: SPACE_META[id].description,
      isPrimary,
      grantSource,
    });
  };

  // Primary role mapping (client has NO internal Musala workspace)
  if (userProfile.role === 'dg') {
    pushSpace('project_manager', true, 'role');
    pushSpace('customer_manager', false, 'role');
    pushSpace('admin', false, 'role');
  } else if (
    userProfile.role === 'project_manager' ||
    userProfile.role === 'customer_manager' ||
    userProfile.role === 'team_lead' ||
    userProfile.role === 'worker'
  ) {
    pushSpace(userProfile.role, true, 'role');
  }

  // Additional spaces strictly justified by granted granular server permissions
  if (userProfile.role !== 'client') {
    if (permSet.has('projects.create') || permSet.has('projects.validate')) {
      pushSpace('project_manager', spaces.length === 0, 'permission');
    }
    if (permSet.has('orders.create') || permSet.has('orders.financials')) {
      pushSpace('customer_manager', spaces.length === 0, 'permission');
    }
    if (permSet.has('reports.verify') && userProfile.role !== 'project_manager') {
      pushSpace('team_lead', spaces.length === 0, 'permission');
    }
    // If a staff member (e.g. team_lead) also has a linked worker profile, they can open worker view
    if (userProfile.workerId && userProfile.role === 'team_lead') {
      pushSpace('worker', false, 'permission');
    }
  }

  if (spaces.length === 0) {
    return {
      canAccessMusala: false,
      defaultSpace: null,
      spaces: [],
      blockedReason: 'no_musala_role',
      blockedMessage:
        'Votre compte est actuellement un compte Client. Vous n’avez pas encore de rôle interne Musala attribué. Pour suivre un chantier, utilisez le Portail Client (/musala/client) avec votre code secret ICDD.',
    };
  }

  return {
    canAccessMusala: true,
    defaultSpace: spaces[0].id,
    spaces,
    blockedReason: null,
    blockedMessage: null,
  };
}

// ============================================================================
// AVATAR FILE & PATH VALIDATION
// ============================================================================
export const ALLOWED_AVATAR_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 Mo

export function validateAvatarFile(file: {
  type?: string;
  size: number;
  name?: string;
}): { ok: true; ext: 'jpg' | 'png' | 'webp'; error?: string } | { ok: false; error: string } {
  const mime = (file.type || '').toLowerCase().trim();
  if (!ALLOWED_AVATAR_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      error: 'Format non autorisé. Utilisez une image JPG, PNG ou WEBP.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Le fichier image est vide.' };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      ok: false,
      error: `Image trop volumineuse (${mb} Mo). Taille maximale autorisée : 2 Mo.`,
    };
  }
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { ok: true, ext };
}

/**
 * Verifies that a Supabase Storage object path strictly belongs to `avatars/{uid}/...`
 * with zero path traversal sequences.
 */
export function isOwnAvatarObjectPath(uid: string, objectPath: string): boolean {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return false;
  if (typeof objectPath !== 'string') return false;
  if (
    objectPath.length === 0 ||
    objectPath.length > 512 ||
    objectPath.includes('..') ||
    objectPath.includes('\\') ||
    objectPath.includes('\0') ||
    objectPath.startsWith('/')
  ) {
    return false;
  }
  return objectPath.startsWith(`avatars/${uid}/`) && objectPath.length > `avatars/${uid}/`.length;
}

// ============================================================================
// STRICT SELF-UPDATE ALLOWLIST PAYLOAD BUILDERS
// ============================================================================
export const USER_SELF_EDITABLE_FIELDS = [
  'displayName',
  'firstName',
  'lastName',
  'phone',
  'photoUrl',
  'photoStoragePath',
  'bio',
  'preferredContact',
  'emailNotifications',
] as const;

export type UserSelfEditablePayload = Partial<{
  displayName: string;
  firstName: string;
  lastName: string;
  phone: string;
  photoUrl: string;
  photoStoragePath: string;
  bio: string;
  preferredContact: 'whatsapp' | 'phone' | 'email';
  emailNotifications: boolean;
}>;

const VALID_CONTACT_CHANNELS = new Set(['whatsapp', 'phone', 'email']);

function isSafePhotoUrl(raw: string): boolean {
  if (raw === '') return true;
  if (raw.length > 500000) return false; // guard against huge base64 strings
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw.length <= 1500;
  }
  if (raw.startsWith('data:image/jpeg;base64,') || raw.startsWith('data:image/png;base64,') || raw.startsWith('data:image/webp;base64,')) {
    return raw.length <= 450000;
  }
  return false;
}

/**
 * Builds a strictly allowlisted payload for `users/{uid}` self-update.
 * Any forbidden keys (role, status, workerId, uid, email, createdAt, isAdmin, etc.) are dropped.
 */
export function buildUserSelfUpdatePayload(
  raw: Record<string, unknown>
): { ok: true; payload: UserSelfEditablePayload; error?: string } | { ok: false; error: string; payload?: UserSelfEditablePayload } {
  const payload: UserSelfEditablePayload = {};

  if (typeof raw.displayName === 'string') {
    const v = raw.displayName.trim();
    if (v.length < 2 || v.length > 120) {
      return { ok: false, error: 'Le nom affiché doit contenir entre 2 et 120 caractères.' };
    }
    payload.displayName = v;
  }

  if (typeof raw.firstName === 'string') {
    const v = raw.firstName.trim();
    if (v.length > 80) return { ok: false, error: 'Le prénom ne doit pas dépasser 80 caractères.' };
    payload.firstName = v;
  }

  if (typeof raw.lastName === 'string') {
    const v = raw.lastName.trim();
    if (v.length > 80) return { ok: false, error: 'Le nom ne doit pas dépasser 80 caractères.' };
    payload.lastName = v;
  }

  if (typeof raw.phone === 'string') {
    const v = raw.phone.trim();
    if (v.length > 40) return { ok: false, error: 'Numéro de téléphone trop long (max 40 caractères).' };
    if (v && !/^[+0-9()\s.-]{5,40}$/.test(v)) {
      return { ok: false, error: 'Format de numéro de téléphone invalide.' };
    }
    payload.phone = v;
  }

  if (typeof raw.bio === 'string') {
    const v = raw.bio.trim();
    if (v.length > 1000) return { ok: false, error: 'La présentation ne doit pas dépasser 1000 caractères.' };
    payload.bio = v;
  }

  if (typeof raw.photoUrl === 'string') {
    const v = raw.photoUrl.trim();
    if (!isSafePhotoUrl(v)) {
      return { ok: false, error: 'URL de photo de profil invalide ou trop volumineuse.' };
    }
    payload.photoUrl = v;
  }

  if (typeof raw.photoStoragePath === 'string') {
    const v = raw.photoStoragePath.trim();
    if (v.length > 512 || v.includes('..') || v.includes('\\') || v.includes('\0')) {
      return { ok: false, error: 'Chemin de stockage de photo invalide.' };
    }
    payload.photoStoragePath = v;
  }

  if (typeof raw.preferredContact === 'string') {
    if (!VALID_CONTACT_CHANNELS.has(raw.preferredContact)) {
      return { ok: false, error: 'Canal de contact préféré invalide.' };
    }
    payload.preferredContact = raw.preferredContact as 'whatsapp' | 'phone' | 'email';
  }

  if (typeof raw.emailNotifications === 'boolean') {
    payload.emailNotifications = raw.emailNotifications;
  }

  return { ok: true, payload };
}

export const WORKER_SELF_EDITABLE_FIELDS = [
  'firstName',
  'lastName',
  'fullName',
  'phone',
  'photoUrl',
  'photoStoragePath',
  'skills',
  'declaredSpecialty',
  'bio',
  'address',
] as const;

export type WorkerSelfEditablePayload = Partial<{
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  photoUrl: string;
  photoStoragePath: string;
  skills: string[];
  declaredSpecialty: string;
  bio: string;
  address: string;
}>;

/**
 * Builds a strictly allowlisted payload for `musala_workers/{workerId}` self-update.
 * Strictly strips forbidden fields: userId, professionalId, functionTitle, status, teamId,
 * primaryTeamName, teamHistory, verifiedSkills, salary, hourlyRate, role, permissions, etc.
 */
export function buildWorkerSelfUpdatePayload(
  raw: Record<string, unknown>
): { ok: true; payload: WorkerSelfEditablePayload; error?: string } | { ok: false; error: string; payload?: WorkerSelfEditablePayload } {
  const payload: WorkerSelfEditablePayload = {};

  if (typeof raw.firstName === 'string') {
    const v = raw.firstName.trim();
    if (v.length > 80) return { ok: false, error: 'Le prénom ne doit pas dépasser 80 caractères.' };
    payload.firstName = v;
  }

  if (typeof raw.lastName === 'string') {
    const v = raw.lastName.trim();
    if (v.length > 80) return { ok: false, error: 'Le nom ne doit pas dépasser 80 caractères.' };
    payload.lastName = v;
  }

  if (typeof raw.fullName === 'string') {
    const v = raw.fullName.trim();
    if (v.length < 2 || v.length > 120) {
      return { ok: false, error: 'Le nom complet doit contenir entre 2 et 120 caractères.' };
    }
    payload.fullName = v;
  } else if (payload.firstName !== undefined || payload.lastName !== undefined) {
    const combined = `${payload.firstName || ''} ${payload.lastName || ''}`.trim();
    if (combined.length >= 2 && combined.length <= 120) {
      payload.fullName = combined;
    }
  }

  if (typeof raw.phone === 'string') {
    const v = raw.phone.trim();
    if (v.length > 40) return { ok: false, error: 'Numéro de téléphone trop long.' };
    if (v && !/^[+0-9()\s.-]{5,40}$/.test(v)) {
      return { ok: false, error: 'Format de numéro de téléphone invalide.' };
    }
    payload.phone = v;
  }

  if (typeof raw.address === 'string') {
    const v = raw.address.trim();
    if (v.length > 200) return { ok: false, error: 'Adresse trop longue (max 200 caractères).' };
    payload.address = v;
  }

  if (typeof raw.declaredSpecialty === 'string') {
    const v = raw.declaredSpecialty.trim();
    if (v.length > 120) return { ok: false, error: 'Spécialité déclarée trop longue (max 120 caractères).' };
    payload.declaredSpecialty = v;
  }

  if (typeof raw.bio === 'string') {
    const v = raw.bio.trim();
    if (v.length > 1200) {
      return { ok: false, error: 'La description professionnelle ne doit pas dépasser 1200 caractères.' };
    }
    payload.bio = v;
  }

  if (typeof raw.photoUrl === 'string') {
    const v = raw.photoUrl.trim();
    if (!isSafePhotoUrl(v)) {
      return { ok: false, error: 'URL de photo de profil invalide ou trop volumineuse.' };
    }
    payload.photoUrl = v;
  }

  if (typeof raw.photoStoragePath === 'string') {
    const v = raw.photoStoragePath.trim();
    if (v.length > 512 || v.includes('..') || v.includes('\\') || v.includes('\0')) {
      return { ok: false, error: 'Chemin de stockage de photo invalide.' };
    }
    payload.photoStoragePath = v;
  }

  if (Array.isArray(raw.skills)) {
    const cleaned = Array.from(
      new Set(
        raw.skills
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim())
          .filter((s) => s.length >= 1 && s.length <= 60)
      )
    );
    if (cleaned.length > 30) {
      return { ok: false, error: 'Vous pouvez déclarer au maximum 30 compétences.' };
    }
    payload.skills = cleaned;
  }

  return { ok: true, payload };
}

export function validatePositionRequestInput(input: {
  currentFunctionTitle: string;
  requestedFunctionTitle: string;
  requestedSpecialty?: string;
  reason: string;
}):
  | { ok: true; requestedFunctionTitle: string; requestedSpecialty: string; reason: string; error?: string }
  | { ok: false; error: string; requestedFunctionTitle?: string; requestedSpecialty?: string; reason?: string } {
  const requested = (input.requestedFunctionTitle || '').trim();
  const specialty = (input.requestedSpecialty || '').trim();
  const reason = (input.reason || '').trim();

  if (requested.length < 2 || requested.length > 120) {
    return { ok: false, error: 'Indiquez un poste demandé valide (2 à 120 caractères).' };
  }
  if (specialty.length > 120) {
    return { ok: false, error: 'La spécialité demandée ne doit pas dépasser 120 caractères.' };
  }
  if (reason.length < 10 || reason.length > 1000) {
    return {
      ok: false,
      error: 'Expliquez brièvement votre demande (entre 10 et 1000 caractères).',
    };
  }
  if (requested.toLowerCase() === (input.currentFunctionTitle || '').trim().toLowerCase() && !specialty) {
    return {
      ok: false,
      error: 'Le poste demandé est identique à votre poste officiel actuel.',
    };
  }

  return { ok: true, requestedFunctionTitle: requested, requestedSpecialty: specialty, reason };
}

// ============================================================================
// URL ROUTE PARSING & BUILDING (Direct deep-link support)
// ============================================================================
const VALID_MUSALA_SPACES = new Set<MusalaInternalSpace>([
  'admin',
  'project_manager',
  'customer_manager',
  'team_lead',
  'worker',
]);

export interface ParsedAppRoute {
  tab:
    | 'accueil'
    | 'realisations'
    | 'services'
    | 'shop'
    | 'contact'
    | 'connexion'
    | 'profil'
    | 'admin'
    | 'musala'
    | 'musala_client';
  requestedSpace: MusalaInternalSpace | null;
}

export function parseAppRoute(pathname: string): ParsedAppRoute {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/musala/client') return { tab: 'musala_client', requestedSpace: null };
  if (clean === '/musala') return { tab: 'musala', requestedSpace: null };
  if (clean.startsWith('/musala/')) {
    const sub = clean.slice('/musala/'.length) as MusalaInternalSpace;
    if (VALID_MUSALA_SPACES.has(sub)) {
      return { tab: 'musala', requestedSpace: sub };
    }
    return { tab: 'musala', requestedSpace: null };
  }
  if (clean === '/profil' || clean === '/profile') return { tab: 'profil', requestedSpace: null };
  if (clean === '/admin') return { tab: 'admin', requestedSpace: null };
  if (clean === '/connexion' || clean === '/login') return { tab: 'connexion', requestedSpace: null };
  return { tab: 'accueil', requestedSpace: null };
}

export function buildRoutePath(
  tab: ParsedAppRoute['tab'],
  space?: MusalaInternalSpace | null
): string {
  if (tab === 'musala_client') return '/musala/client';
  if (tab === 'musala') {
    return space && VALID_MUSALA_SPACES.has(space) ? `/musala/${space}` : '/musala';
  }
  if (tab === 'profil') return '/profil';
  if (tab === 'admin') return '/admin';
  if (tab === 'connexion') return '/connexion';
  return '/';
}

// ============================================================================
// POSITION REQUEST REVIEW AUTHORIZATION (1:1 mirror of firestore.rules)
// ============================================================================
export function canReviewPositionRequests(params: {
  sessionStatus: SessionStatus;
  isAdmin: boolean;
  isPrimaryOwner?: boolean;
  isDg?: boolean;
  explicitGrantedPermissions?: MusalaPermission[];
  revokedPermissions?: MusalaPermission[];
}): boolean {
  if (params.isPrimaryOwner) return true;
  if (params.sessionStatus !== 'active') return false;
  // M9-D2: DG (or explicit workers.update grant) may review position requests; technical admin does NOT inherit this automatically.
  if (params.isDg) return true;
  const granted = params.explicitGrantedPermissions || [];
  const revoked = params.revokedPermissions || [];
  return granted.includes('workers.update') && !revoked.includes('workers.update');
}

export function canApproveSpecificPositionRequest(params: {
  callerUid: string;
  sessionStatus: SessionStatus;
  isAdmin: boolean;
  isPrimaryOwner?: boolean;
  isDg?: boolean;
  explicitGrantedPermissions?: MusalaPermission[];
  revokedPermissions?: MusalaPermission[];
  requestWorkerUid: string;
  requestStatus: string;
}): { ok: true } | { ok: false; error: string } {
  if (params.requestStatus !== 'pending') {
    return { ok: false, error: 'Cette demande a déjà été traitée et ne peut plus être modifiée.' };
  }
  const hasReviewerAuthority = canReviewPositionRequests({
    sessionStatus: params.sessionStatus,
    isAdmin: params.isAdmin,
    isPrimaryOwner: params.isPrimaryOwner,
    isDg: params.isDg,
    explicitGrantedPermissions: params.explicitGrantedPermissions,
    revokedPermissions: params.revokedPermissions,
  });
  if (!hasReviewerAuthority) {
    return { ok: false, error: 'Permissions insuffisantes pour traiter une demande de poste.' };
  }
  if (!params.isPrimaryOwner && params.requestWorkerUid === params.callerUid) {
    return { ok: false, error: 'L’auto-approbation de votre propre demande de poste est interdite.' };
  }
  return { ok: true };
}
