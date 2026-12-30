import { expect, it } from 'vitest';
import { baseServings, scaleIngredient, scaleServings, splitAmount } from './scale';

const cases: [string, number, string][] = [
  ['2 dl mjölk', 2, '4 dl mjölk'],
  ['500g köttfärs', 1.5, '750g köttfärs'],
  ['1 1/2 dl grädde', 2, '3 dl grädde'],
  ['1½ tsk salt', 0.5, '¾ tsk salt'],
  ['½ dl olja', 3, '1½ dl olja'],
  ['1,5 kg potatis', 2, '3 kg potatis'],
  ['1 kg potatis', 0.75, '0,75 kg potatis'],
  ['1 000 g mjöl', 0.5, '500 g mjöl'],
  ['2-3 vitlöksklyftor', 2, '4-6 vitlöksklyftor'],
  ['ca 2 msk smör', 0.5, 'ca 1 msk smör'],
  ['1 ägg', 0.5, '½ ägg'],
  ['1 dl ris', 4 / 3, '1⅓ dl ris'],
  ['1 burk tomater (400 g)', 2, '2 burk tomater (400 g)'],
  ['2 burkar à 400 g', 2, '4 burkar à 400 g'],
  ['4 x 150 g lax', 0.5, '2 x 150 g lax'],
  ['2 dl grädde 40%', 2, '4 dl grädde 40%'],
  ['40 % grädde, 2 dl', 2, '40 % grädde, 4 dl'],
  ['Smör, 50 g', 2, 'Smör, 100 g'],
  ['1 dl + 1 msk socker', 2, '2 dl + 2 msk socker'],
  ['Salt och peppar', 2, 'Salt och peppar'],
  ['Till såsen:', 2, 'Till såsen:'],
  ['3-kornsmjöl', 2, '3-kornsmjöl'],
  ['Mjölk (2 dl)', 2, 'Mjölk (2 dl)'],
];
for (const [line, factor, want] of cases) it(`${line} × ${factor.toFixed(2)}`, () => expect(scaleIngredient(line, factor)).toBe(want));

it('ändrar ingenting i originalstorlek', () => expect(scaleIngredient('0.333 dl  x', 1)).toBe('0.333 dl  x'));

it('portioner', () => {
  expect(baseServings('4-6 portioner')).toBe(4);
  expect(baseServings('Ger ca 24 bullar')).toBe(24);
  expect(baseServings('En plåt')).toBeNull();
  expect(baseServings('0')).toBeNull();
  expect(scaleServings('4-6 portioner', 2)).toBe('8-12 portioner');
  expect(scaleServings('4', 1.5)).toBe('6 portioner');
  expect(scaleServings('4 portioner', 0.25)).toBe('1 portion');
  expect(scaleServings('4 portioner', 2.75)).toBe('11 portioner');
  expect(scaleServings('ca 24 bullar', 0.5)).toBe('ca 12 bullar');
});

it('splitAmount', () => {
  const cases: [string, string, string][] = [['500 g nötfärs', '500 g', 'nötfärs'], ['1 gul lök (stor)', '1', 'gul lök (stor)'],
    ['ca 2-3 msk olja', 'ca 2-3 msk', 'olja'], ['3¾ dl mjöl', '3¾ dl', 'mjöl'], ['salt', '', 'salt'], ['4 x 150 g lax', '', '4 x 150 g lax'],
    ['1 dl + 1 msk socker', '', '1 dl + 1 msk socker'], ['3-kornsmjöl', '', '3-kornsmjöl'], ['2 stora ägg', '2', 'stora ägg'], ['500g färs', '500g', 'färs']];
  for (const [line, a, b] of cases) expect(splitAmount(line), line).toEqual([a, b]);
});
