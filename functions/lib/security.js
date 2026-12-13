"use strict";
/**
 * Pure security, validation, CORS, HMAC, and projection helpers
 * shared by Firebase Cloud Functions and directly testable offline.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.RATING_KEYS = exports.ALLOWED_PRIVATE_CONTENT_TYPES = exports.PRIVATE_BUCKET = exports.AVATAR_ALLOWED_BUCKETS = exports.ALLOWED_BUCKETS = void 0;
exports.isValidDocId = isValidDocId;
exports.getAllowedOrigins = getAllowedOrigins;
exports.applyCors = applyCors;
exports.hashToken = hashToken;
exports.isValidSecretTokenFormat = isValidSecretTokenFormat;
exports.isExpired = isExpired;
exports.evaluateRateLimitWindow = evaluateRateLimitWindow;
exports.validateReviewRatings = validateReviewRatings;
exports.isMissionEligibleForReview = isMissionEligibleForReview;
exports.isSafeStorageObjectPath = isSafeStorageObjectPath;
exports.validateMediaDeleteParams = validateMediaDeleteParams;
exports.validateOwnAvatarDeleteParams = validateOwnAvatarDeleteParams;
exports.validateSignedUploadParams = validateSignedUploadParams;
exports.validateSignedReadParams = validateSignedReadParams;
const crypto = __importStar(require("node:crypto"));
exports.ALLOWED_BUCKETS = new Set([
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
exports.AVATAR_ALLOWED_BUCKETS = new Set([
    'avatars',
    'icdd-storage',
    'icdd-public',
]);
exports.PRIVATE_BUCKET = 'musala-private';
exports.ALLOWED_PRIVATE_CONTENT_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
function isValidDocId(raw) {
    return typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw);
}
exports.RATING_KEYS = [
    'overall',
    'quality',
    'professionalism',
    'punctuality',
    'communication',
    'compliance',
];
function getAllowedOrigins(envRaw = process.env.ALLOWED_ORIGINS) {
    return (envRaw || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}
function applyCors(req, res, opts) {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const allowlist = getAllowedOrigins(opts?.allowedOriginsRaw ?? process.env.ALLOWED_ORIGINS);
    if (origin && allowlist.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Cache-Control', 'no-store');
    const isProd = opts?.isProd ?? (process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE));
    if (!origin)
        return true;
    if (allowlist.length === 0)
        return !isProd;
    return allowlist.includes(origin);
}
function hashToken(rawToken, pepper = process.env.CLIENT_PORTAL_PEPPER) {
    const clean = rawToken.trim();
    const legacySha256 = crypto.createHash('sha256').update(clean, 'utf8').digest('hex');
    const trimmedPepper = (pepper || '').trim();
    const hmacHash = trimmedPepper
        ? crypto.createHmac('sha256', trimmedPepper).update(clean, 'utf8').digest('hex')
        : null;
    return { hmacHash, legacySha256 };
}
function isValidSecretTokenFormat(raw) {
    if (typeof raw !== 'string')
        return false;
    const clean = raw.trim();
    return clean.length >= 12 && clean.length <= 200;
}
function isExpired(docData, nowMs = Date.now()) {
    if (docData.expiresAtTs && typeof docData.expiresAtTs.toMillis === 'function') {
        return docData.expiresAtTs.toMillis() < nowMs;
    }
    if (typeof docData.expiresAt === 'string' && docData.expiresAt) {
        const parsed = new Date(docData.expiresAt).getTime();
        if (Number.isNaN(parsed))
            return true; // Fail closed on malformed expiration string
        return parsed < nowMs;
    }
    return false;
}
function evaluateRateLimitWindow(current, nowMs, windowMs = 15 * 60 * 1000, maxAttempts = 10) {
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
function validateReviewRatings(ratings) {
    if (!ratings || typeof ratings !== 'object') {
        return { ok: false, error: 'Notes invalides.' };
    }
    const src = ratings;
    const normalized = {};
    for (const k of exports.RATING_KEYS) {
        const v = Number(src[k]);
        if (!Number.isFinite(v) || v < 1 || v > 5) {
            return { ok: false, error: `Note invalide pour ${k} (1 à 5).` };
        }
        normalized[k] = v;
    }
    return { ok: true, normalized };
}
function isMissionEligibleForReview(mission, access, workerId) {
    if (!mission.status || !['validated', 'closed'].includes(mission.status)) {
        return { ok: false, error: 'Cette mission ne peut être évaluée qu’après validation technique.' };
    }
    if (mission.workerId !== workerId) {
        return { ok: false, error: 'Travailleur non rattaché à cette mission.' };
    }
    if (mission.orderId !== access.orderId &&
        (!access.projectId || mission.projectId !== access.projectId)) {
        return { ok: false, error: 'Cette mission ne correspond pas à votre commande.' };
    }
    return { ok: true };
}
function isSafeStorageObjectPath(raw) {
    return (typeof raw === 'string' &&
        raw.length > 0 &&
        raw.length <= 512 &&
        !raw.includes('..') &&
        !raw.includes('\\') &&
        !raw.includes('\0') &&
        !raw.startsWith('/'));
}
function validateMediaDeleteParams(body) {
    const { mediaId, bucket, objectPath } = (body || {});
    if (!isValidDocId(mediaId) ||
        typeof bucket !== 'string' ||
        !exports.ALLOWED_BUCKETS.has(bucket) ||
        !isSafeStorageObjectPath(objectPath)) {
        return { ok: false, error: 'Paramètres de média invalides.' };
    }
    return { ok: true, mediaId, bucket, objectPath };
}
/**
 * Validates that an authenticated user is strictly deleting an avatar object under
 * `avatars/{uid}/...` inside an allowed public/avatar bucket, rejecting path traversal or other users' paths.
 */
function validateOwnAvatarDeleteParams(uid, body) {
    if (!isValidDocId(uid)) {
        return { ok: false, error: 'Identifiant utilisateur invalide.' };
    }
    const { bucket, objectPath } = (body || {});
    if (typeof bucket !== 'string' ||
        !exports.AVATAR_ALLOWED_BUCKETS.has(bucket) ||
        !isSafeStorageObjectPath(objectPath) ||
        !objectPath.startsWith(`avatars/${uid}/`) ||
        objectPath.length <= `avatars/${uid}/`.length) {
        return { ok: false, error: 'Chemin de photo de profil non autorisé.' };
    }
    return { ok: true, bucket, objectPath };
}
/**
 * Validates parameters to issue a short-lived Supabase signed upload URL for private
 * project documents (`musala-private`). Never allows caller-chosen arbitrary paths.
 */
function validateSignedUploadParams(body, nowMs = Date.now()) {
    const { projectId, fileName, contentType, visibility } = (body || {});
    if (!isValidDocId(projectId)) {
        return { ok: false, error: 'Identifiant projet invalide.' };
    }
    if (typeof fileName !== 'string' || fileName.trim().length === 0 || fileName.length > 160) {
        return { ok: false, error: 'Nom de fichier invalide.' };
    }
    if (typeof contentType !== 'string' || !exports.ALLOWED_PRIVATE_CONTENT_TYPES.has(contentType)) {
        return { ok: false, error: 'Type de fichier non autorisé pour le stockage privé.' };
    }
    if (visibility !== undefined &&
        !['private', 'internal', 'worker_authorized', 'client_approved'].includes(String(visibility))) {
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
        bucket: exports.PRIVATE_BUCKET,
        objectPath,
        contentType,
    };
}
function validateSignedReadParams(body) {
    const { mediaId } = (body || {});
    if (!isValidDocId(mediaId)) {
        return { ok: false, error: 'Identifiant média invalide.' };
    }
    return { ok: true, mediaId };
}
//# sourceMappingURL=security.js.map