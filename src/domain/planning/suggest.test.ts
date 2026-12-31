import { describe, expect, it } from 'vitest';
import {
  freeDinnerDates, ideaCount, isDinner, placeDishes, rankDinners, withoutKnownTitles,
  type DinnerCandidate, type IdeaDish, type OwnDish,
} from './suggest';

const recipe = (id: string, patch: Partial<DinnerCandidate> = {}): DinnerCandidate => ({
  id, tags: [], isFavorite: false, rating: null, servingUnit: 'portion', ...patch,
});
const own = (title: string): OwnDish => ({
  kind: 'own', recipeId: title, slug: title, title, totalMinutes: null,
});
const idea = (title: string): IdeaDish => ({ kind: 'idea', title, description: '', totalMinutes: null });

describe('isDinner', () => {
  it('takes untagged recipes, but nothing measured in slices or tagged as cake', () => {
    expect(isDinner(recipe('suppe', { tags: ['Suppe', 'schnell'] }))).toBe(true);
    expect(isDinner(recipe('ohne'))).toBe(true);
    expect(isDinner(recipe('zopf', { servingUnit: 'scheibe' }))).toBe(false);
    expect(isDinner(recipe('tiramisu', { tags: ['italienisch', 'dessert'] }))).toBe(false);
    expect(isDinner(recipe('gebaeck', { tags: ['Gebäck'] }))).toBe(false);
  });

  it('compares whole tags, so "Brotzeit" is still a meal', () => {
    expect(isDinner(recipe('a', { tags: ['Brotzeit'] }))).toBe(true);
  });
});

describe('freeDinnerDates', () => {
  it('skips taken evenings and days that are already over', () => {
    const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'];
    expect(freeDinnerDates(week, ['2027-01-06'], '2027-01-05')).toEqual(['2027-01-05', '2027-01-07']);
  });
});

describe('ideaCount', () => {
  it('keeps own recipes in front', () => {
    expect([0, 1, 2, 3, 7].map((free) => ideaCount(free, 50))).toEqual([0, 0, 1, 2, 2]);
  });

  it('fills up when the collection is too small', () => {
    expect(ideaCount(7, 3)).toBe(4);
    expect(ideaCount(1, 0)).toBe(1);
  });
});

describe('rankDinners', () => {
  it('returns every candidate exactly once', () => {
    const all = ['a', 'b', 'c', 'd'].map((id) => recipe(id));
    expect(rankDinners(all, () => 0.99).map((r) => r.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('draws favourites more often', () => {
    const all = [recipe('normal'), recipe('liebling', { isFavorite: true, rating: 5 })];
    // Halfway through the weights lands on the heavier one.
    expect(rankDinners(all, () => 0.5)[0]!.id).toBe('liebling');
  });

  it('prefers variety over a second pasta', () => {
    const all = [
      recipe('pasta1', { tags: ['Pasta'] }), recipe('pasta2', { tags: ['Pasta'] }),
      recipe('suppe', { tags: ['Suppe'] }),
    ];
    // First draw takes pasta1; of what is left, pasta2 now weighs half.
    const draws = [0, 0.4];
    expect(rankDinners(all, () => draws.shift() ?? 0).map((r) => r.id)).toEqual(['pasta1', 'suppe', 'pasta2']);
  });
});

describe('placeDishes', () => {
  it('spreads ideas over the week instead of stacking them at the end', () => {
    const dates = ['1', '2', '3', '4', '5'];
    const placed = placeDishes(dates, [own('a'), own('b'), own('c')], [idea('x'), idea('y')]);
    expect(placed.map((p) => p.dish.title)).toEqual(['a', 'x', 'b', 'y', 'c']);
    expect(placed.map((p) => p.date)).toEqual(dates);
  });

  it('leaves days open rather than inventing repeats', () => {
    expect(placeDishes(['1', '2', '3'], [own('a')], [])).toEqual([{ date: '1', dish: own('a') }]);
  });
});

describe('withoutKnownTitles', () => {
  it('drops dishes the collection already has, and repeats among the ideas', () => {
    const ideas = [idea('Spaghetti  Carbonara'), idea('Ofenlachs'), idea('ofenlachs'), idea('Shakshuka')];
    expect(withoutKnownTitles(ideas, ['Spaghetti Carbonara']).map((i) => i.title))
      .toEqual(['Ofenlachs', 'Shakshuka']);
  });
});
