/** What the backend accepts for every phone number: "+" and 8 to 15 digits (0-9). */
export const PHONE_PATTERN = /^\+[0-9]{8,15}$/;

/**
 * The example number, wrapped in "left-to-right isolate" marks so that inside an
 * Arabic sentence the plus sign and the digit groups keep their order.
 */
export const PHONE_EXAMPLE = '⁦+961 70 123 456⁩';

/**
 * Turns what people type into the international form the backend wants.
 * "+961 70-123 456" and "00961 70 123 456" both become "+96170123456".
 * People in Lebanon usually type the local form, so "70 123 456" and
 * "03 123 456" (7 or 8 digits, with or without the leading 0) get +961 added.
 * (The same rule as the Suggest form.)
 */
export function cleanPhone(typed: string): string {
  // A number pasted from an Arabic contact or chat can hold Arabic-Indic digits
  // (٠٣ ١٢٣ ٤٥٦); the backend takes only 0-9, so they are turned into those first.
  const compact = asciiDigits(typed).replace(/[\s\-().\u200e\u200f\u2066-\u2069]/g, '');
  if (compact.startsWith('00')) return `+${compact.slice(2)}`;
  if (compact.startsWith('+')) return compact;
  const local = compact.startsWith('0') ? compact.slice(1) : compact;
  return /^\d{7,8}$/.test(local) ? `+961${local}` : compact;
}

/** "٠٣١٢" -> "0312": Arabic-Indic (٠-٩) and Persian (۰-۹) digits become 0-9. */
export function asciiDigits(text: string): string {
  // Both ranges start at a code point ending in 0 (U+0660, U+06F0), so the
  // last hex digit of the code point is the digit itself.
  return text.replace(/[٠-٩۰-۹]/g, (digit) =>
    String(digit.charCodeAt(0) % 16),
  );
}

/**
 * A number for use inside a sentence, as "+961 70 123 456" wrapped in
 * left-to-right isolate marks: in an Arabic sentence the plus sign would
 * otherwise jump to the other end of the digits.
 */
export function phoneInText(stored: string): string {
  return `\u2066${showPhone(stored)}\u2069`;
}

/** "+96170123456" -> "+961 70 123 456", for showing a stored Lebanese number in a field. */
export function showPhone(stored: string | null): string {
  if (!stored) return '';
  const lebanese = /^\+961(\d{1,2})(\d{3})(\d{3})$/.exec(stored);
  return lebanese ? `+961 ${lebanese[1]} ${lebanese[2]} ${lebanese[3]}` : stored;
}
