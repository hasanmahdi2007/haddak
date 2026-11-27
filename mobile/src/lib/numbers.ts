/**
 * 1240 -> "1,240". Long counts ("Showing 20 of 1,240") read faster with a comma
 * every three digits. Digits stay Western in Arabic too, as everywhere in the app,
 * and a number like "1,240" keeps its order inside right-to-left text.
 */
export function groupDigits(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
