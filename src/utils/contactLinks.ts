import type { ClientQuote } from '../types';
import type { MusalaOrder } from '../types/musala';

/**
 * Normalizes a client phone number into international WhatsApp digits (without '+').
 * Returns null when empty, placeholder ('+243'), or invalid (< 8 digits).
 */
export function normalizePhoneForWhatsApp(rawPhone?: string | null): string | null {
  if (!rawPhone) return null;
  const trimmed = rawPhone.trim();
  if (!trimmed || trimmed === '+243') return null;

  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  // Convert 00243... international prefix
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  // Convert local DRC 10-digit numbers (08..., 09..., 07...) to 243...
  if (digits.length === 10 && digits.startsWith('0')) {
    digits = `243${digits.slice(1)}`;
  } else if (digits.length === 9 && (digits.startsWith('8') || digits.startsWith('9'))) {
    digits = `243${digits}`;
  }

  if (digits.length < 8 || digits.length > 15) return null;
  // Reject bare country code with zero subscriber digits
  if (digits === '243') return null;
  return digits;
}

/**
 * Validates whether a stored contact email is real and actionable.
 */
export function isValidContactEmail(rawEmail?: string | null): boolean {
  if (!rawEmail) return false;
  const trimmed = rawEmail.trim();
  if (!trimmed || trimmed.toLowerCase() === 'non spécifié') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Pre-filled appointment (prise de rendez-vous) message sent by Commercial to a client from a quote.
 */
export function buildQuoteAppointmentMessage(
  quote: Pick<
    ClientQuote,
    | 'id'
    | 'quoteCode'
    | 'clientName'
    | 'selectedOffer'
    | 'wallArea'
    | 'roomType'
    | 'siteLocation'
    | 'estimatedBudgetMin'
    | 'estimatedBudgetMax'
    | 'preferredDate'
  >
): string {
  const ref = quote.quoteCode || quote.id;
  const budgetText =
    quote.estimatedBudgetMin || quote.estimatedBudgetMax
      ? `${quote.estimatedBudgetMin ?? '?'} $ – ${quote.estimatedBudgetMax ?? '?'} $`
      : null;

  return [
    `Bonjour ${quote.clientName},`,
    ``,
    `Nous avons bien reçu votre demande de devis chez ICDD${ref ? ` [Réf : ${ref}]` : ''} :`,
    `• Formule : ${quote.selectedOffer}`,
    quote.wallArea ? `• Surface estimée : ${quote.wallArea} m²` : null,
    quote.roomType ? `• Espace : ${quote.roomType}${quote.siteLocation ? ` (${quote.siteLocation})` : ''}` : null,
    budgetText ? `• Estimation indicative : ${budgetText}` : null,
    quote.preferredDate ? `• Date souhaitée indiquée : ${quote.preferredDate}` : null,
    ``,
    `Nous souhaitons convenir d'un rendez-vous (visite technique / constat sur site — Mardi, Jeudi ou Samedi, ou échange à notre showroom) pour confirmer les mesures et finaliser votre projet.`,
    ``,
    `Quel créneau vous conviendrait le mieux ?`,
    ``,
    `Cordialement,`,
    `Service Commercial ICDD`,
    `Tél / WhatsApp : +243 897 504 570`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function buildQuoteAppointmentWhatsAppUrl(
  quote: Pick<
    ClientQuote,
    | 'id'
    | 'quoteCode'
    | 'clientName'
    | 'clientPhone'
    | 'selectedOffer'
    | 'wallArea'
    | 'roomType'
    | 'siteLocation'
    | 'estimatedBudgetMin'
    | 'estimatedBudgetMax'
    | 'preferredDate'
  >
): string | null {
  const digits = normalizePhoneForWhatsApp(quote.clientPhone);
  if (!digits) return null;
  const msg = buildQuoteAppointmentMessage(quote);
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

export function buildQuoteAppointmentGmailUrl(
  quote: Pick<
    ClientQuote,
    | 'id'
    | 'quoteCode'
    | 'clientName'
    | 'clientEmail'
    | 'selectedOffer'
    | 'wallArea'
    | 'roomType'
    | 'siteLocation'
    | 'estimatedBudgetMin'
    | 'estimatedBudgetMax'
    | 'preferredDate'
  >
): string | null {
  if (!isValidContactEmail(quote.clientEmail)) return null;
  const to = quote.clientEmail!.trim();
  const ref = quote.quoteCode || quote.id;
  const subject = `Rendez-vous ICDD — Votre devis ${quote.selectedOffer}${ref ? ` (${ref})` : ''}`;
  const body = buildQuoteAppointmentMessage(quote);
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Pre-filled WhatsApp / Gmail appointment helpers for a MusalaOrder.
 */
export function buildOrderAppointmentMessage(
  order: Pick<MusalaOrder, 'orderCode' | 'clientName' | 'serviceType' | 'siteLocation'>
): string {
  return [
    `Bonjour ${order.clientName},`,
    ``,
    `Concernant votre dossier ICDD [${order.orderCode}] (${order.serviceType} · ${order.siteLocation}), nous souhaitons planifier avec vous notre prochain rendez-vous de suivi / constat terrain (Mardi, Jeudi ou Samedi).`,
    ``,
    `Merci de nous confirmer vos disponibilités.`,
    ``,
    `Service Commercial ICDD`,
    `+243 897 504 570`,
  ].join('\n');
}

export function buildOrderAppointmentWhatsAppUrl(
  order: Pick<MusalaOrder, 'orderCode' | 'clientName' | 'clientPhone' | 'serviceType' | 'siteLocation'>
): string | null {
  const digits = normalizePhoneForWhatsApp(order.clientPhone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(buildOrderAppointmentMessage(order))}`;
}

export function buildOrderAppointmentGmailUrl(
  order: Pick<MusalaOrder, 'orderCode' | 'clientName' | 'clientEmail' | 'serviceType' | 'siteLocation'>
): string | null {
  if (!isValidContactEmail(order.clientEmail)) return null;
  const to = order.clientEmail!.trim();
  const subject = `Rendez-vous ICDD — Dossier ${order.orderCode} (${order.serviceType})`;
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(buildOrderAppointmentMessage(order))}`;
}
