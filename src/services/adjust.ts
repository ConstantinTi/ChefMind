import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { recipeRevisions, recipes } from '@/db/schema';
import type { AdjustRequest, ApplyAdjustment } from '@/contracts/adjust';
import {
  applyChanges, describeChanges, recipeToContent, type Proposal, type RecipeContent,
} from '@/domain/recipe/adjust';
import type { Recipe } from '@/domain/recipe/types';
import { getAiProvider } from '@/lib/ai/provider';
import { toRecipeChanges } from '@/lib/ai/schemas';
import { getRecipe, updateRecipe } from './recipes';

function fingerprint(content: RecipeContent): string {
  return createHash('sha1').update(JSON.stringify(content)).digest('hex');
}

async function load(id: string): Promise<Recipe> {
  const recipe = await getRecipe(id);
  if (!recipe) throw new Error('Rezept nicht gefunden.');
  return recipe;
}

function renderRequest(content: RecipeContent, instruction: string, servings: number): string {
  const amount = (q: RecipeContent['ingredients'][number]['quantity']) => {
    if (q.kind === 'toTaste') return 'nach Geschmack';
    if (q.kind === 'unquantified') return '';
    const value = q.kind === 'range' ? `${q.min}-${q.max}` : `${q.amount}`;
    return `${value} ${q.unit ?? 'Stück'}`;
  };
  return [
    `Titel: ${content.title}`,
    `Beschreibung: ${content.description ?? ''}`,
    `Basis-Portionen: ${content.baseServings}`,
    `Eingestellte Portionen: ${servings}`,
    `Zeiten in Minuten: Vorbereitung ${content.prepMinutes ?? 0}, Kochen ${content.cookMinutes ?? 0}, Ruhen ${content.restMinutes ?? 0}`,
    `Ergiebigkeit: ${content.yieldNote ?? ''}`,
    `Notizen: ${content.notes ?? ''}`,
    'Zutaten:',
    ...content.ingredients.map((i, n) =>
      `${n + 1}. ${amount(i.quantity)} ${i.name}${i.preparation ? `, ${i.preparation}` : ''}`),
    'Schritte:',
    ...content.steps.map((s, n) => `${n + 1}. ${s.text}`),
    '',
    `Wunsch des Kochs: ${instruction}`,
  ].join('\n');
}

/** Asks the model and describes the result. Nothing is written. */
export async function proposeAdjustment({ recipeId, instruction, servings }: AdjustRequest): Promise<Proposal> {
  const content = recipeToContent(await load(recipeId));
  const provider = await getAiProvider();
  const answer = await provider.adjustRecipe(renderRequest(content, instruction, servings));
  const changes = toRecipeChanges(answer);
  return {
    changes,
    // Applies the changes on the way, so invalid numbers fail here already.
    lines: describeChanges(content, changes, servings),
    warnings: answer.warnings,
    version: fingerprint(content),
  };
}

export async function applyAdjustment({ recipeId, instruction, version, changes }: ApplyAdjustment) {
  const content = recipeToContent(await load(recipeId));
  if (fingerprint(content) !== version) {
    throw new Error('Das Rezept wurde inzwischen geändert. Bitte die Anpassung neu erzeugen.');
  }
  // Nutrition is left out so an AI estimate is not relabelled as hand-entered.
  const patch = applyChanges(content, changes);
  delete (patch as Partial<RecipeContent>).nutrition;
  return updateRecipe({ id: recipeId, patch }, { trigger: 'adjust', instruction });
}

/** Writes an old state back — as a new entry, so nothing in between is lost. */
export async function restoreRevision(recipeId: string, revisionId: string) {
  const [revision] = await db.select().from(recipeRevisions)
    .where(and(eq(recipeRevisions.id, revisionId), eq(recipeRevisions.recipeId, recipeId)))
    .limit(1);
  if (!revision) throw new Error('Diesen Stand gibt es nicht.');

  const restored = await updateRecipe(
    { id: recipeId, patch: revision.content },
    { trigger: 'restore' },
  );
  await db.update(recipes).set({ nutritionSource: revision.nutritionSource })
    .where(eq(recipes.id, recipeId));
  return restored;
}
