import { MusalaClientView, MusalaWorkerReview } from '../types/musala';
import { fetchClientPortalBySecretToken, submitClientMissionReview } from './useMusala';

const PORTAL_API_BASE = (import.meta.env.VITE_CLIENT_PORTAL_API_URL || '').trim().replace(/\/$/, '');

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
