/**
 * One way to clean up text before comparing it, the phone's twin of the
 * backend's normalize_text() / normalize_name() (backend/app/services/assist/normalize.py):
 *   - lower case;
 *   - accents removed (é -> e) and Arabic marks removed (vowel signs, and the
 *     hamza on أ إ آ ؤ ئ, which people type inconsistently);
 *   - ة -> ه, ى -> ي, ٱ -> ا, and the stretching character ـ removed;
 *   - punctuation becomes a space; several spaces become one.
 *
 * So "صيدليّة", "صيدليه" and "Pharmacy " all compare the way people expect.
 */

// Marks left behind by NFKD: Latin accents, and Arabic vowel signs, shadda, sukun and hamza marks.
const MARKS = /[̀-ͯؐ-ًؚ-ٰٟۖ-ۭ]/g;
// Punctuation and symbols that separate words (Latin and Arabic).
const SEPARATORS = /[\s.,;:!?'"`()[\]{}\-_/\\|،؛؟…·•&+*#@%$^~<>=]+/g;

export function normalizeText(value: string): string {
  let text = value.toLowerCase();
  try {
    // NFKD splits "é" into "e" + accent and "أ" into "ا" + hamza mark.
    text = text.normalize('NFKD');
  } catch {
    // Very old engines without normalize(): the explicit letter rules below still apply.
  }
  return text
    .replace(MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ـ/g, '')
    .replace(SEPARATORS, ' ')
    .trim();
}

// A letter or digit in any alphabet. Built at run time so an engine without Unicode
// property escapes falls back to the common alphabets instead of failing to load.
const LETTER_OR_DIGIT = (() => {
  try {
    return new RegExp('[\\p{L}\\p{N}]', 'u');
  } catch {
    return /[0-9A-Za-zÀ-ɏͰ-ϿЀ-ӿԱ-ևؠ-ي٠-٩ٮ-ۓ۰-ۿ]/;
  }
})();

/**
 * True when typed search text has something to search for, the backend's rule for `q`
 * (docs/API.md, B40): at least 2 characters once spaces and the stretching character ـ
 * are taken off, and at least one letter or digit. "  ", "ـــ" or "!!" would get a 422.
 */
export function isSearchableText(value: string): boolean {
  const cleaned = value.replace(/ـ/g, '').trim();
  return Array.from(cleaned).length >= 2 && LETTER_OR_DIGIT.test(cleaned);
}

/** At most `max` characters, counted like the backend (code points), never half an emoji. */
export function clipText(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length > max ? chars.slice(0, max).join('') : value;
}

/**
 * The phone's twin of Postgres pg_trgm, which the backend uses so a small typo
 * still finds a category ("plumbr" -> Plumber). A text becomes the set of its
 * three-letter pieces: each word is padded with two spaces in front and one
 * behind, as pg_trgm does, so "tv" gives "  t", " tv", "tv ".
 * Pass text that already went through normalizeText().
 */
export function trigrams(text: string): Set<string> {
  const pieces = new Set<string>();
  for (const word of text.split(' ')) {
    if (!word) continue;
    // Array.from splits by character, not by UTF-16 unit.
    const chars = Array.from(`  ${word} `);
    for (let i = 0; i + 3 <= chars.length; i++) pieces.add(chars.slice(i, i + 3).join(''));
  }
  return pieces;
}

/** pg_trgm's similarity(): shared pieces / all pieces, 0 (nothing alike) to 1 (equal). */
export function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const piece of a) if (b.has(piece)) shared++;
  return shared / (a.size + b.size - shared);
}
