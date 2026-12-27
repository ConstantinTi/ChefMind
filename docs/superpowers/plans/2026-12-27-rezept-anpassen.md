# Rezept anpassen — Umsetzungsplan

**Spec:** docs/superpowers/specs/2026-12-27-rezept-anpassen-design.md
**Ausführung:** nativ in einer Session, danach Merge nach main (Deploy per Push).

1. `contracts/adjust.ts`, `domain/recipe/adjust.ts` (+ Tests zuerst):
   `recipeToContent`, `applyChanges`, `describeChanges`.
2. Tabelle `recipe_revisions` + Migration; `updateRecipe(args, meta)` schreibt
   die Historie; `services/revisions.ts` (+ Test gegen temporäre DB).
3. `AiProvider.adjustRecipe` (Anthropic, OpenRouter), Schema mit Sentinels.
4. `services/adjust.ts`, Server Actions, `AdjustRecipe` im `ServingsScaler`,
   Seite `/rezepte/[slug]/verlauf`.
5. typecheck, lint, test, build, Durchlauf in der laufenden App.

## Review Focus
- Ungültige oder doppelte Nummern vom Modell: ablehnen, nichts speichern.
- Rezept zwischen Vorschau und Übernehmen geändert: ablehnen.
- Entfernte Zutat: Schrittbezüge wandern mit, keine falsche Zuordnung.
- Favorit/Bewertung: kein Historieneintrag.
- Modell ändert nichts: verständliche Meldung statt leerer Vorschau.
