/**
 * Pure security, validation, CORS, HMAC, and projection helpers
 * shared by Firebase Cloud Functions and directly testable offline.
 */

import * as crypto from 'node:crypto';

export const ALLOWED_BUCKETS = new Set([
  'icdd-storage',
  'avatars',
  'products',
  'realisations',
  'shop',
  'images',
  'public',
  'media',
  'icdd-public',
  'musala-private',
]);

export const AVATAR_ALLOWED_BUCKETS = new Set([
  'avatars',
  'icdd-storage',
  'icdd-public',
]);

export const PRIVATE_BUCKET = 'musala-private';

export const ALLOWED_PRIVATE_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function isValidDocId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw);
}

export const RATING_KEYS = [
  'overall',
  'quality',
  'professionalism',
  'punctuality',
  'communication',
  'compliance',
] as const;

export function getAllowedOrigins(envRaw: string | undefined = process.env.ALLOWED_ORIGINS): string[] {
  return (envRaw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function applyCors(
  req: { headers: Record<string, string | string[] | undefined> },
  res: { setHeader: (k: string, v: string) => void },
  opts?: { allowedOriginsRaw?: string; isProd?: boolean }
): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const allowlist = getAllowedOrigins(opts?.allowedOriginsRaw ?? process.env.ALLOWED_ORIGINS);
  if (origin && allowlist.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  const isProd =
    opts?.isProd ?? (process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE));
  if (!origin) return true;
  if (allowlist.length === 0) return !isProd;
  return allowlist.includes(origin);
}

export function hashToken(
  rawToken: string,
  pepper: string | undefined = process.env.CLIENT_PORTAL_PEPPER
): { hmacHash: string | null; legacySha256: string } {
  const clean = rawToken.trim();
  const legacySha256 = crypto.createHash('sha256').update(clean, 'utf8').digest('hex');
  const trimmedPepper = (pepper || '').trim();
  const hmacHash = trimmedPepper
    ? crypto.createHmac('sha256', trimmedPepper).update(clean, 'utf8').digest('hex')
    : null;
  return { hmacHash, legacySha256 };
}

export function isValidSecretTokenFormat(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const clean = raw.trim();
  return clean.length >= 12 && clean.length <= 200;
}

export function isExpired(
  docData: { expiresAtTs?: { toMillis?: () => number } | null; expiresAt?: string | null },
  nowMs: number = Date.now()
): boolean {
  if (docData.expiresAtTs && typeof docData.expiresAtTs.toMillis === 'function') {
    return docData.expiresAtTs.toMillis() < nowMs;
  }
  if (typeof docData.expiresAt === 'string' && docData.expiresAt) {
    const parsed = new Date(docData.expiresAt).getTime();
    if (Number.isNaN(parsed)) return true; // Fail closed on malformed expiration string
    return parsed < nowMs;
  }
  return false;
}

export function evaluateRateLimitWindow(
  current: { windowStart?: number; count?: number } | null,
  nowMs: number,
  windowMs: number = 15 * 60 * 1000,
  maxAttempts: number = 10
): { allowed: boolean; nextCount: number; nextWindowStart: number; retryAfterSec?: number } {
  const windowStart = Number(current?.windowStart || 0);
  const count = Number(current?.count || 0);

  if (!current || nowMs - windowStart > windowMs) {
    return { allowed: true, nextCount: 1, nextWindowStart: nowMs };
  }
  if (count >= maxAttempts) {
    const retryAfterSec = Math.max(1, Math.ceil((windowStart + windowMs - nowMs) / 1000));
    return { allowed: false, nextCount: count, nextWindowStart: windowStart, retryAfterSec };
  }
  return { allowed: true, nextCount: count + 1, nextWindowStart: windowStart };
}

export function validateReviewRatings(
  ratings: unknown
): { ok: true; normalized: Record<(typeof RATING_KEYS)[number], number> } | { ok: false; error: string } {
  if (!ratings || typeof ratings !== 'object') {
    return { ok: false, error: 'Notes invalides.' };
  }
  const src = ratings as Record<string, unknown>;
  const normalized = {} as Record<(typeof RATING_KEYS)[number], number>;
  for (const k of RATING_KEYS) {
    const v = Number(src[k]);
    if (!Number.isFinite(v) || v < 1 || v > 5) {
      return { ok: false, error: `Note invalide pour ${k} (1 à 5).` };
    }
    normalized[k] = v;
  }
  return { ok: true, normalized };
}

export function isMissionEligibleForReview(
  mission: { status?: string; workerId?: string; orderId?: string; projectId?: string },
  access: { orderId?: string; projectId?: string | null },
  workerId: string
): { ok: true } | { ok: false; error: string } {
  if (!mission.status || !['validated', 'closed'].includes(mission.status)) {
    return { ok: false, error: 'Cette mission ne peut être évaluée qu’après validation technique.' };
  }
  if (mission.workerId !== workerId) {
    return { ok: false, error: 'Travailleur non rattaché à cette mission.' };
  }
  if (
    mission.orderId !== access.orderId &&
    (!access.projectId || mission.projectId !== access.projectId)
  ) {
    return { ok: false, error: 'Cette mission ne correspond pas à votre commande.' };
  }
  return { ok: true };
}

export function isSafeStorageObjectPath(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    raw.length > 0 &&
    raw.length <= 512 &&
    !raw.includes('..') &&
    !raw.includes('\\') &&
    !raw.includes('\0') &&
    !raw.startsWith('/')
  );
}

export function validateMediaDeleteParams(body: unknown): {
  ok: true;
  mediaId: string;
  bucket: string;
  objectPath: string;
} | { ok: false; error: string } {
  const { mediaId, bucket, objectPath } = (body || {}) as Record<string, unknown>;
  if (
    !isValidDocId(mediaId) ||
    typeof bucket !== 'string' ||
    !ALLOWED_BUCKETS.has(bucket) ||
    !isSafeStorageObjectPath(objectPath)
  ) {
    return { ok: false, error: 'Paramètres de média invalides.' };
  }
  return { ok: true, mediaId, bucket, objectPath };
}

/**
 * Validates that an authenticated user is strictly deleting an avatar object under
 * `avatars/{uid}/...` inside an allowed public/avatar bucket, rejecting path traversal or other users' paths.
 */
export function validateOwnAvatarDeleteParams(
  uid: string,
  body: unknown
): { ok: true; bucket: string; objectPath: string } | { ok: false; error: string } {
  if (!isValidDocId(uid)) {
    return { ok: false, error: 'Identifiant utilisateur invalide.' };
  }
  const { bucket, objectPath } = (body || {}) as Record<string, unknown>;
  if (
    typeof bucket !== 'string' ||
    !AVATAR_ALLOWED_BUCKETS.has(bucket) ||
    !isSafeStorageObjectPath(objectPath) ||
    !objectPath.startsWith(`avatars/${uid}/`) ||
    objectPath.length <= `avatars/${uid}/`.length
  ) {
    return { ok: false, error: 'Chemin de photo de profil non autorisé.' };
  }
  return { ok: true, bucket, objectPath };
}

/**
 * Validates parameters to issue a short-lived Supabase signed upload URL for private
 * project documents (`musala-private`). Never allows caller-chosen arbitrary paths.
 */
export function validateSignedUploadParams(
  body: unknown,
  nowMs: number = Date.now()
): {
  ok: true;
  projectId: string;
  bucket: string;
  objectPath: string;
  contentType: string;
} | { ok: false; error: string } {
  const { projectId, fileName, contentType, visibility } = (body || {}) as Record<string, unknown>;
  if (!isValidDocId(projectId)) {
    return { ok: false, error: 'Identifiant projet invalide.' };
  }
  if (typeof fileName !== 'string' || fileName.trim().length === 0 || fileName.length > 160) {
    return { ok: false, error: 'Nom de fichier invalide.' };
  }
  if (typeof contentType !== 'string' || !ALLOWED_PRIVATE_CONTENT_TYPES.has(contentType)) {
    return { ok: false, error: 'Type de fichier non autorisé pour le stockage privé.' };
  }
  if (
    visibility !== undefined &&
    !['private', 'internal', 'worker_authorized', 'client_approved'].includes(String(visibility))
  ) {
    return { ok: false, error: 'Classification de visibilité invalide.' };
  }

  const extMatch = fileName.trim().toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const ext = extMatch ? extMatch[1] : 'bin';
  if (!['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf', 'doc', 'docx'].includes(ext)) {
    return { ok: false, error: 'Extension de fichier non autorisée.' };
  }
  const baseName = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || 'document';

  const objectPath = `musala/${projectId}/${nowMs}_${baseName}.${ext}`;
  return {
    ok: true,
    projectId,
    bucket: PRIVATE_BUCKET,
    objectPath,
    contentType,
  };
}

export function validateSignedReadParams(body: unknown): {
  ok: true;
  mediaId: string;
} | { ok: false; error: string } {
  const { mediaId } = (body || {}) as Record<string, unknown>;
  if (!isValidDocId(mediaId)) {
    return { ok: false, error: 'Identifiant média invalide.' };
  }
  return { ok: true, mediaId };
}
