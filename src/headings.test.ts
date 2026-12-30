import { expect, it } from 'vitest';
import { markHeadings } from './headings';
const heads = (ingredients: string[], steps: string[] = []) => {
  const r = markHeadings({ ingredients, steps });
  return [r.ingredients.filter((s) => s.endsWith(':')), r.steps.filter((s) => s.endsWith(':'))];
};

it('hittar delar i ingredienser och steg', () => {
  expect(heads(['Köttfärssås', '1 gul lök', 'salt', 'svartpeppar, nymalen', 'Gratäng', '900 g potatis', 'smör (till formen)'],
    ['Köttfärssås', 'Sätt ugnen på 200 grader.', 'Skala löken.', 'Gratäng', 'Skär potatisen.', 'Varva allt.']))
    .toEqual([['Köttfärssås:', 'Gratäng:'], ['Köttfärssås:', 'Gratäng:']]);
});
it('känner igen vanliga rubriker utan annat stöd', () => {
  expect(heads(['400 g nudlar', 'Sås', '3 msk soja', 'Till servering', '4 ägg'])[0]).toEqual(['Sås:', 'Till servering:']);
});
it('gör inte om ingredienser med stor bokstav till rubriker', () => {
  expect(heads(['500 g färs', 'Salt', 'Peppar', '1 ägg'])[0]).toEqual([]);
  expect(heads(['500 g färs', 'Salt', '1 ägg'])[0]).toEqual([]);
  expect(heads(['1 ägg', 'salt', 'Persilja'])[0]).toEqual([]);
});
it('gör inte om korta steg till rubriker', () => {
  expect(heads([], ['Koka pasta', 'Stek bacon', 'Blanda allt'])[1]).toEqual([]);
  expect(heads([], ['Koka pastan.', 'Blanda allt.', 'Servera'])[1]).toEqual([]);
});
it('rör inte rubriker som redan är markerade', () => {
  const r = { ingredients: ['Sås:', '1 dl grädde'], steps: ['Sås:', 'Koka.'] };
  expect(markHeadings(r)).toEqual(r);
});
