/**
 * Query normalisation + fuzzy matching helpers for the search pipeline.
 *
 * The provider gets the original query (it does its own matching), the local
 * catalog index gets the normalised one.
 */

const PUNCTUATION = /[^\p{L}\p{N}\s'&-]/gu;

export function normalizeQuery(input: string): string {
  return input
    .toLowerCase()
    .replace(PUNCTUATION, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(input: string): string[] {
  return normalizeQuery(input)
    .split(' ')
    .filter((token) => token.length > 0);
}

/**
 * Collapse a title for comparison.
 *
 * "Don't Stop  (Remix)" -> "dont stop remix"
 * "Kesariya (From \"Brahmastra\")" -> "kesariya"
 *
 * The bracketed noise that the big catalogues add ("From <movie>", "feat.",
 * "Remastered", "- Single") is dropped so the same song matches no matter
 * which catalogue it came from.
 */
export function foldTitle(title: string): string {
  return normalizeQuery(title)
    .replace(/['’]/g, '')
    .replace(
      /\((?:from|feat\.?|featuring|with|remaster(?:ed)?|radio edit|single|album version|explicit|bonus track|deluxe)\b[^)]*\)/g,
      ' ',
    )
    .replace(/\b(remix|remaster(ed)?|live|version|edit|mix|feat|ft|instrumental|explicit)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trigrams(value: string): Set<string> {
  const padded = `  ${value}  `;
  const grams = new Set<string>();
  for (let i = 0; i < padded.length - 2; i += 1) grams.add(padded.slice(i, i + 3));
  return grams;
}

/** Dice coefficient over character trigrams — cheap and typo tolerant. */
export function similarity(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) {
    const shorter = left.length < right.length ? left : right;
    const longer = left.length < right.length ? right : left;
    return shorter.length / longer.length;
  }
  const leftGrams = trigrams(left);
  const rightGrams = trigrams(right);
  if (!leftGrams.size || !rightGrams.size) return 0;
  let shared = 0;
  for (const gram of leftGrams) if (rightGrams.has(gram)) shared += 1;
  return (2 * shared) / (leftGrams.size + rightGrams.size);
}

export function coverage(queryTokens: string[], haystack: string): number {
  if (!queryTokens.length) return 0;
  let hits = 0;
  for (const token of queryTokens) {
    if (haystack.includes(token)) hits += 1;
  }
  return hits / queryTokens.length;
}
