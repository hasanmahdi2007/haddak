/** Links the app builds itself (docs/API.md, "Links the app builds itself"). */

/** https://wa.me/<number without +>?text=<prefilled greeting> */
export function whatsappUrl(number: string, greeting: string): string {
  const digits = number.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(greeting)}`;
}

/**
 * True for a Lebanese landline: +961, one area digit (1 or 4-9), then 6 digits.
 * Mobiles are +961 3 xxxxxx or +961 70/71/76/78/79/81 xxxxxx. Landlines have
 * no WhatsApp, and most OpenStreetMap numbers are landlines (584 of 628, 2026-11-29).
 */
export function isLebaneseLandline(number: string): boolean {
  return /^\+961[14-9]\d{6}$/.test(number.replace(/[^\d+]/g, ''));
}

/**
 * The number WhatsApp should open, or null when there is none: the listing's
 * own WhatsApp number, otherwise its phone unless that is a landline.
 */
export function whatsappNumber(phone: string | null, whatsapp: string | null): string | null {
  if (whatsapp) return whatsapp;
  if (!phone || isLebaneseLandline(phone)) return null;
  return phone;
}

/** tel:<number> */
export function telUrl(number: string): string {
  return `tel:${number.replace(/[^\d+]/g, '')}`;
}

/**
 * https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>
 * A universal link: it opens the Google Maps app when installed, the browser otherwise.
 */
export function directionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

/** https://haddak.app/p/<slug> (the domain is not registered yet). */
export function shareUrl(slug: string): string {
  return `https://haddak.app/p/${encodeURIComponent(slug)}`;
}

/**
 * https://haddak.app/p/<slug>?claim=<code>: the owner's strip on a claim poster.
 * Never on the poster's big public code, which hangs on the door for everyone.
 */
export function claimUrl(slug: string, code: string): string {
  return `${shareUrl(slug)}?claim=${encodeURIComponent(code)}`;
}

/** The live API, which also serves the privacy policy and terms. */
const PRODUCTION_API = 'https://haddak-api-ub67.onrender.com';

/**
 * <api>/privacy, /terms or /delete-account (backend/app/legal_pages.py).
 * In mock mode there is no API of our own, so the live pages are used.
 */
export function legalUrl(page: 'privacy' | 'terms' | 'delete-account'): string {
  const base = (process.env.EXPO_PUBLIC_API_URL ?? '').trim() || PRODUCTION_API;
  return `${base.replace(/\/+$/, '')}/${page}`;
}
