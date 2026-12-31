import { z } from 'zod';
import { PlanDinnersInput, PlanIdeaInput, SuggestWeekInput } from '@/contracts/planning';
import { initialServings } from '@/domain/recipe/derive';
import type { Recipe } from '@/domain/recipe/types';
import {
  freeDinnerDates, ideaCount, isDinner, placeDishes, rankDinners, withoutKnownTitles,
  type Dish, type IdeaDish, type PlannedDish,
} from '@/domain/planning/suggest';
import { getAiProvider, isAiConfigured } from '@/lib/ai/provider';
import { householdServings } from '@/lib/settings';
import { createRecipeFromIdea } from './import';
import { addDays, getMealPlan, plannedRecipes, setMealPlanEntry, startOfWeek, toIsoDate } from './mealplan';
import { getRecipe, listDinnerCandidates } from './recipes';

/** How long a dish stays off the menu after it was planned. */
const REPEAT_AFTER_DAYS = 14;
/** Extra ideas for swapping, and to survive titles the collection already has. */
const SPARE_IDEAS = 4;
const MAX_SPARE_RECIPES = 20;

export interface WeekSuggestionResult {
  weekStart: string;
  dishes: PlannedDish[];
  /** What "tauschen" draws from — own recipes first. */
  spares: Dish[];
  /** Why the suggestion looks thinner than expected, if it does. */
  notice: string | null;
}

export interface PlanResult {
  date: string;
  status: 'planned' | 'occupied' | 'failed';
  message: string | null;
}

/** Pure proposal: nothing is stored until planDinners/planIdea is called. */
export async function suggestWeek(args: z.infer<typeof SuggestWeekInput>): Promise<WeekSuggestionResult> {
  const weekStart = args.weekStart ?? startOfWeek();
  const [plan, recent, collection] = await Promise.all([
    getMealPlan({ weekStart }),
    plannedRecipes(addDays(weekStart, -REPEAT_AFTER_DAYS), addDays(weekStart, 6)),
    listDinnerCandidates(),
  ]);

  const free = freeDinnerDates(
    plan.days.map((d) => d.date),
    plan.days.filter((d) => d.entries.some((e) => e.slot === 'abend')).map((d) => d.date),
    toIsoDate(new Date()),
  );
  if (!free.length) return { weekStart, dishes: [], spares: [], notice: null };

  const recentIds = new Set(recent.map((r) => r.recipeId));
  const ranked = rankDinners(
    collection.filter((r) => isDinner(r) && !recentIds.has(r.id)), Math.random,
  );

  const useAi = args.includeIdeas && isAiConfigured();
  const wantedIdeas = useAi ? ideaCount(free.length, ranked.length) : 0;
  let ideas: IdeaDish[] = [];
  let aiFailed = false;
  if (wantedIdeas > 0) {
    try {
      const provider = await getAiProvider();
      ideas = withoutKnownTitles(
        await provider.suggestDishes({
          count: wantedIdeas + SPARE_IDEAS, month: monthName(weekStart), wishes: args.wishes || undefined,
        }),
        collection.map((r) => r.title),
      );
      aiFailed = ideas.length === 0;
    } catch (error) {
      // The collection still makes a week. Losing it over an outage at the
      // provider would turn an optional extra into a dependency.
      console.error('[chefmind] KI-Ideen für den Wochenplan fehlgeschlagen:', error);
      aiFailed = true;
    }
  }

  const usedIdeas = ideas.slice(0, wantedIdeas);
  const own = ranked.map((r): Dish & { kind: 'own' } => ({
    kind: 'own', recipeId: r.id, slug: r.slug, title: r.title, totalMinutes: r.totalMinutes,
  }));
  const ownCount = free.length - usedIdeas.length;
  const dishes = placeDishes(free, own.slice(0, ownCount), usedIdeas);

  return {
    weekStart,
    dishes,
    spares: [...own.slice(ownCount, ownCount + MAX_SPARE_RECIPES), ...ideas.slice(wantedIdeas)],
    notice: buildNotice(free.length - dishes.length, aiFailed),
  };
}

function buildNotice(openDays: number, aiFailed: boolean): string | null {
  const parts: string[] = [];
  if (aiFailed) parts.push('Die KI hat gerade keine neuen Ideen geliefert, der Vorschlag kommt nur aus deiner Sammlung.');
  if (openDays > 0) {
    parts.push(`${openDays === 1 ? '1 Abend bleibt' : `${openDays} Abende bleiben`} frei: `
      + 'Dafür gibt es kein passendes Rezept, das nicht erst kürzlich geplant war.');
  }
  return parts.join(' ') || null;
}

function monthName(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, 1).toLocaleDateString('de-DE', { month: 'long' });
}

export async function planDinners(args: z.infer<typeof PlanDinnersInput>): Promise<PlanResult[]> {
  const results: PlanResult[] = [];
  for (const { date, recipeId } of args.entries) {
    const recipe = await getRecipe(recipeId);
    results.push(recipe
      ? await planEvening(date, recipe)
      : { date, status: 'failed', message: 'Das Rezept gibt es nicht mehr.' });
  }
  return results;
}

/** One idea per call, so one failure never takes the others down with it. */
export async function planIdea(args: z.infer<typeof PlanIdeaInput>): Promise<PlanResult> {
  const { date, idea } = args;
  // Before the model call, not only after: writing a recipe costs money.
  if (await isEveningTaken(date)) return occupied(date);
  try {
    const recipe = await createRecipeFromIdea(idea, {
      servings: householdServings(), wishes: args.wishes || undefined,
    });
    const result = await planEvening(date, recipe);
    return result.status === 'occupied'
      ? { ...result, message: 'Der Abend ist inzwischen belegt. Das Rezept liegt in deiner Sammlung.' }
      : result;
  } catch (error) {
    console.error('[chefmind] KI-Rezept für den Wochenplan fehlgeschlagen:', error);
    return { date, status: 'failed', message: 'Die KI konnte das Rezept nicht schreiben.' };
  }
}

async function planEvening(date: string, recipe: Recipe): Promise<PlanResult> {
  if (await isEveningTaken(date)) return occupied(date);
  await setMealPlanEntry({
    date, slot: 'abend', recipeId: recipe.id, servings: initialServings(recipe, householdServings()),
  });
  return { date, status: 'planned', message: null };
}

async function isEveningTaken(date: string): Promise<boolean> {
  const plan = await getMealPlan({ weekStart: date });
  return plan.days[0]!.entries.some((e) => e.slot === 'abend');
}

function occupied(date: string): PlanResult {
  return { date, status: 'occupied', message: 'Der Abend ist inzwischen belegt und bleibt, wie er ist.' };
}
