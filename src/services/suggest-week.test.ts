import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiRecipe } from '@/lib/ai/schemas';
import type { IdeaDish } from '@/domain/planning/suggest';

// Set before the client is imported — see shopping.test.ts.
const dir = mkdtempSync(join(tmpdir(), 'chefmind-test-'));
vi.stubEnv('CHEFMIND_DB_PATH', join(dir, 'test.db'));

const ai = {
  configured: true,
  suggestDishes: vi.fn(),
  writeRecipe: vi.fn(),
};
vi.mock('@/lib/ai/provider', () => ({
  isAiConfigured: () => ai.configured,
  getAiProvider: async () => ai,
}));

const { db } = await import('@/db/client');
const { mealPlanEntries, recipes } = await import('@/db/schema');
const { RecipeInputSchema } = await import('@/contracts/common');
const { createRecipe, getRecipe, updateRecipe } = await import('./recipes');
const { getMealPlan, setMealPlanEntry } = await import('./mealplan');
const { planDinners, planIdea, suggestWeek } = await import('./suggest-week');

const WEEK = '2027-01-04';
const MONDAY_NOON = new Date(2027, 0, 4, 12);

beforeAll(() => migrate(db, { migrationsFolder: './drizzle' }));
afterAll(() => {
  db.$client.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  vi.useFakeTimers({ now: MONDAY_NOON, toFake: ['Date'] });
  vi.setSystemTime(MONDAY_NOON);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await db.delete(mealPlanEntries);
  await db.delete(recipes);
  ai.configured = true;
  ai.suggestDishes.mockReset().mockResolvedValue(
    ['Ofenlachs', 'Shakshuka', 'Pilzrisotto', 'Linsendal', 'Gyros', 'Ramen', 'Chili'].map(idea));
  ai.writeRecipe.mockReset().mockResolvedValue(aiRecipe());
});

function idea(title: string): IdeaDish {
  return { kind: 'idea', title, description: 'Lecker.', totalMinutes: 30 };
}

function aiRecipe(): AiRecipe {
  return {
    title: 'Ofenlachs', subtitle: '', description: '', servings: 4, yieldNote: '',
    prepMinutes: 10, cookMinutes: 20, restMinutes: 0, difficulty: 'easy',
    ingredients: [{
      groupLabel: '', name: 'Lachs', preparation: '', amountMin: 600, amountMax: 0,
      unit: 'g', toTaste: false, rawText: '600 g Lachs',
    }],
    steps: [{ groupLabel: '', text: 'Lachs backen.', durationMinutes: 20, temperatureC: 180 }],
    tags: [], notes: '',
    nutritionPerServing: { kcal: 520, protein: 35, carbs: 0, fat: 30, fiber: 0 },
    confidence: 1, warnings: [],
  };
}

const addRecipe = (title: string, tags: string[] = []) => createRecipe(RecipeInputSchema.parse({
  title, baseServings: 2, sourceType: 'own', tags,
  ingredients: [{ name: 'Mehl', quantity: { kind: 'exact', amount: 100, unit: 'g' } }],
  steps: [{ text: 'Kochen.' }],
}));
const addRecipes = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => addRecipe(`Gericht ${i}`)));
const suggest = (patch = {}) => suggestWeek({ weekStart: WEEK, includeIdeas: true, ...patch });

describe('suggestWeek', () => {
  it('fills the week with own recipes and two ideas, and saves nothing', async () => {
    await addRecipes(9);
    const result = await suggest();
    expect(result.dishes).toHaveLength(7);
    expect(result.dishes.filter((d) => d.dish.kind === 'idea')).toHaveLength(2);
    expect(result.spares.length).toBeGreaterThan(0);
    expect((await getMealPlan({ weekStart: WEEK })).days.flatMap((d) => d.entries)).toEqual([]);
  });

  it('only offers free evenings from today on', async () => {
    vi.setSystemTime(new Date(2027, 0, 8, 12)); // Freitag
    await addRecipes(5);
    await setMealPlanEntry({ date: '2027-01-09', slot: 'abend', freeText: 'Reste' });
    await setMealPlanEntry({ date: '2027-01-10', slot: 'mittag', freeText: 'Brunch' });
    const result = await suggest();
    expect(result.dishes.map((d) => d.date)).toEqual(['2027-01-08', '2027-01-10']);
  });

  it('leaves out cake and whatever was planned in the last 14 days', async () => {
    const recent = await addRecipe('Neulich');
    const longAgo = await addRecipe('Lange her');
    await addRecipe('Käsekuchen', ['Kuchen']);
    await setMealPlanEntry({ date: '2026-12-21', slot: 'abend', recipeId: recent.id });
    await setMealPlanEntry({ date: '2026-12-20', slot: 'abend', recipeId: longAgo.id });
    const result = await suggest({ includeIdeas: false });
    expect(result.dishes.map((d) => d.dish.title)).toEqual(['Lange her']);
    expect(result.notice).toContain('6 Abende');
  });

  it('never proposes a dish the collection already has, nor sends its titles out', async () => {
    await addRecipe('Ofenlachs');
    const result = await suggest({ wishes: 'vegetarisch' });
    const ideas = [...result.dishes.map((d) => d.dish), ...result.spares].filter((d) => d.kind === 'idea');
    expect(ideas.map((d) => d.title)).not.toContain('Ofenlachs');
    expect(JSON.stringify(ai.suggestDishes.mock.calls)).not.toContain('Ofenlachs');
    expect(ai.suggestDishes.mock.calls[0]![0]).toMatchObject({ month: 'Januar', wishes: 'vegetarisch' });
  });

  it('falls back to the collection when the model fails', async () => {
    ai.suggestDishes.mockRejectedValue(new Error('529'));
    await addRecipes(9);
    const result = await suggest();
    expect(result.dishes).toHaveLength(7);
    expect(result.dishes.every((d) => d.dish.kind === 'own')).toBe(true);
    expect(result.notice).toContain('KI');
  });

  it('works without a key and never calls the model', async () => {
    ai.configured = false;
    await addRecipes(9);
    const result = await suggest();
    expect(result.dishes).toHaveLength(7);
    expect(result.notice).toBeNull();
    expect(ai.suggestDishes).not.toHaveBeenCalled();
  });
});

describe('planDinners', () => {
  it('plans household portions and leaves a meanwhile taken evening alone', async () => {
    const recipe = await addRecipe('Suppe');
    await setMealPlanEntry({ date: '2027-01-05', slot: 'abend', freeText: 'Essen gehen' });
    const results = await planDinners({ entries: [
      { date: '2027-01-04', recipeId: recipe.id }, { date: '2027-01-05', recipeId: recipe.id },
      { date: '2027-01-06', recipeId: 'weg' },
    ] });
    expect(results.map((r) => r.status)).toEqual(['planned', 'occupied', 'failed']);
    const { days } = await getMealPlan({ weekStart: WEEK });
    expect(days[0]!.entries[0]).toMatchObject({ recipeTitle: 'Suppe', slot: 'abend', servings: 4 });
    expect(days[1]!.entries.map((e) => e.freeText)).toEqual(['Essen gehen']);
  });
});

describe('planIdea', () => {
  it('saves the recipe marked as invented, even without warnings from the model', async () => {
    const result = await planIdea({ date: '2027-01-04', idea: idea('Ofenlachs') });
    expect(result.status).toBe('planned');
    const entry = (await getMealPlan({ weekStart: WEEK })).days[0]!.entries[0]!;
    const recipe = (await getRecipe(entry.recipeId!))!;
    expect(recipe.sourceType).toBe('ai');
    expect(recipe.importReview).toMatchObject({ method: 'ai-idea', confidence: null });
    expect(recipe.importReview!.warnings[0]).toContain('KI erfunden');
  });

  it('keeps nutrition marked as an estimate until somebody changes a number', async () => {
    await planIdea({ date: '2027-01-04', idea: idea('Ofenlachs') });
    const [row] = await db.select({ id: recipes.id }).from(recipes);
    const estimate = { kcal: 520, protein: 35, carbs: null, fat: 30, fiber: null };
    expect((await getRecipe(row!.id))!.nutrition).toEqual({ ...estimate, source: 'ai' });

    // The editor posts every field back, also when only the title was fixed.
    const renamed = await updateRecipe({ id: row!.id, patch: { title: 'Lachs', nutrition: estimate } });
    expect(renamed.nutrition!.source).toBe('ai');

    const corrected = await updateRecipe({ id: row!.id, patch: { nutrition: { ...estimate, kcal: 480 } } });
    expect(corrected.nutrition!.source).toBe('manual');
  });

  it('does not pay for a recipe when the evening is taken', async () => {
    await setMealPlanEntry({ date: '2027-01-04', slot: 'abend', freeText: 'Reste' });
    expect((await planIdea({ date: '2027-01-04', idea: idea('Gyros') })).status).toBe('occupied');
    expect(ai.writeRecipe).not.toHaveBeenCalled();
  });

  it('reports a failure instead of throwing, and leaves nothing behind', async () => {
    ai.writeRecipe.mockRejectedValue(new Error('kaputt'));
    const result = await planIdea({ date: '2027-01-04', idea: idea('Gyros') });
    expect(result.status).toBe('failed');
    expect(await db.select().from(recipes)).toEqual([]);
  });
});
