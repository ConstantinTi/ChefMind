import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RecipeInputSchema } from '@/contracts/common';
import { recipeToContent } from '@/domain/recipe/adjust';

const dir = mkdtempSync(join(tmpdir(), 'chefmind-test-'));
let recipes: typeof import('./recipes');
let revisions: typeof import('./revisions');
let adjust: typeof import('./adjust');

beforeAll(async () => {
  process.env.CHEFMIND_DB_PATH = join(dir, 'test.db');
  const sqlite = new Database(process.env.CHEFMIND_DB_PATH);
  migrate(drizzle(sqlite), { migrationsFolder: './drizzle' });
  sqlite.close();
  recipes = await import('./recipes');
  revisions = await import('./revisions');
  adjust = await import('./adjust');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const create = () => recipes.createRecipe(RecipeInputSchema.parse({
  title: 'Pasta',
  ingredients: [{ name: 'Butter', quantity: { kind: 'exact', amount: 50, unit: 'g' } }],
  steps: [{ text: 'Butter schmelzen.', ingredientIndices: [0] }],
}));

describe('recipe history', () => {
  it('ignores changes that are not content', async () => {
    const r = await create();
    await recipes.updateRecipe({ id: r.id, patch: { isFavorite: true, rating: 5 } });
    expect(await revisions.listRevisions(r.id)).toEqual([]);
  });

  it('keeps the starting state and restores it as a new entry', async () => {
    const r = await create();
    const version = async () => (await revisions.listRevisions(r.id)).length;
    await recipes.updateRecipe({ id: r.id, patch: { title: 'Pasta verbessert' } });
    expect((await revisions.listRevisions(r.id)).map((v) => v.trigger)).toEqual(['editor', 'start']);

    const start = (await revisions.listRevisions(r.id))[1]!;
    const restored = await adjust.restoreRevision(r.id, start.id);
    expect(restored.title).toBe('Pasta');
    expect(recipeToContent(restored)).toEqual(start.content);
    expect(await version()).toBe(3);
  });

  it('refuses to apply a proposal made against an older state', async () => {
    const r = await create();
    await expect(adjust.applyAdjustment({
      recipeId: r.id, instruction: 'x', version: 'veraltet',
      changes: { fields: {}, ingredients: [], steps: [] },
    })).rejects.toThrow('inzwischen geändert');
  });
});
