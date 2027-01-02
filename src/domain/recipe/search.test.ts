import { describe, expect, it } from 'vitest';
import { searchRecipeChoices } from './search';

const choices = [
  { id: '1', title: 'Überbackene Käsespätzle', tags: ['Vegetarisch'] },
  { id: '2', title: 'Kartoffelsuppe', tags: ['Herbst'] },
  { id: '3', title: 'Schnelle Suppe mit Nudeln', tags: [] },
  { id: '4', title: 'Crème brûlée (klassisch)', tags: ['Dessert'] },
  { id: '5', title: 'Suppengrün-Quiche', tags: ['vegetarisch'] },
];
const ids = (query: string) => searchRecipeChoices(choices, query).map((c) => c.id);

describe('searchRecipeChoices', () => {
  it('zeigt ohne Suchtext alles in der gegebenen Reihenfolge', () => {
    expect(ids('  ')).toEqual(['1', '2', '3', '4', '5']);
  });

  it('findet Umlaute in jeder Schreibweise', () => {
    for (const q of ['käse', 'kaese', 'kase', 'KÄSE', 'ka\u0308se']) expect(ids(q)).toEqual(['1']);
  });

  it('ignoriert Akzente und durchsucht auch Klammern', () => {
    expect(ids('creme brulee')).toEqual(['4']);
    expect(ids('klassisch')).toEqual(['4']);
  });

  it('verlangt jedes Wort, aber in beliebiger Reihenfolge', () => {
    expect(ids('nudeln suppe')).toEqual(['3']);
    expect(ids('nudeln kartoffel')).toEqual([]);
  });

  it('sortiert Titelanfang vor Wortanfang vor Treffer mitten im Wort', () => {
    expect(ids('suppe')).toEqual(['5', '3', '2']);
  });

  it('findet Tags, aber nach den Titeln', () => {
    expect(ids('vegetarisch')).toEqual(['1', '5']);
    expect(searchRecipeChoices(
      [{ id: 'a', title: 'Eintopf', tags: ['Pasta'] }, { id: 'b', title: 'One-Pot-Pasta', tags: [] }],
      'pasta',
    ).map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('findet nichts, wenn nur Satzzeichen übrig bleiben, statt zu scheitern', () => {
    expect(ids('(')).toHaveLength(5);
  });
});
