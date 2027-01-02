/** Just enough of a recipe to pick it from a list. */
export type RecipeChoice = { id: string; title: string; tags: string[] };

/**
 * Folds "Käse", "Kaese" and "Kase" onto the same text, because all three get
 * typed on a phone. Deliberately not `normalizeName()`: that one drops
 * parentheses, which is right for merging ingredients and wrong for finding
 * "Lasagne (vegetarisch)".
 */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/([aou])e/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Every word has to appear in the title or a tag. Best matches first: start of
 * the title, start of a word, inside a word, tag only. Ties keep their order.
 */
export function searchRecipeChoices<T extends RecipeChoice>(choices: readonly T[], query: string): T[] {
  const needle = fold(query);
  if (!needle) return [...choices];
  const words = needle.split(' ');

  const hits: Array<{ choice: T; rank: number }> = [];
  for (const choice of choices) {
    const title = fold(choice.title);
    const all = `${title} ${choice.tags.map(fold).join(' ')}`;
    if (!words.every((w) => all.includes(w))) continue;

    const rank = title.startsWith(needle) ? 0
      : words.every((w) => ` ${title}`.includes(` ${w}`)) ? 1
        : words.every((w) => title.includes(w)) ? 2
          : 3;
    hits.push({ choice, rank });
  }
  return hits.sort((a, b) => a.rank - b.rank).map((h) => h.choice);
}
