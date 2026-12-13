/**
 * ICDD.company / Musala — Trusted Backend Cloud Functions
 *
 * STATUS: READY FOR DEPLOYMENT — NOT YET DEPLOYED.
 * Deploy via Firebase CLI (requires Blaze plan & secrets configured — see docs/BACKEND_SETUP.md).
 *
 * Endpoints:
 *  1. POST /clientPortalLookup    — HMAC-SHA256 token verification, Firestore-backed rate limiting,
 *                                   server expiration, strict public-safe projection.
 *  2. POST /submitClientReview    — Server-side AFTER_MISSION verification + atomic duplicate guard.
 *  3. POST /deleteSupabaseMedia   — Admin-only Firebase ID token verification + physical Supabase
 *                                   Storage object removal + Firestore metadata cleanup.
 *  4. POST /deleteOwnAvatar       — Authenticated user physical deletion scoped strictly to avatars/{uid}/.
 *  5. POST /createSignedUploadUrl — Staff (Owner/Admin/DG/PM/CM) signed upload token for musala-private.
 *  6. POST /createSignedReadUrl   — Role & visibility-checked short-lived signed read URL (15 min).
 */

import * as crypto from 'node:crypto';
import { onRequest } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import {
  applyCors,
  evaluateRateLimitWindow,
  hashToken,
  isExpired,
  isMissionEligibleForReview,
  isSafeStorageObjectPath,
  isValidDocId,
  isValidSecretTokenFormat,
  ALLOWED_BUCKETS,
  PRIVATE_BUCKET,
  validateMediaDeleteParams,
  validateOwnAvatarDeleteParams,
  validateReviewRatings,
  validateSignedReadParams,
  validateSignedUploadParams,
} from './security';

if (!admin.apps.length) {
  admin.initializeApp();
}

const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-1c0cc689-9396-4fba-8f1b-137c2ffa04f7';
const PRIMARY_OWNER_UID = 'YBucWrahPPeh39nqcEaBd1ipVic2';

const db = admin.firestore();
db.settings({ databaseId: FIRESTORE_DATABASE_ID });

function getClientIpHash(req: { ip?: string; headers: Record<string, string | string[] | undefined> }): string {
  const fwd = req.headers['x-forwarded-for'];
  const rawIp = typeof fwd === 'string' ? fwd.split(',')[0].trim() : req.ip || 'unknown';
  return crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 24);
}

function encodeStoragePath(objectPath: string): string {
  return objectPath.split('/').map(encodeURIComponent).join('/');
}

function normalizeSupabaseStoragePath(supabaseUrl: string, rawPath: string): string {
  const base = supabaseUrl.replace(/\/$/, '');
  if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    return rawPath;
  }
  if (rawPath.startsWith('/storage/v1')) {
    return `${base}${rawPath}`;
  }
  return `${base}/storage/v1${rawPath.startsWith('/') ? '' : '/'}${rawPath}`;
}

/**
 * Firestore-backed sliding-window rate limiter (default: 10 attempts / 15 min per key).
 */
async function checkRateLimit(
  bucketKey: string,
  maxAttempts: number = 10
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  const ref = db.collection('_server_rate_limits').doc(bucketKey);
  const now = Date.now();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? (snap.data() as { windowStart?: number; count?: number }) : null;
    const decision = evaluateRateLimitWindow(data, now, 15 * 60 * 1000, maxAttempts);

    if (!decision.allowed) {
      return { allowed: false, retryAfterSec: decision.retryAfterSec };
    }
    tx.set(
      ref,
      {
        windowStart: decision.nextWindowStart,
        count: decision.nextCount,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { allowed: true };
  });
}

// ============================================================================
// 1. POST /clientPortalLookup
// ============================================================================
export const clientPortalLookup = onRequest({ region: 'europe-west1' }, async (req, res) => {
  if (!applyCors(req, res)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const secretToken = typeof req.body?.secretToken === 'string' ? req.body.secretToken.trim() : '';
  const expectedOrderCode =
    typeof req.body?.orderCode === 'string' ? req.body.orderCode.trim().toUpperCase() : '';

  if (!isValidSecretTokenFormat(secretToken)) {
    res.status(400).json({ error: "Identifiant d'accès secret invalide." });
    return;
  }

  const rateKey = `portal_${getClientIpHash(req)}_${expectedOrderCode || 'any'}`;
  const rl = await checkRateLimit(rateKey);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Trop de tentatives. Réessayez dans ${rl.retryAfterSec} seconde(s).`,
    });
    return;
  }

  const { hmacHash, legacySha256 } = hashToken(secretToken);
  const candidateId = hmacHash || legacySha256;

  let accessSnap = await db.collection('musala_client_access').doc(candidateId).get();
  let resolvedId = candidateId;
  if (!accessSnap.exists && hmacHash) {
    // Transition fallback for legacy SHA-256 tokens issued before HMAC migration
    accessSnap = await db.collection('musala_client_access').doc(legacySha256).get();
    resolvedId = legacySha256;
  }

  if (!accessSnap.exists) {
    res.status(403).json({ error: 'Accès introuvable ou révoqué.' });
    return;
  }

  const access = accessSnap.data()!;
  if (!access.active) {
    res.status(403).json({ error: 'Cet accès portail client a été révoqué par ICDD.' });
    return;
  }
  if (isExpired(access)) {
    res.status(403).json({ error: "Cet identifiant d'accès a expiré." });
    return;
  }
  if (expectedOrderCode && String(access.orderCode || '').toUpperCase() !== expectedOrderCode) {
    res.status(403).json({ error: 'Le numéro de commande ne correspond pas à ce code secret.' });
    return;
  }

  const viewSnap = await db.collection('musala_client_views').doc(resolvedId).get();
  if (!viewSnap.exists || !viewSnap.data()?.active) {
    res.status(404).json({ error: "La vue client n'est pas encore publiée." });
    return;
  }

  const rawView = viewSnap.data()!;
  // Explicit allowlist projection — never leak internal UIDs, notes, or private contacts
  const sanitizedView = {
    id: resolvedId,
    active: true,
    expiresAt: rawView.expiresAt ?? null,
    orderId: rawView.orderId,
    orderCode: rawView.orderCode,
    projectId: rawView.projectId ?? null,
    projectCode: rawView.projectCode ?? null,
    clientName: rawView.clientName,
    orderStatus: rawView.orderStatus,
    serviceType: rawView.serviceType,
    siteLocation: rawView.siteLocation,
    projectName: rawView.projectName,
    status: rawView.status,
    activeStageName: rawView.activeStageName,
    progressPercentage: Number(rawView.progressPercentage || 0),
    constatSummary: rawView.constatSummary ?? null,
    authorizedFinancials: rawView.authorizedFinancials?.showToClient
      ? rawView.authorizedFinancials
      : { showToClient: false },
    stagesSummary: Array.isArray(rawView.stagesSummary) ? rawView.stagesSummary : [],
    approvedMediaUrls: Array.isArray(rawView.approvedMediaUrls) ? rawView.approvedMediaUrls : [],
    sharedDocuments: Array.isArray(rawView.sharedDocuments) ? rawView.sharedDocuments : [],
    messages: Array.isArray(rawView.messages) ? rawView.messages : [],
    deliveryInfo: rawView.deliveryInfo ?? { location: rawView.siteLocation, targetDate: 'À confirmer' },
    visibleWorkers: Array.isArray(rawView.visibleWorkers) ? rawView.visibleWorkers : [],
    eligibleReviews: Array.isArray(rawView.eligibleReviews) ? rawView.eligibleReviews : [],
    submittedReviewKeys: Array.isArray(rawView.submittedReviewKeys) ? rawView.submittedReviewKeys : [],
  };

  res.status(200).json({ view: sanitizedView, tokenHash: resolvedId });
});

// ============================================================================
// 2. POST /submitClientReview (Strict AFTER_MISSION server verification)
// ============================================================================
export const submitClientReview = onRequest({ region: 'europe-west1' }, async (req, res) => {
  if (!applyCors(req, res)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const rl = await checkRateLimit(`review_${getClientIpHash(req)}`);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Trop de tentatives. Réessayez dans ${rl.retryAfterSec} seconde(s).`,
    });
    return;
  }

  const { secretToken, missionId, workerId, ratings, comment } = req.body || {};
  if (
    !isValidSecretTokenFormat(secretToken) ||
    !isValidDocId(missionId) ||
    !isValidDocId(workerId) ||
    !ratings ||
    typeof ratings !== 'object'
  ) {
    res.status(400).json({ error: 'Paramètres invalides.' });
    return;
  }

  const ratingCheck = validateReviewRatings(ratings);
  if (!ratingCheck.ok) {
    res.status(400).json({ error: ratingCheck.error });
    return;
  }

  const { hmacHash, legacySha256 } = hashToken(secretToken);
  const accessRef = db.collection('musala_client_access').doc(hmacHash || legacySha256);
  let accessSnap = await accessRef.get();
  if (!accessSnap.exists && hmacHash) {
    accessSnap = await db.collection('musala_client_access').doc(legacySha256).get();
  }
  if (!accessSnap.exists || !accessSnap.data()?.active || isExpired(accessSnap.data()!)) {
    res.status(403).json({ error: 'Accès portail invalide, révoqué ou expiré.' });
    return;
  }
  const access = accessSnap.data()!;

  const missionSnap = await db.collection('musala_assignments').doc(missionId).get();
  if (!missionSnap.exists) {
    res.status(404).json({ error: 'Mission introuvable.' });
    return;
  }
  const mission = missionSnap.data()!;
  const eligibility = isMissionEligibleForReview(mission, access, workerId);
  if (!eligibility.ok) {
    res.status(403).json({ error: eligibility.error });
    return;
  }

  const reviewId = `${missionId}_${workerId}`;
  const reviewRef = db.collection('musala_worker_reviews').doc(reviewId);
  const viewRef = db.collection('musala_client_views').doc(accessSnap.id);

  try {
    await db.runTransaction(async (tx) => {
      const [existing, viewSnap] = await Promise.all([tx.get(reviewRef), tx.get(viewRef)]);
      if (existing.exists) {
        throw new Error('ALREADY_EXISTS');
      }
      tx.set(reviewRef, {
        id: reviewId,
        reviewType: 'client',
        orderId: access.orderId,
        orderCode: access.orderCode,
        projectId: mission.projectId,
        missionId,
        missionCode: mission.missionCode || missionId,
        workerId,
        workerProfessionalId: mission.workerProfessionalId || workerId,
        workerName: mission.workerName || '',
        accessTokenHash: accessSnap.id,
        reviewerName: String(access.clientName || 'Client').slice(0, 100),
        ratings: {
          overall: Number(ratings.overall),
          quality: Number(ratings.quality),
          professionalism: Number(ratings.professionalism),
          punctuality: Number(ratings.punctuality),
          communication: Number(ratings.communication),
          compliance: Number(ratings.compliance),
        },
        comment: typeof comment === 'string' ? comment.trim().slice(0, 2000) : '',
        moderated: false,
        moderationStatus: 'visible',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      if (viewSnap.exists) {
        tx.update(viewRef, {
          submittedReviewKeys: admin.firestore.FieldValue.arrayUnion(reviewId),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    });
    res.status(201).json({ ok: true, reviewId });
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_EXISTS') {
      res.status(409).json({ error: 'Cette évaluation a déjà été soumise.' });
      return;
    }
    res.status(500).json({ error: 'Erreur interne lors de l’enregistrement de l’avis.' });
  }
});

// ============================================================================
// 3. POST /deleteSupabaseMedia (Admin-only physical file deletion)
// ============================================================================
export const deleteSupabaseMedia = onRequest({ region: 'europe-west1' }, async (req, res) => {
  if (!applyCors(req, res)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    res.status(401).json({ error: 'Missing Bearer token' });
    return;
  }

  let uid = '';
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    res.status(401).json({ error: 'Invalid Firebase ID token' });
    return;
  }

  // Verify primary owner UID or active /admins/{uid} + active /users/{uid}
  let authorized = uid === PRIMARY_OWNER_UID;
  if (!authorized) {
    const [adminSnap, userSnap] = await Promise.all([
      db.collection('admins').doc(uid).get(),
      db.collection('users').doc(uid).get(),
    ]);
    const isAdminActive = adminSnap.exists && adminSnap.data()?.active === true;
    const isProfileActive = !userSnap.exists || userSnap.data()?.status === 'active';
    authorized = isAdminActive && isProfileActive;
  }
  if (!authorized) {
    res.status(403).json({ error: 'Admin privileges required' });
    return;
  }

  const parsed = validateMediaDeleteParams(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const { mediaId, bucket, objectPath } = parsed;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) {
    res.status(503).json({ error: 'Configuration serveur Supabase manquante.' });
    return;
  }

  const endpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;

  const delResp = await fetch(endpoint, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${supabaseServiceKey}`,
      apikey: supabaseServiceKey,
    },
  });

  if (!delResp.ok && delResp.status !== 404) {
    res.status(502).json({ error: `Suppression Supabase échouée (${delResp.status}).` });
    return;
  }

  await db.collection('musala_project_media').doc(mediaId).delete();
  const logId = `srv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await db.collection('musala_activity_logs').doc(logId).set({
    id: logId,
    actorId: uid,
    actorName: 'Server Admin',
    actorRole: uid === PRIMARY_OWNER_UID ? 'owner' : 'admin',
    action: 'media.delete_physical',
    resourceType: 'musala_project_media',
    resourceId: mediaId,
    details: `Suppression physique Supabase (${bucket}/${objectPath}) + métadonnée Firestore`,
    result: 'success',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  res.status(200).json({ ok: true });
});

// ============================================================================
// 4. POST /deleteOwnAvatar (Authenticated user deletes ONLY avatars/{uid}/...)
// ============================================================================
export const deleteOwnAvatar = onRequest({ region: 'europe-west1' }, async (req, res) => {
  if (!applyCors(req, res)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    res.status(401).json({ error: 'Missing Bearer token' });
    return;
  }

  let uid = '';
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    res.status(401).json({ error: 'Invalid Firebase ID token' });
    return;
  }

  // Block missing, suspended, or inactive accounts from invoking storage deletion
  const userSnap = await db.collection('users').doc(uid).get();
  if (uid !== PRIMARY_OWNER_UID && (!userSnap.exists || userSnap.data()?.status !== 'active')) {
    res.status(403).json({ error: 'Compte inactif ou suspendu.' });
    return;
  }

  const parsed = validateOwnAvatarDeleteParams(uid, req.body);
  if (!parsed.ok) {
    res.status(403).json({ error: parsed.error });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) {
    res.status(503).json({ error: 'Configuration serveur Supabase manquante.' });
    return;
  }

  const endpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(parsed.bucket)}/${parsed.objectPath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;

  const delResp = await fetch(endpoint, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${supabaseServiceKey}`,
      apikey: supabaseServiceKey,
    },
  });

  if (!delResp.ok && delResp.status !== 404) {
    res.status(502).json({ error: `Suppression Supabase échouée (${delResp.status}).` });
    return;
  }

  const logId = `srv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await db.collection('musala_activity_logs').doc(logId).set({
    id: logId,
    actorId: uid,
    actorName: String(userSnap.data()?.displayName || 'Utilisateur').slice(0, 120),
    actorRole: uid === PRIMARY_OWNER_UID ? 'owner' : String(userSnap.data()?.role || 'staff'),
    action: 'profile.avatar_delete_physical',
    resourceType: 'users',
    resourceId: uid,
    details: `Suppression physique de la photo de profil (${parsed.bucket}/${parsed.objectPath})`,
    result: 'success',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  res.status(200).json({ ok: true });
});

// ============================================================================
// 5. POST /createSignedUploadUrl (Owner/Admin/DG/PM/CM upload to musala-private)
// ============================================================================
export const createSignedUploadUrl = onRequest({ region: 'europe-west1' }, async (req, res) => {
  if (!applyCors(req, res)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    res.status(401).json({ error: 'Missing Bearer token' });
    return;
  }

  let uid = '';
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    res.status(401).json({ error: 'Invalid Firebase ID token' });
    return;
  }

  const [adminSnap, userSnap] = await Promise.all([
    db.collection('admins').doc(uid).get(),
    db.collection('users').doc(uid).get(),
  ]);
  const isOwner = uid === PRIMARY_OWNER_UID;
  const userActive = userSnap.exists && userSnap.data()?.status === 'active';
  const adminActive = adminSnap.exists && adminSnap.data()?.active === true;
  const userRole = String(userSnap.data()?.role || '');
  const allowedRole =
    isOwner ||
    (adminActive && (!userSnap.exists || userActive)) ||
    (userActive && ['admin', 'dg', 'project_manager', 'customer_manager'].includes(userRole));

  if (!allowedRole) {
    res.status(403).json({ error: 'Privilèges insuffisants pour l’upload privé.' });
    return;
  }

  const rl = await checkRateLimit(`signed_upload_${uid}`, 40);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Trop de requêtes d’upload. Réessayez dans ${rl.retryAfterSec} seconde(s).`,
    });
    return;
  }

  const parsed = validateSignedUploadParams(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) {
    res.status(503).json({ error: 'Configuration serveur Supabase manquante.' });
    return;
  }

  const signEndpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/upload/sign/${encodeURIComponent(parsed.bucket)}/${encodeStoragePath(parsed.objectPath)}`;
  const resp = await fetch(signEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${supabaseServiceKey}`,
      apikey: supabaseServiceKey,
      'Content-Type': 'application/json',
      'x-upsert': 'false',
    },
    body: JSON.stringify({}),
  });

  const data = (await resp.json().catch(() => ({}))) as { url?: string; token?: string; message?: string };
  if (!resp.ok || !data?.url) {
    res.status(502).json({ error: data?.message || `Création d’URL d’upload signée échouée (${resp.status}).` });
    return;
  }

  const signedUrl = normalizeSupabaseStoragePath(supabaseUrl, data.url);
  const tokenFromUrl = new URL(signedUrl).searchParams.get('token') || data.token || '';
  if (!tokenFromUrl) {
    res.status(502).json({ error: 'Jeton de téléversement signé absent de la réponse Supabase.' });
    return;
  }

  const logId = `srv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await db.collection('musala_activity_logs').doc(logId).set({
    id: logId,
    actorId: uid,
    actorName: String(userSnap.data()?.displayName || 'Staff ICDD').slice(0, 120),
    actorRole: isOwner ? 'owner' : userRole || 'admin',
    action: 'media.signed_upload_issued',
    resourceType: 'musala_project_media',
    resourceId: parsed.projectId,
    details: `URL d’upload signée délivrée (${parsed.bucket}/${parsed.objectPath})`,
    result: 'success',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  res.status(200).json({
    ok: true,
    bucket: parsed.bucket,
    objectPath: parsed.objectPath,
    signedUrl,
    token: tokenFromUrl,
  });
});

// ============================================================================
// 6. POST /createSignedReadUrl (Authorized short-lived 15-min read URL)
// ============================================================================
export const createSignedReadUrl = onRequest({ region: 'europe-west1' }, async (req, res) => {
  if (!applyCors(req, res)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    res.status(401).json({ error: 'Missing Bearer token' });
    return;
  }

  let uid = '';
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    res.status(401).json({ error: 'Invalid Firebase ID token' });
    return;
  }

  const [adminSnap, userSnap] = await Promise.all([
    db.collection('admins').doc(uid).get(),
    db.collection('users').doc(uid).get(),
  ]);
  const isOwner = uid === PRIMARY_OWNER_UID;
  const userActive = userSnap.exists && userSnap.data()?.status === 'active';
  const adminActive = adminSnap.exists && adminSnap.data()?.active === true;
  const userRole = String(userSnap.data()?.role || '');

  const isPrivileged =
    isOwner ||
    (adminActive && (!userSnap.exists || userActive)) ||
    (userActive && ['admin', 'dg', 'project_manager', 'customer_manager'].includes(userRole));
  const isActiveStaff =
    isPrivileged || (userActive && ['worker', 'team_lead'].includes(userRole));

  if (!isActiveStaff) {
    res.status(403).json({ error: 'Accès réservé au personnel actif ICDD.' });
    return;
  }

  const parsed = validateSignedReadParams(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const mediaSnap = await db.collection('musala_project_media').doc(parsed.mediaId).get();
  if (!mediaSnap.exists) {
    res.status(404).json({ error: 'Document média introuvable.' });
    return;
  }
  const media = mediaSnap.data()!;
  const visibility = String(media.visibility || 'internal');
  if ((visibility === 'private' || visibility === 'internal') && !isPrivileged) {
    res.status(403).json({ error: 'Document confidentiel : accès refusé pour votre rôle.' });
    return;
  }

  const bucket = typeof media.storageBucket === 'string' && ALLOWED_BUCKETS.has(media.storageBucket)
    ? media.storageBucket
    : PRIVATE_BUCKET;
  const objectPath = typeof media.storagePath === 'string' ? media.storagePath : '';
  if (!isSafeStorageObjectPath(objectPath)) {
    res.status(400).json({ error: 'Référence de fichier privé invalide ou manquante.' });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) {
    res.status(503).json({ error: 'Configuration serveur Supabase manquante.' });
    return;
  }

  const expiresIn = 900;
  const signEndpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${encodeStoragePath(objectPath)}`;
  const resp = await fetch(signEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${supabaseServiceKey}`,
      apikey: supabaseServiceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ expiresIn }),
  });

  const data = (await resp.json().catch(() => ({}))) as { signedURL?: string; signedUrl?: string; message?: string };
  const rawSigned = data?.signedURL || data?.signedUrl;
  if (!resp.ok || !rawSigned) {
    res.status(502).json({ error: data?.message || `Génération d’URL signée échouée (${resp.status}).` });
    return;
  }

  res.status(200).json({
    ok: true,
    signedUrl: normalizeSupabaseStoragePath(supabaseUrl, rawSigned),
    expiresIn,
  });
});
