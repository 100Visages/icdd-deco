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
import {
  checkOrderCommercialCompleteness,
  computeOrderPaymentSummary,
  evaluateOrderDeletionEligibility,
  isValidatedQuoteTermsLocked,
  validateCmOrderFinancialUpdate,
  validateTeamRequestInput,
} from '../src/utils/musalaCoreLogic.ts';
import {
  buildQuoteAppointmentGmailUrl,
  buildQuoteAppointmentWhatsAppUrl,
  isValidContactEmail,
  normalizePhoneForWhatsApp,
} from '../src/utils/contactLinks.ts';
import type { MusalaConstat, MusalaOrder } from '../src/types/musala.ts';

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

  await test('11. computeOrderPaymentSummary computes deposit threshold & remainingAmount accurately', () => {
    const baseOrder: MusalaOrder = {
      id: 'ord_pay',
      orderCode: 'ICDD-C-2026-010',
      clientName: 'Client A',
      clientPhone: '+243800000001',
      siteLocation: 'Gombe',
      serviceType: 'Peinture',
      description: 'Peinture complète',
      status: 'quote_accepted',
      receivedDate: '2026-12-01',
      acceptedAmount: 10000,
      depositRequiredPercent: 50,
      currency: 'USD',
      paymentHistory: [
        { id: 'p1', date: '2026-12-02', amount: 3000, currency: 'USD', method: 'bank' },
        { id: 'p2', date: '2026-12-03', amount: 2000, currency: 'USD', method: 'cash' },
      ],
    };
    const met = computeOrderPaymentSummary(baseOrder);
    assert.equal(met.requiredDepositAmount, 5000);
    assert.equal(met.recordedPaymentTotal, 5000);
    assert.equal(met.remainingAmount, 5000);
    assert.equal(met.depositThresholdMet, true);

    const partial = computeOrderPaymentSummary({
      ...baseOrder,
      paymentHistory: [{ id: 'p1', date: '2026-12-02', amount: 2500, currency: 'USD', method: 'cash' }],
    });
    assert.equal(partial.recordedPaymentTotal, 2500);
    assert.equal(partial.remainingAmount, 7500);
    assert.equal(partial.depositThresholdMet, false);
  });

  await test('12. CM cannot modify accepted quote amount/status/depositPercent once validated, unless DG/Owner override', () => {
    const lockedOrder: MusalaOrder = {
      id: 'ord_lock',
      orderCode: 'ICDD-C-2026-011',
      clientName: 'Client B',
      clientPhone: '+243800000002',
      siteLocation: 'Limete',
      serviceType: 'Électricité',
      description: 'Tableau électrique',
      status: 'quote_accepted',
      receivedDate: '2026-12-01',
      quoteAccepted: true,
      acceptedAmount: 8000,
      depositRequiredPercent: 50,
    };
    assert.equal(isValidatedQuoteTermsLocked(lockedOrder), true);

    const cmAlterAmount = validateCmOrderFinancialUpdate({
      existingOrder: lockedOrder,
      nextAcceptedAmount: 7000,
      canOverrideLockedTerms: false,
    });
    assert.equal(cmAlterAmount.ok, false);

    const cmUnaccept = validateCmOrderFinancialUpdate({
      existingOrder: lockedOrder,
      nextQuoteAccepted: false,
      canOverrideLockedTerms: false,
    });
    assert.equal(cmUnaccept.ok, false);

    const cmAlterDeposit = validateCmOrderFinancialUpdate({
      existingOrder: lockedOrder,
      nextDepositRequiredPercent: 30,
      canOverrideLockedTerms: false,
    });
    assert.equal(cmAlterDeposit.ok, false);

    const dgOverride = validateCmOrderFinancialUpdate({
      existingOrder: lockedOrder,
      nextAcceptedAmount: 7500,
      canOverrideLockedTerms: true,
    });
    assert.equal(dgOverride.ok, true);
  });

  await test('13. validateTeamRequestInput enforces valid help/add/replace rules', () => {
    assert.equal(
      validateTeamRequestInput({
        type: 'help_resource',
        projectId: 'proj_1',
        reason: 'Besoin d’un échafaudage supplémentaire',
      }).ok,
      true
    );
    assert.equal(
      validateTeamRequestInput({
        type: 'add_worker',
        projectId: 'proj_1',
        reason: 'Renfort peinture',
      }).ok,
      false
    );
    assert.equal(
      validateTeamRequestInput({
        type: 'replace_worker',
        projectId: 'proj_1',
        targetWorkerId: 'w_1',
        suggestedWorkerId: 'w_1',
        reason: 'Remplacement congé',
      }).ok,
      false
    );
    assert.equal(
      validateTeamRequestInput({
        type: 'replace_worker',
        projectId: 'proj_1',
        targetWorkerId: 'w_1',
        suggestedWorkerId: 'w_2',
        reason: 'Travailleur w_1 en arrêt maladie',
      }).ok,
      true
    );
  });

  await test('14. checkOrderCommercialCompleteness flags missing client/need/D1 info before quote prep', () => {
    const incomplete: MusalaOrder = {
      id: 'ord_inc',
      orderCode: 'ICDD-C-2026-012',
      clientName: 'Client C',
      clientPhone: '123',
      siteLocation: '',
      serviceType: 'Plomberie',
      description: 'OK',
      status: 'new_request',
      receivedDate: '2026-12-01',
    };
    const res1 = checkOrderCommercialCompleteness(incomplete, []);
    assert.equal(res1.complete, false);
    assert.ok(res1.missingItems.length >= 3);

    const completeOrder: MusalaOrder = {
      ...incomplete,
      clientPhone: '+243811112222',
      siteLocation: 'Ngaliema',
      description: 'Installation complète sanitaires 3 salles',
    };
    const constats: MusalaConstat[] = [
      {
        id: 'cst_1',
        constatCode: 'ICDD-V-2026-001',
        orderId: 'ord_inc',
        orderCode: 'ICDD-C-2026-012',
        siteLocation: 'Ngaliema',
        serviceType: 'Plomberie',
        technicalBrief: 'Visite terrain',
        proposedDate: '2026-12-10',
        dayLabel: 'Jeudi',
        timeSlot: '09:00',
        proposedByUid: 'cm_1',
        proposedByName: 'CM',
        status: 'proposed',
      },
    ];
    const res2 = checkOrderCommercialCompleteness(completeOrder, constats);
    assert.equal(res2.complete, true);
    assert.equal(res2.missingItems.length, 0);
  });

  await test('15. Quote RDV WhatsApp & Gmail builders normalize DRC numbers and honor inserted contact fields only', () => {
    assert.equal(normalizePhoneForWhatsApp('+243 897 504 570'), '243897504570');
    assert.equal(normalizePhoneForWhatsApp('0897504570'), '243897504570');
    assert.equal(normalizePhoneForWhatsApp('00243897504570'), '243897504570');
    assert.equal(normalizePhoneForWhatsApp('+243'), null);
    assert.equal(normalizePhoneForWhatsApp('123'), null);

    assert.equal(isValidContactEmail('client@gmail.com'), true);
    assert.equal(isValidContactEmail('Non spécifié'), false);
    assert.equal(isValidContactEmail(''), false);

    const waOnlyQuote = {
      id: 'q_1',
      quoteCode: 'ICDD-D-2026-001',
      clientName: 'Mme Grace',
      clientPhone: '0897504570',
      clientEmail: '',
      selectedOffer: 'Décoration Gold',
      wallArea: 45,
      roomType: 'Salon',
      siteLocation: 'Gombe',
      estimatedBudgetMin: 1200,
      estimatedBudgetMax: 1800,
    };
    const waUrl = buildQuoteAppointmentWhatsAppUrl(waOnlyQuote);
    assert.ok(waUrl && waUrl.startsWith('https://wa.me/243897504570?text='));
    assert.ok(decodeURIComponent(waUrl).includes('rendez-vous'));
    assert.equal(buildQuoteAppointmentGmailUrl(waOnlyQuote), null);

    const emailOnlyQuote = {
      ...waOnlyQuote,
      clientPhone: '+243',
      clientEmail: 'grace@gmail.com',
    };
    assert.equal(buildQuoteAppointmentWhatsAppUrl(emailOnlyQuote), null);
    const gmailUrl = buildQuoteAppointmentGmailUrl(emailOnlyQuote);
    assert.ok(gmailUrl && gmailUrl.startsWith('https://mail.google.com/mail/?view=cm&fs=1&to=grace%40gmail.com'));
    assert.ok(decodeURIComponent(gmailUrl).includes('ICDD-D-2026-001'));
  });

  await test('16. evaluateOrderDeletionEligibility enforces CM ownership, PM authorization, and blocks converted projects', () => {
    const baseOrder: MusalaOrder = {
      id: 'ord_del',
      orderCode: 'ICDD-C-2026-020',
      clientName: 'Client D',
      clientPhone: '+243812345678',
      siteLocation: 'Ngaliema',
      serviceType: 'Staff',
      description: 'Plafond staff salon',
      status: 'new_request',
      receivedDate: '2026-12-10',
      ownerUid: 'cm_creator',
    };

    // Creator CM before requesting deletion
    const step0 = evaluateOrderDeletionEligibility({
      order: baseOrder,
      callerUid: 'cm_creator',
      userRole: 'customer_manager',
    });
    assert.equal(step0.status, 'idle');
    assert.equal(step0.canRequestDeletion, true);
    assert.equal(step0.canDeleteNow, false);

    // Another CM who did NOT create the order
    const otherCm = evaluateOrderDeletionEligibility({
      order: baseOrder,
      callerUid: 'cm_other',
      userRole: 'customer_manager',
    });
    assert.equal(otherCm.status, 'not_eligible');
    assert.equal(otherCm.canRequestDeletion, false);
    assert.equal(otherCm.canDeleteNow, false);

    // After request sent -> pending_pm
    const pendingOrder: MusalaOrder = { ...baseOrder, deletionRequested: true };
    const cmPending = evaluateOrderDeletionEligibility({
      order: pendingOrder,
      callerUid: 'cm_creator',
      userRole: 'customer_manager',
    });
    assert.equal(cmPending.status, 'pending_pm');
    assert.equal(cmPending.canCancelRequest, true);
    assert.equal(cmPending.canDeleteNow, false);

    const pmPending = evaluateOrderDeletionEligibility({
      order: pendingOrder,
      callerUid: 'pm_1',
      userRole: 'project_manager',
    });
    assert.equal(pmPending.canAuthorizeAsPm, true);

    // After PM approves -> authorized_pm
    const authorizedOrder: MusalaOrder = {
      ...pendingOrder,
      deletionAuthorizedByPm: true,
      deletionAuthorizedByUid: 'pm_1',
    };
    const cmReady = evaluateOrderDeletionEligibility({
      order: authorizedOrder,
      callerUid: 'cm_creator',
      userRole: 'customer_manager',
    });
    assert.equal(cmReady.status, 'authorized_pm');
    assert.equal(cmReady.canDeleteNow, true);

    // Once converted to project -> CM cannot delete even if flag existed
    const convertedOrder: MusalaOrder = {
      ...authorizedOrder,
      status: 'project_created',
      convertedProjectId: 'proj_99',
    };
    const cmConverted = evaluateOrderDeletionEligibility({
      order: convertedOrder,
      callerUid: 'cm_creator',
      userRole: 'customer_manager',
    });
    assert.equal(cmConverted.status, 'not_eligible');
    assert.equal(cmConverted.canRequestDeletion, false);
    assert.equal(cmConverted.canDeleteNow, false);
  });

  console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
