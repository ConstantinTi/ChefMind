import { normalizeName } from '../recipe/derive';

/** What the picker needs to know about a recipe — nothing it could show. */
export interface DinnerCandidate {
  id: string;
  tags: readonly string[];
  isFavorite: boolean;
  rating: number | null;
  servingUnit: string;
}

export interface OwnDish {
  kind: 'own';
  recipeId: string;
  slug: string;
  title: string;
  totalMinutes: number | null;
}

/** A dish the model proposed. It has no recipe until somebody accepts it. */
export interface IdeaDish {
  kind: 'idea';
  title: string;
  description: string;
  totalMinutes: number | null;
}

export type Dish = OwnDish | IdeaDish;

export interface PlannedDish { date: string; dish: Dish }

const NOT_DINNER = new Set([
  'Dessert', 'Nachtisch', 'Kuchen', 'Gebäck', 'Backen', 'Brot', 'Frühstück', 'Snack',
  'Getränk', 'Getränke', 'Beilage',
].map(normalizeName));

/**
 * Recipes carry no meal type, so this reads the two hints there are. Anything
 * not measured in portions is a loaf or a cake; an untagged recipe counts as
 * dinner, because hiding it would be harder to notice than swapping it out.
 */
export function isDinner(recipe: Pick<DinnerCandidate, 'servingUnit' | 'tags'>): boolean {
  return recipe.servingUnit === 'portion'
    && !recipe.tags.some((tag) => NOT_DINNER.has(normalizeName(tag)));
}

/** ISO dates compare correctly as strings. */
export function freeDinnerDates(
  weekDates: readonly string[], takenDates: readonly string[], today: string,
): string[] {
  const taken = new Set(takenDates);
  return weekDates.filter((date) => date >= today && !taken.has(date));
}

/** Own recipes first: at most two new ideas, unless the collection runs dry. */
export function ideaCount(freeDays: number, candidateCount: number): number {
  const wanted = Math.min(2, Math.max(0, freeDays - 1));
  return Math.max(wanted, freeDays - candidateCount);
}

/**
 * Orders all candidates by a weighted draw without replacement. The front of
 * the list fills the week, the rest is the supply for swapping.
 */
export function rankDinners<T extends DinnerCandidate>(
  candidates: readonly T[], random: () => number,
): T[] {
  const left = [...candidates];
  const ranked: T[] = [];
  const seenTags = new Map<string, number>();

  while (left.length) {
    const weights = left.map((c) => {
      const base = 1 + (c.isFavorite ? 1 : 0) + ((c.rating ?? 0) >= 4 ? 1 : 0);
      const repeats = c.tags.reduce((n, tag) => n + (seenTags.get(normalizeName(tag)) ?? 0), 0);
      return base / (1 + repeats);
    });
    let point = random() * weights.reduce((a, b) => a + b, 0);
    let index = weights.findIndex((w) => (point -= w) < 0);
    if (index < 0) index = left.length - 1;

    const [picked] = left.splice(index, 1);
    ranked.push(picked!);
    for (const tag of picked!.tags) {
      const key = normalizeName(tag);
      seenTags.set(key, (seenTags.get(key) ?? 0) + 1);
    }
  }
  return ranked;
}

/** Spreads the ideas evenly. With too few dishes the last days stay open. */
export function placeDishes(
  dates: readonly string[], own: readonly OwnDish[], ideas: readonly IdeaDish[],
): PlannedDish[] {
  const total = Math.min(dates.length, own.length + ideas.length);
  const ideaTotal = Math.min(ideas.length, total);
  const ideaDays = new Set(
    Array.from({ length: ideaTotal }, (_, i) => Math.floor(((i + 0.5) * total) / ideaTotal)),
  );
  let nextOwn = 0;
  let nextIdea = 0;
  return dates.slice(0, total).map((date, day) => ({
    date,
    dish: (ideaDays.has(day) || nextOwn >= own.length ? ideas[nextIdea++] : own[nextOwn++])!,
  }));
}

/** Checked here so the titles of the collection never have to leave the house. */
export function withoutKnownTitles(
  ideas: readonly IdeaDish[], knownTitles: readonly string[],
): IdeaDish[] {
  const seen = new Set(knownTitles.map(normalizeName));
  return ideas.filter((idea) => {
    const key = normalizeName(idea.title);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
