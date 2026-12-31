# Rezept in natürlicher Sprache anpassen — Entwurf

Stand: 2026-12-27

## Absicht

Ein Rezept soll mit den eigenen Optimierungen wachsen. Nach dem Kochen beschreibt
man in einem Freitextfeld, was man geändert hat; das LLM zieht Zutaten **und
Schritte** nach. Frühere Stände bleiben erhalten.

## Ziele

- Freitextfeld „Anpassen“ auf der Rezeptseite
- Vorschau der Änderungen, danach „Übernehmen“ oder „Verwerfen“
- Historie jeder inhaltlichen Änderung (Anpassen, Editor, MCP) mit Wiederherstellen

## Nicht-Ziele

- Kein Chat mit Rückfragen, keine Varianten nebeneinander
- Kein neues MCP-Werkzeug (`update_recipe` gibt es schon)
- Fotos, Favorit, Bewertung und Import-Hinweise werden nicht versioniert

**Gescheitert wäre es**, wenn sich etwas ändert, das nicht in der Vorschau stand,
oder ein früherer Stand verloren geht.

## Ansätze

| | Vorteil | Nachteil |
|---|---|---|
| **A: LLM liefert einzelne Änderungen** (gewählt) | Unberührtes bleibt exakt, Vorschau ergibt sich direkt | etwas mehr Code |
| B: LLM schreibt das ganze Rezept neu | schneller gebaut | stille Änderungen möglich, Vergleich mühsam |

## Ablauf

1. Text absenden. Das LLM bekommt das Rezept mit nummerierten Zutaten und
   Schritten.
2. Es antwortet schema-gebunden mit Änderungen: Zutat ändern, hinzufügen,
   entfernen; Schritt ändern, hinzufügen, entfernen; einzelne Kopffelder
   (z. B. Zeiten, Titel). Dazu optional ein Hinweis, was unklar blieb.
3. Eine reine Funktion in `src/domain/` wendet die Änderungen an. Sie ordnet die
   Zutatenbezüge der Schritte neu zu und weist ungültige Nummern ab.
4. Die Vorschau zeigt alt → neu. Gespeichert ist noch nichts.
5. „Übernehmen“ schickt die Änderungen zurück, zusammen mit dem Stand
   (`updatedAt`), auf dem sie beruhen. Wurde das Rezept inzwischen geändert,
   wird abgelehnt.

Unberührte Zutaten behalten Skalierung, Rundung, Kategorie und Notiz. Wird eine
Zutat durch eine andere ersetzt, werden diese neu hergeleitet. Ändert sich nur
die Menge, bleiben sie.

## Historie

- Neue Tabelle `recipe_revisions`: Rezept-ID, Zeitpunkt, Auslöser
  (Anpassen, Editor, MCP, Wiederherstellung), der eingegebene Text und der
  vollständige Inhalt als JSON.
- Geschrieben wird sie im Service (`updateRecipe`), damit kein Weg daran
  vorbeiführt. Nur bei tatsächlich geändertem Inhalt.
- Beim ersten Ändern eines bestehenden Rezepts wird auch der Ausgangsstand
  gesichert.
- Seite `/rezepte/[slug]/verlauf`: Liste der Stände, Ansicht, Wiederherstellen.
  Wiederherstellen legt einen neuen Eintrag an.
- Wird ein Rezept gelöscht, verschwindet seine Historie mit.

## Schichten

- `contracts/`: Zod-Schema der Änderungen
- `domain/`: Änderungen anwenden und beschreiben (Tests zuerst)
- `lib/ai/`: neue Methode in `AiProvider`, für Anthropic und OpenRouter
- `services/`: Vorschlag erzeugen, übernehmen, Historie
- `app/`, `components/`: Feld, Vorschau, Verlaufsseite

## Meine Festlegungen (bitte prüfen)

- **Mengen im Text** beziehen sich auf die Portionszahl, die gerade eingestellt
  ist. „4 Zehen Knoblauch“ bei 4 Portionen wird auf die Basis des Rezepts
  umgerechnet. Die Vorschau zeigt die Mengen für die eingestellte Portionszahl.
- **Nährwerte** bleiben stehen; die Vorschau weist darauf hin, dass sie nach
  Zutatenänderungen nicht mehr stimmen können.
- **Ohne KI-Schlüssel** wird das Feld nicht angezeigt. Verlauf funktioniert
  trotzdem.

## Dem Umsetzer überlassen

Aufbau des Prompts, genaue Form des Änderungs-Schemas, Gestaltung der
Komponenten.
