/** Lower case and without accents, as the selects' own filter compares: "flugel" finds "Flügelhorn". */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

/** A part's name as one types it: "horn (f) 2." finds "Horn (F) · 2." */
const withoutDots = (text: string) => text.replace(/ · /g, ' ');

/** How well `text` fits `query` (both {@link plain}): 0 is best, `null` no match. */
function rank(text: string, query: string): number | null {
  let at = text.indexOf(query);
  if (at < 0) return null;
  // The whole name, whatever a label adds to it: "Horn (F)", "Horn (F) · 3 pieces"
  if (at === 0) return /^\s*($|[(·])/.test(text.slice(query.length)) ? 0 : 1;
  for (; at > 0; at = text.indexOf(query, at + 1)) {
    if (!/[\p{L}\p{N}]/u.test(text[at - 1])) return 2;
  }
  return 3;
}

/**
 * The items that contain `query`, best match first: the name itself ("horn" → "Horn (F)"), names
 * that start with it ("Hornquartett"), a word that does ("Alt-Horn"), then the rest ("Flügelhorn").
 * Equally good ones keep their order. `textsOf` gives an item's name first, then other texts to
 * find it by, such as aliases; a name goes before an alias that fits as well.
 */
export function bestMatches<T>(
  items: readonly T[],
  query: string,
  textsOf: (item: T) => readonly (string | null | undefined)[],
): T[] {
  const wanted = plain(query.trim());
  if (!wanted) return [...items];
  return items
    .flatMap((item) => {
      const ranks = textsOf(item).flatMap((text, i) => {
        const found = text ? (rank(plain(text), wanted) ?? rank(withoutDots(plain(text)), wanted)) : null;
        return found === null ? [] : [i === 0 ? found : found + 0.5];
      });
      return ranks.length > 0 ? [{ item, rank: Math.min(...ranks) }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}
