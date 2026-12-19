/** A part list as typed or loaded: one part per line, optional quantity. */

export interface Line {
  mpn: string;
  qty: number;
}

export const MAX_PARTS = 500;

/**
 * Read lines of "PART" or "PART, quantity" (comma, semicolon, tab or space
 * separated). A part listed more than once has its quantities added up.
 */
export function parseLines(text: string, defaultQty: number): Line[] {
  const byPart = new Map<string, number>();
  for (const raw of text.split(/\r?\n/)) {
    const [first, second] = raw.trim().split(/[\s,;]+/);
    const mpn = (first ?? "").toUpperCase();
    if (mpn.length < 3) continue;
    const given = Number(second);
    const qty = Number.isInteger(given) && given > 0 ? given : defaultQty;
    byPart.set(mpn, (byPart.get(mpn) ?? 0) + qty);
  }
  return [...byPart].map(([mpn, qty]) => ({ mpn, qty }));
}
