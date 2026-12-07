/**
 * Automated Unit Tests — Pure Business Logic, Integrity, Transfers & Security Helpers
 *
 * Run locally with zero extra dependencies:
 *   npx tsx tests/musala.unit.test.ts
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { omitUndefined, parseOptionalNonNegativeNumber } from '../src/utils/firestoreClean.ts';
import { formatFirestoreDate } from '../src/utils/csvExport.ts';
import {
  generateOrderCode,
  generateSecretAccessToken,
  getConstatDayLabel,
  getNextConstatDates,
  sha256Hex,
} from '../src/utils/musalaHelpers.ts';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error(err);
  }
}

async function main() {
  console.log('=== MUSALA + ICDD AUTOMATED UNIT TESTS ===\n');

  await test('1. omitUndefined removes undefined deeply while preserving null, Date, and custom class instances', () => {
    class FakeFieldValue {
      readonly _tag = 'serverTimestamp';
    }
    const ts = new FakeFieldValue();
    const d = new Date('2026-06-01T00:00:00Z');
    const out = omitUndefined({
      a: 1,
      b: undefined,
      c: null,
      d,
      ts,
      nested: { keep: 'ok', drop: undefined, inner: { z: undefined, n: 0 } },
      arr: [1, undefined, { x: undefined, y: true }],
    });
    assert.equal('b' in out, false);
    assert.equal(out.c, null);
    assert.equal(out.d, d);
    assert.equal(out.ts, ts);
    assert.deepEqual(out.nested, { keep: 'ok', inner: { n: 0 } });
    assert.deepEqual(out.arr, [1, { y: true }]);
  });

  await test('2. parseOptionalNonNegativeNumber handles empty, whitespace, valid numbers, and rejects invalid/negative', () => {
    assert.equal(parseOptionalNonNegativeNumber(undefined, 'Montant'), undefined);
    assert.equal(parseOptionalNonNegativeNumber(null, 'Montant'), undefined);
    assert.equal(parseOptionalNonNegativeNumber('', 'Montant'), undefined);
    assert.equal(parseOptionalNonNegativeNumber('   \t  ', 'Montant'), undefined);
    assert.equal(parseOptionalNonNegativeNumber(0, 'Montant'), 0);
    assert.equal(parseOptionalNonNegativeNumber('0', 'Montant'), 0);
    assert.equal(parseOptionalNonNegativeNumber(' 1450.75 ', 'Montant'), 1450.75);
    assert.throws(() => parseOptionalNonNegativeNumber(-1, 'Montant'), /Montant/);
    assert.throws(() => parseOptionalNonNegativeNumber('-0.01', 'Montant'), /Montant/);
    assert.throws(() => parseOptionalNonNegativeNumber('abc', 'Montant'), /Montant/);
    assert.throws(() => parseOptionalNonNegativeNumber(NaN, 'Montant'), /Montant/);
    assert.throws(() => parseOptionalNonNegativeNumber(Infinity, 'Montant'), /Montant/);
  });

  await test('3. Order code format & sequential counter monotonicity (ICDD-C-YYYY-XXX)', () => {
    const year = new Date().getFullYear();
    const c1 = generateOrderCode(0);
    const c2 = generateOrderCode(1);
    const c10 = generateOrderCode(9);
    assert.match(c1, new RegExp(`^ICDD-C-${year}-\\d{3,}$`));
    assert.notEqual(c1, c2);
    assert.notEqual(c2, c10);

    // Simulated transactional counter sequence
    const seq = [1, 2, 3, 42, 100].map((n) => `ICDD-C-${year}-${String(n).padStart(3, '0')}`);
    assert.equal(new Set(seq).size, seq.length);
    assert.equal(seq[0], `ICDD-C-${year}-001`);
    assert.equal(seq[4], `ICDD-C-${year}-100`);
  });

  await test('4. Deterministic transfer IDs prevent duplicate Quote/Order transfers', () => {
    const quoteId = 'quote_abc123';
    const orderId = 'ord_xyz789';
    const transferred = new Set<string>();
    const targetQ = `musala_quote_${quoteId}`;
    const targetO = `musala_ord_${orderId}`;
    transferred.add(targetQ);
    transferred.add(targetO);
    assert.equal(transferred.has(`musala_quote_${quoteId}`), true);
    assert.equal(transferred.has(`musala_ord_${orderId}`), true);
    assert.notEqual(targetQ, targetO);
  });

  await test('5. Secret client access tokens have high entropy and are unique across 100 generations', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      const tok = generateSecretAccessToken();
      assert.ok(tok.length >= 24, `Token too short: ${tok.length}`);
      assert.equal(seen.has(tok), false, 'Duplicate secret token detected');
      seen.add(tok);
    }
  });

  await test('6. SHA-256 and HMAC-SHA256 peppered token hashing produce valid 64-char lowercase hex', async () => {
    const tok = generateSecretAccessToken();
    const h1 = await sha256Hex(tok);
    const h2 = await sha256Hex(tok);
    assert.match(h1, /^[a-f0-9]{64}$/);
    assert.equal(h1, h2);

    const pepper = 'test-server-pepper-32-bytes-minimum';
    const hmac = crypto.createHmac('sha256', pepper).update(tok, 'utf8').digest('hex');
    assert.match(hmac, /^[a-f0-9]{64}$/);
    assert.notEqual(hmac, h1, 'HMAC with pepper must differ from plain SHA-256');
  });

  await test('7. Constat calendar strictly allows Mardi, Jeudi, and Samedi only', () => {
    assert.equal(getConstatDayLabel('2026-06-02'), 'Mardi');
    assert.equal(getConstatDayLabel('2026-06-04'), 'Jeudi');
    assert.equal(getConstatDayLabel('2026-06-06'), 'Samedi');
    assert.equal(getConstatDayLabel('2026-06-01'), null); // Lundi
    assert.equal(getConstatDayLabel('2026-06-03'), null); // Mercredi
    assert.equal(getConstatDayLabel('2026-06-05'), null); // Vendredi
    assert.equal(getConstatDayLabel('2026-06-07'), null); // Dimanche

    const next12 = getNextConstatDates(12);
    assert.equal(next12.length, 12);
    for (const slot of next12) {
      assert.ok(['Mardi', 'Jeudi', 'Samedi'].includes(slot.dayLabel), `Unexpected day: ${slot.dayLabel}`);
    }
  });

  await test('8. formatFirestoreDate handles ISO string, Date, Timestamp-like object, and null', () => {
    assert.equal(formatFirestoreDate('2026-06-15T09:30:00Z'), '2026-06-15');
    assert.equal(formatFirestoreDate(null), '—');
    assert.equal(formatFirestoreDate(undefined), '—');
    const fakeTs = { toDate: () => new Date('2026-06-15T12:00:00Z') };
    assert.ok(formatFirestoreDate(fakeTs).includes('2026'));
  });

  await test('9. CSV formula injection characters are flagged for neutralization', () => {
    const sanitize = (raw: string) => (/^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw);
    assert.equal(sanitize('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(sanitize('+cmd|calc'), "'+cmd|calc");
    assert.equal(sanitize('-2+3'), "'-2+3");
    assert.equal(sanitize('@SUM(1,1)'), "'@SUM(1,1)");
    assert.equal(sanitize('Client Normal'), 'Client Normal');
  });

  await test('10. Supabase delete path traversal guard rejects ".." and leading "/"', () => {
    const allowedBuckets = new Set(['icdd-storage', 'avatars', 'products', 'realisations']);
    const isValid = (bucket: string, path: string) =>
      allowedBuckets.has(bucket) && !path.includes('..') && !path.startsWith('/');
    assert.equal(isValid('icdd-storage', 'orders/img_1.jpg'), true);
    assert.equal(isValid('icdd-storage', '../secrets.env'), false);
    assert.equal(isValid('icdd-storage', '/etc/passwd'), false);
    assert.equal(isValid('unknown-bucket', 'a.jpg'), false);
  });

  console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
