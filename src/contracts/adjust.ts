import { z } from 'zod';
import { IngredientInputSchema, QuantitySchema, StepInputSchema } from './common';

/**
 * A recipe change as a list of operations rather than a rewritten recipe.
 * Whatever is not named here stays byte for byte as it was.
 *
 * All numbers are 1-based positions in the recipe BEFORE the change. For "add",
 * the number is the position to insert after; 0 means at the start.
 */
const position = z.number().int().nonnegative();

export const IngredientChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('remove'), number: position }),
  z.object({
    action: z.literal('change'),
    number: position,
    name: z.string().min(1).max(200).optional(),
    preparation: z.string().max(200).nullable().optional(),
    quantity: QuantitySchema.optional(),
  }),
  z.object({
    action: z.literal('add'),
    number: position,
    ingredient: IngredientInputSchema,
    stepNumbers: z.array(position).default([]),
  }),
]);

export const StepChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('remove'), number: position }),
  z.object({
    action: z.literal('change'),
    number: position,
    text: StepInputSchema.shape.text.optional(),
    durationMinutes: StepInputSchema.shape.durationMinutes,
    temperatureC: StepInputSchema.shape.temperatureC,
    temperatureMode: StepInputSchema.shape.temperatureMode,
  }),
  z.object({
    action: z.literal('add'),
    number: position,
    step: StepInputSchema.omit({ ingredientIndices: true }),
    ingredientNumbers: z.array(position).default([]),
  }),
]);

export const RecipeChangesSchema = z.object({
  fields: z.object({
    title: z.string().min(1).max(200).optional(),
    description: z.string().max(4000).optional(),
    yieldNote: z.string().max(200).optional(),
    notes: z.string().max(8000).optional(),
    prepMinutes: z.number().int().positive().max(10_000).optional(),
    cookMinutes: z.number().int().positive().max(10_000).optional(),
    restMinutes: z.number().int().positive().max(100_000).optional(),
  }).default({}),
  ingredients: z.array(IngredientChangeSchema).default([]),
  steps: z.array(StepChangeSchema).default([]),
});

export const AdjustRequestSchema = z.object({
  recipeId: z.string().min(1),
  instruction: z.string().trim().min(3, 'Beschreibe kurz, was sich ändern soll.').max(2000),
  servings: z.number().positive().max(1000),
});

export const ApplyAdjustmentSchema = z.object({
  recipeId: z.string().min(1),
  instruction: z.string().max(2000),
  /** Fingerprint of the content the changes were computed against. */
  version: z.string().min(1),
  changes: RecipeChangesSchema,
});

export type RecipeChanges = z.infer<typeof RecipeChangesSchema>;
export type AdjustRequest = z.infer<typeof AdjustRequestSchema>;
export type ApplyAdjustment = z.infer<typeof ApplyAdjustmentSchema>;
