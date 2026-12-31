# Wochenvorschlag — Entwurf

Stand: 2026-12-31 · Status: wartet auf Freigabe

## Anlass

Rückmeldung eines Benutzers: „Kann man was machen, dass er einen Vorschlag für
einen Wochenplan mit Rezepten macht?“ Heute wird jeder Tag einzeln befüllt.

## Ziel

Ein Knopf im Wochenplan füllt die freien Abende mit einem Vorschlag, den man
ansieht, anpasst und übernimmt. Eigene Rezepte zuerst, KI-Ideen ergänzen.

**Nicht Teil davon:** Frühstück, Mittag und Snacks; Angebote aus Prospekten
(eigener Schritt danach); Ernährungsprofile; Nährwertziele.

**Darf nicht passieren:**
- Bereits Geplantes wird überschrieben oder verschoben.
- Ein KI-Rezept sieht aus wie ein erprobtes eigenes.
- Ein KI-Ausfall verhindert den Vorschlag aus der Sammlung.

## Bauwege

| Weg | Dafür | Dagegen |
|---|---|---|
| **A: Ideen zuerst (gewählt)** | Tauschen ist schnell und billig; Sammlung läuft ohne KI | Zutaten erst nach dem Übernehmen sichtbar |
| B: Gleich volle Rezepte | Vorschau vollständig | Lange Wartezeit, Kosten für Verworfenes |
| C: KI plant alles | Beste Abstimmung | Ohne Schlüssel gar nichts; Rezepttitel gehen an den Anbieter |

Vom Auftraggeber entschieden: Sammlung plus KI, Weg A. Alles Weitere unten ist
ein Vorschlag und mit der Freigabe angenommen.

## Ablauf

1. `/plan` zeigt „Woche vorschlagen“, sofern ab heute mindestens ein Abend frei
   ist. Optionales Feld „Wünsche für neue Ideen“, z. B. „vegetarisch, schnell“.
2. Die Vorschau zeigt je freiem Abend ein Gericht mit Herkunft („aus deiner
   Sammlung“ oder „neue Idee der KI“) und Dauer. Je Zeile: „tauschen“ und
   „weglassen“. Darunter „Verwerfen“ und „Übernehmen“.
3. Bis zum Übernehmen wird nichts gespeichert; die Vorschau lebt im Browser.
4. „Übernehmen“ trägt zuerst alle eigenen Rezepte ein. Danach wird jede Idee
   einzeln ausgeschrieben, gespeichert und eingeplant, mit Fortschritt je Zeile.
5. Scheitert eine Idee, bleibt alles andere stehen. Die Zeile zeigt den Grund und
   bietet „erneut versuchen“ an.

## Auswahl aus der Sammlung

Reine Funktion in `src/domain/planning/`, Zufall wird hineingereicht (testbar).

- **Kandidaten:** nicht archiviert, `servingUnit === 'portion'`, keines der
  Schlagworte Dessert, Nachtisch, Kuchen, Gebäck, Backen, Brot, Frühstück, Snack,
  Getränk, Beilage (ohne Groß-/Kleinschreibung). Ohne Schlagwort gilt ein Rezept
  als Abendessen.
- **Ausgeschlossen:** alles, was in den 14 Tagen vor der Woche oder in der Woche
  selbst schon geplant ist. Nie doppelt innerhalb eines Vorschlags.
- **Gewichtung:** Favoriten und gut bewertete Rezepte werden häufiger gezogen,
  Rezepte mit denselben Schlagworten wie bereits gezogene seltener.
- **Portionen:** `initialServings()` mit `CHEFMIND_DEFAULT_SERVINGS`.

## Mischung

- Ab drei freien Abenden bis zu zwei KI-Ideen, darunter höchstens eine.
- Reicht die Sammlung nicht, füllen weitere Ideen auf.
- Ohne KI-Schlüssel oder bei einem Fehler: nur Sammlung. Reicht sie nicht,
  bleiben Tage frei, und ein Satz sagt warum. Wiederholungen aus den 14 Tagen
  werden dann nicht heimlich eingesetzt.

## KI

- Zwei neue Methoden an `AiProvider`, für Anthropic und OpenRouter:
  `suggestDishes(anzahl, monat, wünsche)` und `writeRecipe(idee, portionen, wünsche)`.
- Eigener System-Prompt. Der bestehende verbietet ausdrücklich, Zutaten zu
  erfinden; das ist für Importe richtig und bleibt unverändert.
- Es werden einige Ideen mehr geholt als gebraucht: als Vorrat fürs Tauschen und
  um Titel auszusortieren, die es in der Sammlung schon gibt. Dieser Abgleich
  läuft lokal, eigene Rezepttitel gehen **nicht** an den Anbieter.
- Schemas wie bisher ohne `.nullable()` (Grenze von 16 Union-Parametern).
- Gespeichert mit `sourceType: 'ai'` und neuer `importMethod: 'ai-idea'`. Das
  Rezept zeigt damit den vorhandenen Prüfhinweis, Text: „von einer KI erfunden,
  noch nicht nachgekocht“. Die Spalte ist reiner Text, eine Migration entfällt.

## Schichten

- `src/domain/planning/` — Auswahl und Mischung, rein
- `src/contracts/planning.ts` — Ein- und Ausgaben
- `src/services/suggest-week.ts` — Datenbank, KI, Übernehmen
- `src/app/actions.ts` — dünne Actions, eine je Idee
- `src/components/WeekSuggestion.tsx` — Vorschau
- MCP: `suggest_meal_plan`, nur lesend, nur Sammlung plus Liste freier Abende.
  Neue Ideen liefert dort das aufrufende Modell selbst und nutzt die vorhandenen
  Werkzeuge `create_recipe` und `set_meal_plan_entry`.

Beim Übernehmen prüft der Service erneut, ob der Abend noch frei ist. Ein
inzwischen belegter Tag wird übersprungen und gemeldet.

## Prüfung

- Domain-Tests: Filter, 14-Tage-Regel, keine Doppelten, Mischung, zu kleine
  Sammlung.
- Service-Tests gegen eine temporäre Datenbank mit einer KI-Attrappe: Belegtes
  bleibt, KI-Fehler lässt die Sammlung stehen, KI-Rezept ist gekennzeichnet.
- Einmal im Browser durchgespielt, mit und ohne Schlüssel.

## Dem Umsetzenden überlassen

Genaue Gewichte, Wortlaut der Prompts und Aussehen der Vorschau im Rahmen der
vorhandenen Bausteine.
