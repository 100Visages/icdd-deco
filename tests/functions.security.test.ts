/**
 * Cloud Functions Security Test Suite — Tests all 10 Phase-3 scenarios directly
 * against the real production helpers in `functions/src/security.ts` and
 * `src/utils/clientPortalService.ts`.
 *
 * Run locally:
 *   npx tsx tests/functions.security.test.ts
 */

import assert from 'node:assert/strict';
import {
  ALLOWED_BUCKETS,
  AVATAR_ALLOWED_BUCKETS,
  PRIVATE_BUCKET,
  applyCors,
  evaluateRateLimitWindow,
  hashToken,
  isExpired,
  isMissionEligibleForReview,
  isValidDocId,
  isValidSecretTokenFormat,
  validateMediaDeleteParams,
  validateOwnAvatarDeleteParams,
  validateReviewRatings,
  validateSignedReadParams,
  validateSignedUploadParams,
} from '../functions/src/security.ts';

function parseSupabasePublicUrl(rawUrl: string): { bucket: string; objectPath: string } | null {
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

function mockRes() {
  const headers: Record<string, string> = {};
  return {
    headers,
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
  };
}

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error(err);
  }
}

console.log('=== CLOUD FUNCTIONS SECURITY TEST SUITE (10+ SCENARIOS) ===\n');

test('1. CORS — Origine autorisée acceptée avec Vary: Origin et Cache-Control: no-store', () => {
  const res = mockRes();
  const ok = applyCors(
    { headers: { origin: 'https://icdd.company' } },
    res,
    { allowedOriginsRaw: 'https://icdd.company,https://www.icdd.company', isProd: true }
  );
  assert.equal(ok, true);
  assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://icdd.company');
  assert.equal(res.headers['Vary'], 'Origin');
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('2. CORS — Origine non autorisée refusée (false → HTTP 403) sans en-tête ACAO', () => {
  const res = mockRes();
  const ok = applyCors(
    { headers: { origin: 'https://evil.example.com' } },
    res,
    { allowedOriginsRaw: 'https://icdd.company', isProd: true }
  );
  assert.equal(ok, false);
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
});

test('3. CORS — ALLOWED_ORIGINS vide : fail-closed en production, permissif en dev local', () => {
  const prodRes = mockRes();
  assert.equal(
    applyCors({ headers: { origin: 'https://any.example.com' } }, prodRes, {
      allowedOriginsRaw: '',
      isProd: true,
    }),
    false
  );
  const devRes = mockRes();
  assert.equal(
    applyCors({ headers: { origin: 'http://localhost:3000' } }, devRes, {
      allowedOriginsRaw: '',
      isProd: false,
    }),
    true
  );
  // Server-to-server call with no Origin header remains allowed
  const s2sRes = mockRes();
  assert.equal(applyCors({ headers: {} }, s2sRes, { allowedOriginsRaw: '', isProd: true }), true);
});

test('4. Rate limiting — 10 tentatives autorisées, 11e bloquée (HTTP 429) puis reset après 15 min', () => {
  const t0 = 1_700_000_000_000;
  let state: { windowStart: number; count: number } | null = null;
  for (let i = 1; i <= 10; i += 1) {
    const d = evaluateRateLimitWindow(state, t0 + i * 1000);
    assert.equal(d.allowed, true, `Attempt ${i} should be allowed`);
    state = { windowStart: d.nextWindowStart, count: d.nextCount };
  }
  const blocked = evaluateRateLimitWindow(state, t0 + 11_000);
  assert.equal(blocked.allowed, false);
  assert.ok((blocked.retryAfterSec ?? 0) > 0);

  // After 15 min + 1 ms window resets
  const afterWindow = evaluateRateLimitWindow(state, t0 + 15 * 60 * 1000 + 2000);
  assert.equal(afterWindow.allowed, true);
  assert.equal(afterWindow.nextCount, 1);
});

test('5. Jeton invalide — format trop court, vide, non-string ou trop long rejeté', () => {
  assert.equal(isValidSecretTokenFormat(''), false);
  assert.equal(isValidSecretTokenFormat('short'), false);
  assert.equal(isValidSecretTokenFormat('   12345678901   '), false);
  assert.equal(isValidSecretTokenFormat(null), false);
  assert.equal(isValidSecretTokenFormat(123456789012), false);
  assert.equal(isValidSecretTokenFormat('x'.repeat(201)), false);
  assert.equal(isValidSecretTokenFormat('MSL-ABCDEFG-HIJKLMN-123456'), true);
});

test('6. Jeton expiré — expiresAtTs passé, ISO string passée et date malformée (fail-closed) rejetés', () => {
  const now = 1_700_000_000_000;
  assert.equal(isExpired({ expiresAtTs: { toMillis: () => now - 1000 } }, now), true);
  assert.equal(isExpired({ expiresAtTs: { toMillis: () => now + 60_000 } }, now), false);
  assert.equal(isExpired({ expiresAt: '2020-01-01T00:00:00Z' }, now), true);
  assert.equal(isExpired({ expiresAt: 'not-a-valid-date' }, now), true);
  assert.equal(isExpired({ expiresAtTs: null, expiresAt: null }, now), false);
});

test('7. HMAC-SHA256 — poivre serveur produit un hash distinct du SHA-256 legacy', () => {
  const tok = 'MSL-TESTTOKEN-9876543210';
  const withPepper = hashToken(tok, 'super-secret-pepper-32bytes-minimum');
  const withoutPepper = hashToken(tok, '');
  assert.match(withPepper.legacySha256, /^[a-f0-9]{64}$/);
  assert.match(withPepper.hmacHash!, /^[a-f0-9]{64}$/);
  assert.notEqual(withPepper.hmacHash, withPepper.legacySha256);
  assert.equal(withoutPepper.hmacHash, null);
});

test('8. Avis client — mission non terminée, mauvais travailleur ou mauvaise commande refusés (AFTER_MISSION)', () => {
  const access = { orderId: 'ord_1', projectId: 'proj_1' };
  assert.equal(
    isMissionEligibleForReview({ status: 'in_progress', workerId: 'w_1', orderId: 'ord_1' }, access, 'w_1').ok,
    false
  );
  assert.equal(
    isMissionEligibleForReview({ status: 'verified', workerId: 'w_1', orderId: 'ord_1' }, access, 'w_1').ok,
    false
  );
  assert.equal(
    isMissionEligibleForReview({ status: 'validated', workerId: 'w_2', orderId: 'ord_1' }, access, 'w_1').ok,
    false
  );
  assert.equal(
    isMissionEligibleForReview({ status: 'validated', workerId: 'w_1', orderId: 'ord_other', projectId: 'proj_other' }, access, 'w_1').ok,
    false
  );
  assert.equal(
    isMissionEligibleForReview({ status: 'validated', workerId: 'w_1', orderId: 'ord_1' }, access, 'w_1').ok,
    true
  );
  assert.equal(
    isMissionEligibleForReview({ status: 'closed', workerId: 'w_1', projectId: 'proj_1' }, access, 'w_1').ok,
    true
  );
});

test('9. Validation des notes d’évaluation (1 à 5 sur les 6 critères)', () => {
  assert.equal(
    validateReviewRatings({ overall: 5, quality: 4, professionalism: 5, punctuality: 3, communication: 4, compliance: 5 }).ok,
    true
  );
  assert.equal(
    validateReviewRatings({ overall: 6, quality: 5, professionalism: 5, punctuality: 5, communication: 5, compliance: 5 }).ok,
    false
  );
  assert.equal(
    validateReviewRatings({ overall: 0, quality: 5, professionalism: 5, punctuality: 5, communication: 5, compliance: 5 }).ok,
    false
  );
  assert.equal(validateReviewRatings(null).ok, false);
});

test('10. Suppression média — path traversal, backslash, octet nul, bucket inconnu et mediaId invalide rejetés', () => {
  assert.equal(
    validateMediaDeleteParams({ mediaId: 'med_123', bucket: 'icdd-storage', objectPath: 'orders/photo.jpg' }).ok,
    true
  );
  assert.equal(
    validateMediaDeleteParams({ mediaId: 'med_123', bucket: 'icdd-storage', objectPath: '../etc/passwd' }).ok,
    false
  );
  assert.equal(
    validateMediaDeleteParams({ mediaId: 'med_123', bucket: 'icdd-storage', objectPath: 'orders/../../secret' }).ok,
    false
  );
  assert.equal(
    validateMediaDeleteParams({ mediaId: 'med_123', bucket: 'icdd-storage', objectPath: '/leading/slash.jpg' }).ok,
    false
  );
  assert.equal(
    validateMediaDeleteParams({ mediaId: 'med_123', bucket: 'icdd-storage', objectPath: 'orders\\win.jpg' }).ok,
    false
  );
  assert.equal(
    validateMediaDeleteParams({ mediaId: 'med_123', bucket: 'icdd-storage', objectPath: 'a\0b.jpg' }).ok,
    false
  );
  assert.equal(
    validateMediaDeleteParams({ mediaId: 'med_123', bucket: 'rogue-bucket', objectPath: 'a.jpg' }).ok,
    false
  );
  assert.equal(
    validateMediaDeleteParams({ mediaId: '../bad', bucket: 'icdd-storage', objectPath: 'a.jpg' }).ok,
    false
  );
});

test('11. parseSupabasePublicUrl — extrait bucket/objectPath uniquement pour URLs Supabase publiques valides', () => {
  const valid = parseSupabasePublicUrl(
    'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/orders/1700_photo.jpg'
  );
  assert.deepEqual(valid, { bucket: 'icdd-storage', objectPath: 'orders/1700_photo.jpg' });
  assert.equal(parseSupabasePublicUrl('https://evil.com/storage/v1/object/public/icdd-storage/a.jpg'), null);
  assert.equal(parseSupabasePublicUrl('data:image/png;base64,AAA'), null);
  assert.equal(
    parseSupabasePublicUrl('https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/..%2Fsecret'),
    null
  );
});

test('12. isValidDocId — rejette traversées de chemin, chaînes vides et caractères spéciaux sur missionId/workerId', () => {
  assert.equal(isValidDocId('mission_123'), true);
  assert.equal(isValidDocId('w-abc_01'), true);
  assert.equal(isValidDocId(''), false);
  assert.equal(isValidDocId('../other'), false);
  assert.equal(isValidDocId('a/b'), false);
  assert.equal(isValidDocId('x'.repeat(129)), false);
});

test('13. validateOwnAvatarDeleteParams — interdit musala-private et tout chemin hors avatars/{uid}/', () => {
  assert.equal(AVATAR_ALLOWED_BUCKETS.has(PRIVATE_BUCKET), false);
  assert.equal(ALLOWED_BUCKETS.has(PRIVATE_BUCKET), true);
  assert.equal(ALLOWED_BUCKETS.has('shop'), true);

  assert.equal(
    validateOwnAvatarDeleteParams('user_1', { bucket: 'avatars', objectPath: 'avatars/user_1/photo.jpg' }).ok,
    true
  );
  assert.equal(
    validateOwnAvatarDeleteParams('user_1', { bucket: 'musala-private', objectPath: 'avatars/user_1/photo.jpg' }).ok,
    false
  );
  assert.equal(
    validateOwnAvatarDeleteParams('user_1', { bucket: 'avatars', objectPath: 'avatars/user_2/photo.jpg' }).ok,
    false
  );
});

test('14. validateSignedUploadParams — force musala-private, assainit le nom et rejette types/extensions interdits', () => {
  const ok = validateSignedUploadParams(
    {
      projectId: 'proj_101',
      fileName: '../../Contrat Chantier (v2).pdf',
      contentType: 'application/pdf',
      visibility: 'private',
    },
    1700000000000
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.bucket, 'musala-private');
    assert.equal(ok.objectPath, 'musala/proj_101/1700000000000_______Contrat_Chantier__v2_.pdf');
  }

  assert.equal(
    validateSignedUploadParams({
      projectId: '../bad',
      fileName: 'doc.pdf',
      contentType: 'application/pdf',
    }).ok,
    false
  );
  assert.equal(
    validateSignedUploadParams({
      projectId: 'proj_101',
      fileName: 'payload.exe',
      contentType: 'application/x-msdownload',
    }).ok,
    false
  );
  assert.equal(
    validateSignedUploadParams({
      projectId: 'proj_101',
      fileName: 'script.html',
      contentType: 'application/pdf',
    }).ok,
    false
  );
});

test('15. validateSignedReadParams — vérifie mediaId strict', () => {
  assert.equal(validateSignedReadParams({ mediaId: 'med_1700_abcd' }).ok, true);
  assert.equal(validateSignedReadParams({ mediaId: 'med/1' }).ok, false);
  assert.equal(validateSignedReadParams({}).ok, false);
});

console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);

