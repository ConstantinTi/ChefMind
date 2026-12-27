import { desc, eq } from 'drizzle-orm';
import { monotonicFactory } from 'ulid';
import { db } from '@/db/client';
import { recipeRevisions } from '@/db/schema';
import { recipeToContent, type RecipeContent } from '@/domain/recipe/adjust';
import type { Recipe } from '@/domain/recipe/types';

// Two rows written in the same millisecond still have to sort in order.
const nextId = monotonicFactory();

export interface RevisionOrigin {
  trigger: 'adjust' | 'editor' | 'mcp' | 'restore';
  instruction?: string;
}

export interface Revision {
  id: string;
  createdAt: Date;
  trigger: 'start' | RevisionOrigin['trigger'];
  instruction: string | null;
  content: RecipeContent;
  nutritionSource: 'ai' | 'manual' | null;
}

/**
 * Stores the state after a change — and, before the very first one, the state
 * the recipe started from. A save that changed no content leaves no trace.
 */
export async function recordRevision(before: Recipe, after: Recipe, origin: RevisionOrigin) {
  const previous = recipeToContent(before);
  const next = recipeToContent(after);
  if (JSON.stringify(previous) === JSON.stringify(next)) return;

  const [any] = await db.select({ id: recipeRevisions.id }).from(recipeRevisions)
    .where(eq(recipeRevisions.recipeId, after.id)).limit(1);
  if (!any) {
    await db.insert(recipeRevisions).values({
      id: nextId(),
      recipeId: after.id,
      trigger: 'start',
      createdAt: before.updatedAt,
      content: previous,
      nutritionSource: before.nutrition?.source ?? null,
    });
  }

  await db.insert(recipeRevisions).values({
    id: nextId(),
    recipeId: after.id,
    trigger: origin.trigger,
    instruction: origin.instruction ?? null,
    content: next,
    nutritionSource: after.nutrition?.source ?? null,
  });
}

/** Newest first. ULIDs break the tie between entries of the same second. */
export async function listRevisions(recipeId: string): Promise<Revision[]> {
  return db.select().from(recipeRevisions)
    .where(eq(recipeRevisions.recipeId, recipeId))
    .orderBy(desc(recipeRevisions.createdAt), desc(recipeRevisions.id));
}
