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
