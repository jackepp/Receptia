import { describe, expect, it } from 'vitest';
import { checkUrl, extractJsonLd } from '../supabase/functions/import-recipe/index';
import { duration, emptyDraft, parseBlocks, safeUrl, search, type Recipe } from './recipe';

const parse = (o: unknown) => parseBlocks([JSON.stringify(o)], 'https://exempel.se/r');

describe('parseBlocks', () => {
  it('läser recept i @graph med sektioner, entiteter och HTML', () => {
    const r = parse({ '@graph': [{ '@type': 'WebPage' }, {
      '@type': ['Recipe'], name: 'K&ouml;ttbullar', recipeYield: ['4', '4 portioner'], totalTime: 'PT1H15M',
      image: [{ url: 'https://exempel.se/b.jpg' }], recipeIngredient: ['500 g  färs', '&frac12; dl mjölk'],
      recipeInstructions: [{ '@type': 'HowToSection', name: 'Smet', itemListElement: [{ '@type': 'HowToStep', text: '<p>Blanda.</p><p>Vila.</p>' }] }],
    }] });
    expect(r).toMatchObject({ title: 'Köttbullar', servings: '4 portioner', time: '1 tim 15 min', image: 'https://exempel.se/b.jpg',
      ingredients: ['500 g färs', '½ dl mjölk'], steps: ['Smet:', 'Blanda.', 'Vila.'] });
  });
  it('klarar instruktioner som en enda text och portioner som tal', () => {
    expect(parse([{ '@type': 'Recipe', name: 'Soppa', recipeYield: 2, recipeInstructions: 'Koka.\nServera.' }]))
      .toMatchObject({ servings: '2 portioner', steps: ['Koka.', 'Servera.'] });
  });
  it('hoppar över trasiga block och klarar råa radbrytningar', () => {
    expect(parseBlocks(['{fel', '{"@type":"Recipe","name":"A\nB"}'], '')?.title).toBe('A B');
  });
  it('ger null utan recept', () => expect(parse({ '@type': 'Article' })).toBeNull());
  it('släpper inte igenom farliga adresser', () => {
    expect(parse({ '@type': 'Recipe', name: 'x', image: 'javascript:alert(1)' })?.image).toBe('');
    expect(safeUrl('javascript:alert(1)')).toBe('');
  });
});

it('duration', () => {
  expect(duration('PT90M')).toBe('1 tim 30 min');
  expect(duration('P0DT0H30M')).toBe('30 min');
  expect(duration('snart')).toBe('');
});

it('search kräver alla ord och sorterar på svenska', () => {
  const mk = (title: string, ingredients: string[]): Recipe => ({ ...emptyDraft(), id: title, updated_at: '', title, ingredients });
  const all = [mk('Örtsås', ['grädde']), mk('Ärtsoppa', ['ärtor', 'timjan']), mk('Gratäng', ['Grädde', 'potatis'])];
  expect(search(all, '').map((r) => r.title)).toEqual(['Gratäng', 'Ärtsoppa', 'Örtsås']);
  expect(search(all, 'GRÄDDE pot').map((r) => r.title)).toEqual(['Gratäng']);
});

describe('hämtning', () => {
  it('stoppar interna adresser', () => {
    for (const u of ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'file:///c:/x', 'https://a.se:8080/', 'http://x.internal/', 'hej'])
      expect(() => checkUrl(u), u).toThrow();
    expect(checkUrl('https://www.ica.se/recept/').hostname).toBe('www.ica.se');
  });
  it('hittar JSON-LD', () => {
    expect(extractJsonLd('<script>1</script><script data-x type="application/ld+json">{"a":1}</script>')).toEqual(['{"a":1}']);
  });
});
