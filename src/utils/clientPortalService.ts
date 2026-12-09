import { MusalaClientView, MusalaWorkerReview } from '../types/musala';
import { fetchClientPortalBySecretToken, submitClientMissionReview } from './useMusala';

const rawPortalApiBase =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_CLIENT_PORTAL_API_URL || ''
    : '';
const PORTAL_API_BASE = rawPortalApiBase.trim().replace(/\/$/, '');

export const isTrustedPortalBackendConfigured = Boolean(PORTAL_API_BASE);

/**
 * Resolves a client portal session either via the deployed Cloud Function
 * (`VITE_CLIENT_PORTAL_API_URL/clientPortalLookup` with HMAC+pepper & server rate limiting)
 * or falls back transparently to interim direct Firestore lookup when no backend URL is set.
 */
export async function lookupClientPortal(
  secretToken: string,
  expectedOrderCode?: string
): Promise<{ view: MusalaClientView; tokenHash: string; mode: 'backend' | 'interim_firestore' }> {
  if (PORTAL_API_BASE) {
    const resp = await fetch(`${PORTAL_API_BASE}/clientPortalLookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secretToken: secretToken.trim(),
        orderCode: expectedOrderCode?.trim() || '',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || `Erreur serveur (${resp.status}).`);
    }
    return { view: data.view as MusalaClientView, tokenHash: String(data.tokenHash), mode: 'backend' };
  }

  const res = await fetchClientPortalBySecretToken(secretToken, expectedOrderCode);
  return { ...res, mode: 'interim_firestore' };
}

/**
 * Submits an AFTER_MISSION client review through the trusted Cloud Function when
 * configured, or through the hardened Firestore rule (`isValidClientReviewCreate`) otherwise.
 */
export async function submitPortalReview(params: {
  secretToken: string;
  tokenHash: string;
  orderId: string;
  orderCode: string;
  projectId: string;
  missionId: string;
  missionCode: string;
  workerId: string;
  workerProfessionalId: string;
  workerName: string;
  reviewerName: string;
  ratings: MusalaWorkerReview['ratings'];
  comment: string;
}): Promise<void> {
  if (PORTAL_API_BASE) {
    const resp = await fetch(`${PORTAL_API_BASE}/submitClientReview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secretToken: params.secretToken.trim(),
        missionId: params.missionId,
        workerId: params.workerId,
        ratings: params.ratings,
        comment: params.comment,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || `Erreur lors de l'envoi de l'avis (${resp.status}).`);
    }
    return;
  }

  await submitClientMissionReview({
    tokenHash: params.tokenHash,
    orderId: params.orderId,
    orderCode: params.orderCode,
    projectId: params.projectId,
    missionId: params.missionId,
    missionCode: params.missionCode,
    workerId: params.workerId,
    workerProfessionalId: params.workerProfessionalId,
    workerName: params.workerName,
    reviewerName: params.reviewerName,
    ratings: params.ratings,
    comment: params.comment,
  });
}

/**
 * Extracts `{ bucket, objectPath }` from a Supabase Storage public URL.
 * Returns null for non-Supabase URLs, external links, or base64 data URLs.
 */
export function parseSupabasePublicUrl(
  rawUrl: string
): { bucket: string; objectPath: string } | null {
  try {
    const u = new URL(rawUrl);
    if (!u.hostname.endsWith('.supabase.co')) return null;
    const match = u.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    if (!match) return null;
    const bucket = decodeURIComponent(match[1]);
    const objectPath = decodeURIComponent(match[2]);
    if (!bucket || !objectPath || objectPath.includes('..') || objectPath.startsWith('/')) {
      return null;
    }
    return { bucket, objectPath };
  } catch {
    return null;
  }
}

/**
 * Invokes the trusted `deleteSupabaseMedia` Cloud Function when `VITE_CLIENT_PORTAL_API_URL`
 * is configured, deleting both the physical Supabase object and the Firestore metadata record.
 * Returns `{ deletedPhysically: false }` when running in interim mode without backend.
 */
export async function requestPhysicalMediaDeletion(params: {
  mediaId: string;
  url?: string;
  idToken: string;
}): Promise<{ deletedPhysically: boolean }> {
  if (!PORTAL_API_BASE || !params.url) {
    return { deletedPhysically: false };
  }
  const parsed = parseSupabasePublicUrl(params.url);
  if (!parsed) {
    return { deletedPhysically: false };
  }
  const resp = await fetch(`${PORTAL_API_BASE}/deleteSupabaseMedia`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      mediaId: params.mediaId,
      bucket: parsed.bucket,
      objectPath: parsed.objectPath,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Suppression physique Supabase échouée (${resp.status}).`);
  }
  return { deletedPhysically: true };
}

/**
 * Invokes the scoped `deleteOwnAvatar` Cloud Function when `VITE_CLIENT_PORTAL_API_URL`
 * is configured so an authenticated user can physically delete their own `avatars/{uid}/...`
 * file from Supabase Storage without exposing any privileged key in the browser.
 * In interim mode (no backend URL configured), returns `{ deletedPhysically: false }`.
 */
export async function requestOwnAvatarDeletion(params: {
  url?: string;
  objectPath?: string;
  bucket?: string;
  idToken: string;
}): Promise<{ deletedPhysically: boolean }> {
  if (!PORTAL_API_BASE) {
    return { deletedPhysically: false };
  }
  const parsedFromUrl = params.url ? parseSupabasePublicUrl(params.url) : null;
  const bucket = params.bucket || parsedFromUrl?.bucket;
  const objectPath = params.objectPath || parsedFromUrl?.objectPath;
  if (!bucket || !objectPath) {
    return { deletedPhysically: false };
  }
  const resp = await fetch(`${PORTAL_API_BASE}/deleteOwnAvatar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({ bucket, objectPath }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `Suppression physique de la photo échouée (${resp.status}).`);
  }
  return { deletedPhysically: true };
}

