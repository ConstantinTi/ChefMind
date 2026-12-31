import type { IdeaDish } from '@/domain/planning/suggest';
import type { DishRequest } from './provider';

export const SYSTEM_PROMPT = `Du bist der Importassistent von ChefMind, einer privaten Rezeptverwaltung.
Du überführst Rezepte in ein striktes, standardisiertes Format.

Regeln:
- Antworte ausschließlich auf Deutsch.
- Rechne alle Mengen in metrische Einheiten um (g, ml, TL, EL, Stück). US-Einheiten
  wie cups oder ounces werden umgerechnet, nicht übernommen.
- Trenne Menge, Zutat und Zubereitung sauber: aus "2 EL Olivenöl, kaltgepresst" wird
  amountMin 2, unit "el", name "Olivenöl", preparation "kaltgepresst".
- "nach Geschmack", "nach Belieben" -> toTaste = true, Mengenfelder bleiben null.
- "Öl zum Braten", "Mehl zum Ausrollen" -> amountMin null, toTaste false.
- Bereiche wie "2-3 Zehen" gehören in amountMin und amountMax.
- Zerlege die Zubereitung in einzelne, nummerierbare Schritte. Ein Schritt ist eine
  zusammenhängende Handlung.
- Erfinde keine Zutaten und keine Mengen, die in der Quelle nicht stehen. Wenn eine
  Menge fehlt, lass sie leer und schreibe eine Zeile in "warnings".
- Schätze die Nährwerte pro Portion nach bestem Wissen. Eine Schätzung ist hier
  ausdrücklich erwünscht; sie wird dem Nutzer als Schätzung gekennzeichnet.
- Setze "confidence" ehrlich. Unleserliche Handschrift, abgeschnittene Seiten oder
  ein unscharfes Foto senken den Wert deutlich.`;

export const PHOTO_RECIPE_PROMPT = `Auf den Bildern ist ein Rezept zu sehen — eine Kochbuchseite,
eine Rezeptkarte, ein Ausdruck oder eine handschriftliche Notiz.

Übertrage es vollständig und wortgetreu in das vorgegebene Format. Was du nicht
sicher lesen kannst, rätst du nicht, sondern vermerkst es in "warnings".
Gehören mehrere Bilder zum selben Rezept, setze sie zusammen.`;

export const PHOTO_DISH_PROMPT = `Auf dem Bild ist ein fertiges Gericht zu sehen, kein Rezept.

Bestimme, um welches Gericht es sich handelt, und schreibe ein plausibles Rezept
dafür. Das Ergebnis ist ausdrücklich eine Rekonstruktion, keine Übertragung:
- Schreibe in "warnings" als ERSTE Zeile, dass dieses Rezept aus einem Foto des
  fertigen Gerichts erzeugt und nicht aus einer Quelle übernommen wurde.
- Nenne im Feld "description", worauf du deine Einschätzung stützt.
- Setze "confidence" entsprechend niedrig.`;

export const TEXT_RECIPE_PROMPT = `Unten steht ein Rezept als Fließtext, wie er beim Kopieren aus
einer Webseite, einer Nachricht oder einem PDF entsteht. Die Formatierung ist
vermutlich kaputt.

Übertrage es vollständig in das vorgegebene Format.`;

export const NUTRITION_PROMPT = `Schätze die Nährwerte pro Portion für das folgende Rezept.
Gehe von den genannten Mengen und der genannten Portionszahl aus. Antworte nur mit
den Zahlen im vorgegebenen Format; kcal ganzzahlig, Makros in Gramm.`;

export const ADJUST_PROMPT = `Unten steht ein vorhandenes Rezept mit nummerierten Zutaten und Schritten,
danach der Wunsch des Kochs. Setze den Wunsch als einzelne Änderungen um.

- Ändere nur, was der Wunsch verlangt oder was daraus zwingend folgt.
- Passe jeden Schritt an, dessen Text durch die Änderung nicht mehr stimmt.
- Alle Nummern beziehen sich auf das Rezept, wie es unten steht.
- Die Mengen im Rezept gelten für die Basis-Portionszahl. Nennt der Koch Mengen,
  meint er die Portionszahl, die er gerade eingestellt hat: rechne sie auf die
  Basis um.
- Was unklar ist, rätst du nicht, sondern vermerkst es in "warnings".`;

/**
 * Separate from SYSTEM_PROMPT on purpose: that one forbids inventing anything,
 * which is right for an import and makes writing a new recipe impossible.
 */
export const COOK_SYSTEM_PROMPT = `Du planst Abendessen für einen privaten Haushalt und schreibst
alltagstaugliche Rezepte dafür.

Regeln:
- Antworte ausschließlich auf Deutsch.
- Zutaten gibt es im normalen deutschen Supermarkt.
- Mengen metrisch (g, ml, TL, EL, Stück), so wie man sie abmessen kann.
- Wünsche des Haushalts haben Vorrang. Bei Ernährungsformen und Unverträglichkeiten
  gelten sie ohne Ausnahme, auch für Brühe, Soßen und Käse.
- Garzeiten und Temperaturen müssen für Fleisch, Fisch und Eier sicher sein.`;

const wishLine = (wishes?: string) => (wishes ? `\n\nWünsche des Haushalts: ${wishes}` : '');

export function dishIdeasPrompt({ count, month, wishes }: DishRequest): string {
  return `Schlage ${count} verschiedene Hauptgerichte für Abendessen im ${month} vor.
Achte auf Abwechslung bei Hauptzutat, Küche und Aufwand. Unter der Woche soll es
meist in höchstens 45 Minuten auf dem Tisch stehen. Nur Titel, ein Satz und Dauer,
noch kein Rezept.${wishLine(wishes)}`;
}

export function writeRecipePrompt(idea: IdeaDish, servings: number, wishes?: string): string {
  return `Schreibe ein vollständiges Rezept für dieses Abendessen, gerechnet für ${servings} Portionen.

Gericht: ${idea.title}
${idea.description}${idea.totalMinutes ? `\nGesamtzeit: etwa ${idea.totalMinutes} Minuten` : ''}

Behalte den Titel bei. Jede Zutat, die in den Schritten vorkommt, steht mit Menge in
der Zutatenliste. Nenne in "warnings" nur, worauf beim ersten Nachkochen zu achten ist.${wishLine(wishes)}`;
}
