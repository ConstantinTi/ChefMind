import { describe, expect, it } from 'vitest';
import { applyChanges, describeChanges, recipeToContent, type RecipeContent } from './adjust';
import type { Recipe } from './types';

const content = (): RecipeContent => ({
  title: 'Pasta', subtitle: null, description: null, baseServings: 2, servingUnit: 'portion',
  yieldNote: null, prepMinutes: 5, cookMinutes: 10, restMinutes: null, difficulty: null,
  precisionMode: 'kitchen', sourceType: 'own', sourceTitle: null, sourceAuthor: null,
  sourceUrl: null, sourcePage: null, tags: [], nutrition: null, notes: null,
  ingredients: [
    { name: 'Butter', quantity: { kind: 'exact', amount: 50, unit: 'g' }, scaling: { mode: 'fixed' }, rounding: 'none', note: 'weich' },
    { name: 'Knoblauch', quantity: { kind: 'exact', amount: 1, unit: null }, scaling: { mode: 'sublinear', exponent: 0.8 }, rounding: 'nice' },
    { name: 'Nudeln', quantity: { kind: 'exact', amount: 200, unit: 'g' } },
  ],
  steps: [
    { text: 'Butter schmelzen.', ingredientIndices: [0] },
    { text: 'Nudeln kochen.', ingredientIndices: [2] },
  ],
});

const none = { fields: {}, ingredients: [], steps: [] };

describe('applyChanges', () => {
  it('leaves everything alone when nothing is named', () => {
    expect(applyChanges(content(), none)).toEqual(content());
  });

  it('keeps the scaling override when only the amount changes', () => {
    const result = applyChanges(content(), {
      ...none,
      ingredients: [{ action: 'change', number: 2, quantity: { kind: 'exact', amount: 2, unit: null } }],
    });
    expect(result.ingredients[1]).toEqual({ ...content().ingredients[1], quantity: { kind: 'exact', amount: 2, unit: null } });
  });

  it('drops the old rules and note when an ingredient is replaced', () => {
    const result = applyChanges(content(), {
      ...none, ingredients: [{ action: 'change', number: 1, name: 'Olivenöl' }],
    });
    expect(result.ingredients[0]).toEqual({ name: 'Olivenöl', quantity: { kind: 'exact', amount: 50, unit: 'g' } });
  });

  it('moves step references along with removed and added ingredients', () => {
    const result = applyChanges(content(), {
      ...none,
      ingredients: [
        { action: 'remove', number: 1 },
        { action: 'add', number: 0, stepNumbers: [2], ingredient: { name: 'Salz', quantity: { kind: 'toTaste' } } },
      ],
    });
    expect(result.ingredients.map((i) => i.name)).toEqual(['Salz', 'Knoblauch', 'Nudeln']);
    expect(result.steps.map((s) => s.ingredientIndices)).toEqual([[], [2, 0]]);
  });

  it('adds, changes and removes steps by their original numbers', () => {
    const result = applyChanges(content(), {
      ...none,
      steps: [
        { action: 'add', number: 0, ingredientNumbers: [2], step: { text: 'Knoblauch hacken.' } },
        { action: 'remove', number: 1 },
        { action: 'change', number: 2, text: 'Nudeln al dente kochen.' },
      ],
    });
    expect(result.steps.map((s) => s.text)).toEqual(['Knoblauch hacken.', 'Nudeln al dente kochen.']);
    expect(result.steps[0]?.ingredientIndices).toEqual([1]);
  });

  it.each([
    ['unknown ingredient', { ...none, ingredients: [{ action: 'remove' as const, number: 4 }] }],
    ['unknown step', { ...none, steps: [{ action: 'remove' as const, number: 0 }] }],
    ['twice the same', { ...none, ingredients: [{ action: 'remove' as const, number: 1 }, { action: 'change' as const, number: 1, name: 'x' }] }],
    ['insert past the end', { ...none, steps: [{ action: 'add' as const, number: 3, ingredientNumbers: [], step: { text: 'x' } }] }],
  ])('rejects %s', (_label, changes) => {
    expect(() => applyChanges(content(), changes)).toThrow();
  });
});

describe('describeChanges', () => {
  it('shows amounts for the servings the cook is looking at', () => {
    const lines = describeChanges(content(), {
      ...none,
      fields: { cookMinutes: 12 },
      ingredients: [{ action: 'change', number: 3, quantity: { kind: 'exact', amount: 250, unit: 'g' } }],
      steps: [{ action: 'remove', number: 1 }],
    }, 4);
    expect(lines).toEqual([
      { type: 'change', label: 'Kochzeit', before: '10 Min.', after: '12 Min.' },
      { type: 'change', label: 'Zutat', before: '400 g Nudeln', after: '500 g Nudeln' },
      { type: 'remove', label: 'Schritt 1', before: 'Butter schmelzen.' },
    ]);
  });
});

describe('recipeToContent', () => {
  it('turns step references into ingredient positions', () => {
    const recipe = {
      ...content(), id: 'r', slug: 'pasta', tags: [{ id: 't', name: 'schnell', kind: 'frei' }],
      ingredients: [{ id: 'a', name: 'Butter' }, { id: 'b', name: 'Nudeln' }],
      steps: [{ id: 's', text: 'Kochen.', ingredientRefs: [{ recipeIngredientId: 'b', portion: 1 }] }],
    } as unknown as Recipe;
    const result = recipeToContent(recipe);
    expect(result.tags).toEqual(['schnell']);
    expect(result.steps[0]?.ingredientIndices).toEqual([1]);
    expect(result).not.toHaveProperty('id');
  });
});
