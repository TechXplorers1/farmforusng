import { calculateDistanceKm, normalizeCoords } from '../services/locationService';

/**
 * Strips non-digit characters from a phone string and returns empty string if invalid (< 7 digits).
 */
export function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits : '';
}

/**
 * Formats a phone number into a safe `tel:` href, or returns null when absent/invalid.
 */
export function formatTelHref(phone) {
  const raw = String(phone || '').trim();
  const digits = normalizePhoneDigits(raw);
  if (!digits) return null;
  const cleaned = raw.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : null;
}

/**
 * Formats a phone number into a `https://wa.me/<digits>` URL, or returns null when absent/invalid.
 */
export function formatWhatsAppHref(phone) {
  const digits = normalizePhoneDigits(phone);
  return digits ? `https://wa.me/${digits}` : null;
}

/**
 * Computes real rider delivery earnings for an order without placeholder constants.
 * Uses persisted order.riderEarning first, then road-adjusted distance between
 * vendorCoords & deliveryCoords (₦500 base + ₦150/km), then 8% order-value minimum ₦500.
 */
export function getOrderRiderEarning(order) {
  if (!order) {
    return { amount: 0, basisText: 'No order data' };
  }

  const persisted = Number(order.riderEarning);
  const start = normalizeCoords(order.vendorCoords);
  const end = normalizeCoords(order.deliveryCoords);

  if (start && end) {
    const straightKm = calculateDistanceKm(start, end) || 0;
    const roadEstKm = Math.max(0.5, straightKm * 1.25);
    const amount = Number.isFinite(persisted) && persisted > 0
      ? persisted
      : Math.round((500 + roadEstKm * 150) / 10) * 10;
    return {
      amount,
      basisText: `Distance fee (~${roadEstKm.toFixed(1)} km road est.)`
    };
  }

  if (Number.isFinite(persisted) && persisted > 0) {
    return {
      amount: persisted,
      basisText: 'Recorded delivery payout'
    };
  }

  const orderTotal = parseFloat(order.total || 0);
  const fallbackCalculated = Math.max(500, Math.round((orderTotal * 0.08) / 10) * 10);
  return {
    amount: fallbackCalculated,
    basisText: 'Order-value delivery rate (8%, min ₦500)'
  };
}
