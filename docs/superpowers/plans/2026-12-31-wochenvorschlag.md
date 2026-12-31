# Wochenvorschlag — Umsetzungsplan

**Ziel:** Ein Knopf im Wochenplan schlägt für freie Abende Gerichte vor.
**Spec:** [2026-12-31-wochenvorschlag-design.md](../specs/2026-12-31-wochenvorschlag-design.md)
**Ausführung:** direkt in der Sitzung, Test vor Code. Commits macht der Auftraggeber.

## Regeln

- `src/domain/**` ohne I/O, `src/services/**` ohne `next/*`.
- KI-Schemas ohne `.nullable()`; „fehlt“ ist `""` oder `0`.
- Actions **werfen nicht** bei erwartbaren Fehlern, sie liefern Status und Text:
  Next verschluckt Fehlermeldungen in Produktion.
- Eigene Rezepttitel gehen nicht an den KI-Anbieter.

## Worauf achten

1. Abend wird belegt, während die Vorschau offen ist → überspringen und melden.
2. KI liefert ein Gericht, das es schon gibt, oder zweimal dasselbe → aussortieren.
3. KI fällt beim Vorschlagen aus → Sammlung füllt, Hinweis erscheint.
4. Ein Rezept ohne Prüfhinweise → der Hinweis „erfunden“ muss trotzdem da sein
   (`rowToImportReview` blendet leere Listen aus).
5. Vergangene Tage der laufenden Woche → nie vorschlagen.

## Aufgaben

- [x] **1. Auswahl** — `src/domain/planning/suggest.ts` + Test
  - `isDinner(c)`, `freeDinnerDates(dates, taken, today)`,
    `ideaCount(free, candidates)` (1→0, 2→1, ab 3→2; Lücken füllen auf),
    `rankDinners(candidates, random)`, `placeDishes(dates, own, ideas)`,
    `withoutKnownTitles(ideas, titles)`
  - Typ `Dish` = eigenes Rezept oder Idee
- [x] **2. KI** — `provider.ts`, `schemas.ts`, `prompts.ts`, beide Adapter
  - `suggestDishes({ count, month, wishes })`, `writeRecipe(idea, { servings, wishes })`
  - `importMethod: 'ai-idea'`; `createRecipeFromIdea()` in `services/import.ts`
- [x] **3. Service** — `contracts/planning.ts`, `services/suggest-week.ts` + Test
  - `suggestWeek(args)`, `planDinners(args)`, `planIdea(args)`
  - Ergebnis je Tag: `planned` | `occupied` | `failed`, mit Text
- [x] **4. Oberfläche** — Actions, `components/WeekSuggestion.tsx`, `/plan`, Prüfhinweis
- [x] **5. MCP** — `suggest_meal_plan`, nur lesend; README und AGENTS.md
- [x] **6. Prüfung** — Tests, Lint, Typecheck, Build, Browser
