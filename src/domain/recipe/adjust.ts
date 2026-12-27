import type { RecipeChanges } from '@/contracts/adjust';
import type { RecipeInput } from '@/contracts/common';
import type { Recipe } from './types';
import { suggestScalingPolicy } from '../scaling/policy';
import { scaleQuantity, scalingFactor } from '../scaling/scale';
import { formatQuantity } from '../units/format';

/** Everything about a recipe that is versioned — no photos, rating or favourite. */
export type RecipeContent = Omit<RecipeInput, 'rating' | 'isFavorite'>;

export interface ChangeLine {
  type: 'add' | 'change' | 'remove';
  label: string;
  before?: string;
  after?: string;
}

/** What the cook gets to see before anything is saved. */
export interface Proposal {
  changes: RecipeChanges;
  lines: ChangeLine[];
  warnings: string[];
  /** Fingerprint of the state the changes refer to. */
  version: string;
}

/** The fields a step operation actually sets. */
function stepPatch(op: Extract<RecipeChanges['steps'][number], { action: 'change' }>) {
  return Object.fromEntries(
    Object.entries(op).filter(([key, v]) => key !== 'action' && key !== 'number' && v !== undefined),
  );
}

export function recipeToContent(recipe: Recipe): RecipeContent {
  const positions = new Map(recipe.ingredients.map((ing, i) => [ing.id, i]));
  const n = recipe.nutrition;
  return {
    title: recipe.title,
    subtitle: recipe.subtitle,
    description: recipe.description,
    baseServings: recipe.baseServings,
    servingUnit: recipe.servingUnit,
    yieldNote: recipe.yieldNote,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    restMinutes: recipe.restMinutes,
    difficulty: recipe.difficulty,
    precisionMode: recipe.precisionMode,
    sourceType: recipe.sourceType,
    sourceTitle: recipe.sourceTitle,
    sourceAuthor: recipe.sourceAuthor,
    sourceUrl: recipe.sourceUrl,
    sourcePage: recipe.sourcePage,
    ingredients: recipe.ingredients.map((i) => ({
      groupLabel: i.groupLabel,
      name: i.name,
      preparation: i.preparation,
      note: i.note,
      rawText: i.rawText,
      quantity: i.quantity,
      scaling: i.scaling,
      rounding: i.rounding,
      category: i.category,
      optional: i.optional,
      excludeFromShoppingList: i.excludeFromShoppingList,
    })),
    steps: recipe.steps.map((s) => ({
      groupLabel: s.groupLabel,
      text: s.text,
      durationMinutes: s.durationMinutes,
      temperatureC: s.temperatureC,
      temperatureMode: s.temperatureMode,
      ingredientIndices: (s.ingredientRefs ?? [])
        .map((ref) => positions.get(ref.recipeIngredientId))
        .filter((i): i is number => i !== undefined)
        .sort((a, b) => a - b),
    })),
    tags: recipe.tags.map((t) => t.name).sort(),
    nutrition: n && { kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber },
    notes: recipe.notes,
  };
}

/**
 * The model's numbers are untrusted input: a wrong one must fail loudly instead
 * of quietly editing the neighbouring line.
 */
function validate(
  ops: ReadonlyArray<{ action: 'add' | 'change' | 'remove'; number: number }>,
  length: number,
  what: string,
) {
  const touched = new Set<number>();
  for (const op of ops) {
    const min = op.action === 'add' ? 0 : 1;
    if (op.number < min || op.number > length) throw new Error(`Unbekannte ${what}-Nummer: ${op.number}`);
    if (op.action === 'add') continue;
    if (touched.has(op.number)) throw new Error(`${what} ${op.number} wurde doppelt geändert.`);
    touched.add(op.number);
  }
}

/**
 * Rebuilds a list from per-position operations. `origin` is the 1-based number
 * an entry had before, so references can follow it to its new place.
 */
function rebuild<T, Op extends { action: 'add' | 'change' | 'remove'; number: number }>(
  items: readonly T[],
  ops: readonly Op[],
  change: (item: T, op: Extract<Op, { action: 'change' }>) => T,
  add: (op: Extract<Op, { action: 'add' }>) => T,
): Array<{ item: T; origin?: number; added?: Extract<Op, { action: 'add' }> }> {
  const out: Array<{ item: T; origin?: number; added?: Extract<Op, { action: 'add' }> }> = [];
  const addAfter = (n: number) => {
    for (const op of ops) {
      if (op.action === 'add' && op.number === n) {
        const added = op as Extract<Op, { action: 'add' }>;
        out.push({ item: add(added), added });
      }
    }
  };

  addAfter(0);
  items.forEach((item, i) => {
    const number = i + 1;
    const op = ops.find((o) => o.action !== 'add' && o.number === number);
    if (op?.action === 'change') {
      out.push({ item: change(item, op as Extract<Op, { action: 'change' }>), origin: number });
    } else if (!op) {
      out.push({ item, origin: number });
    }
    addAfter(number);
  });
  return out;
}

type Ingredient = RecipeContent['ingredients'][number];
type IngredientChange = Extract<RecipeChanges['ingredients'][number], { action: 'change' }>;

function changeIngredient(ing: Ingredient, op: IngredientChange): Ingredient {
  const replaced = op.name !== undefined && op.name !== ing.name;
  const quantity = op.quantity ?? ing.quantity;
  const preparation = op.preparation !== undefined ? op.preparation : ing.preparation;

  // A different ingredient must not inherit how the old one scaled; the service
  // derives those rules again from the new name.
  if (replaced) {
    return {
      ...(ing.groupLabel ? { groupLabel: ing.groupLabel } : {}),
      name: op.name!,
      ...(preparation ? { preparation } : {}),
      quantity,
      ...(ing.optional ? { optional: true } : {}),
    };
  }

  return {
    ...ing,
    quantity,
    ...(preparation !== undefined ? { preparation } : {}),
    // The original source line would contradict the new amount.
    ...(op.quantity && ing.rawText !== undefined ? { rawText: null } : {}),
  };
}

export function applyChanges(content: RecipeContent, changes: RecipeChanges): RecipeContent {
  validate(changes.ingredients, content.ingredients.length, 'Zutat');
  validate(changes.steps, content.steps.length, 'Schritt');

  const ingredients = rebuild(
    content.ingredients, changes.ingredients, changeIngredient, (op) => op.ingredient,
  );
  /** Old 1-based ingredient number -> new index. Removed ones are absent. */
  const moved = new Map<number, number>();
  ingredients.forEach((e, i) => { if (e.origin) moved.set(e.origin, i); });
  const follow = (numbers: readonly number[]) =>
    numbers.map((n) => moved.get(n)).filter((i): i is number => i !== undefined);

  const steps = rebuild(
    content.steps,
    changes.steps,
    (step, op) => ({ ...step, ...stepPatch(op) }),
    (op) => ({ ...op.step, ingredientIndices: [] }),
  );

  return {
    ...content,
    ...changes.fields,
    ingredients: ingredients.map((e) => e.item),
    steps: steps.map((entry) => {
      const refs = entry.added
        ? follow(entry.added.ingredientNumbers)
        : follow((entry.item.ingredientIndices ?? []).map((i) => i + 1));
      // Newly added ingredients name the steps that use them.
      ingredients.forEach((ing, i) => {
        if (entry.origin && ing.added?.stepNumbers.includes(entry.origin)) refs.push(i);
      });
      return { ...entry.item, ingredientIndices: [...new Set(refs)] };
    }),
  };
}

const FIELD_LABELS = {
  title: 'Titel',
  description: 'Beschreibung',
  yieldNote: 'Ergiebigkeit',
  notes: 'Notizen',
  prepMinutes: 'Vorbereitung',
  cookMinutes: 'Kochzeit',
  restMinutes: 'Ruhezeit',
} as const;

const MODE_LABELS = { ober_unterhitze: 'Ober-/Unterhitze', umluft: 'Umluft', grill: 'Grill', herd: 'Herd' };

/** What the operations will do, phrased for the servings currently on screen. */
export function describeChanges(
  content: RecipeContent, changes: RecipeChanges, servings: number,
): ChangeLine[] {
  const factor = scalingFactor(content.baseServings, servings);
  const options = { precisionMode: content.precisionMode };
  const amount = (ing: Ingredient) => {
    const suggestion = suggestScalingPolicy(ing.name, 'unit' in ing.quantity ? ing.quantity.unit : null);
    const scaled = scaleQuantity(
      ing.quantity, factor,
      ing.scaling ?? suggestion.policy, ing.rounding ?? suggestion.rounding,
      options,
    ).scaled;
    const prep = ing.preparation ? `, ${ing.preparation}` : '';
    return `${formatQuantity(scaled)} ${ing.name}${prep}`.trim();
  };
  const step = (s: RecipeContent['steps'][number]) => {
    const extras = [
      s.durationMinutes ? `${s.durationMinutes} Min.` : null,
      s.temperatureC ? `${s.temperatureC} °C` : null,
      s.temperatureMode ? MODE_LABELS[s.temperatureMode] : null,
    ].filter(Boolean);
    return extras.length ? `${s.text} (${extras.join(', ')})` : s.text;
  };

  const lines: ChangeLine[] = [];
  for (const key of Object.keys(FIELD_LABELS) as Array<keyof typeof FIELD_LABELS>) {
    const value = changes.fields[key];
    if (value === undefined || value === content[key]) continue;
    const show = (v: string | number | null | undefined) =>
      v == null || v === '' ? '–' : typeof v === 'number' ? `${v} Min.` : v;
    lines.push({ type: 'change', label: FIELD_LABELS[key], before: show(content[key]), after: show(value) });
  }

  const after = applyChanges(content, changes);
  for (const op of changes.ingredients) {
    const old = content.ingredients[op.number - 1];
    if (op.action === 'add') lines.push({ type: 'add', label: 'Zutat', after: amount(op.ingredient) });
    else if (op.action === 'remove') lines.push({ type: 'remove', label: 'Zutat', before: amount(old!) });
    else lines.push({ type: 'change', label: 'Zutat', before: amount(old!), after: amount(changeIngredient(old!, op)) });
  }
  for (const op of changes.steps) {
    const old = content.steps[op.number - 1];
    if (op.action === 'add') {
      const index = after.steps.findIndex((s) => s.text === op.step.text);
      lines.push({ type: 'add', label: `Schritt ${index + 1}`, after: step(op.step) });
    } else if (op.action === 'remove') {
      lines.push({ type: 'remove', label: `Schritt ${op.number}`, before: step(old!) });
    } else {
      const next = { ...old!, ...stepPatch(op) };
      lines.push({ type: 'change', label: `Schritt ${op.number}`, before: step(old!), after: step(next) });
    }
  }
  return lines;
}
