import { expect, test } from 'vitest';
import { addDays, ago, byMonth, dayLabel, dishCounts, picks, place, recent, tagCounts, type Meal } from './log';
import { emptyDraft, type Recipe } from './recipe';

const r = (id: string, title: string, ...tags: string[]): Recipe => ({ ...emptyDraft(), id, title, tags, updated_at: '' });
const m = (day: string, title: string, recipe_id: string | null = null): Meal => ({ id: day + title, day, title, recipe_id });

test('dagar räknas rätt över sommartid och får läsbara namn', () => {
  expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
  expect(dayLabel('2026-12-30', '2026-12-30')).toBe('Idag');
  expect(dayLabel('2026-12-29', '2026-12-30')).toBe('Igår');
  expect(dayLabel('2026-12-28', '2026-12-30')).toBe('Måndag 28 december');
});
test('hur länge sedan något åts', () => {
  const t = '2026-12-30';
  expect(['2026-12-30', '2026-12-29', '2026-12-17', '2026-12-16', '2026-11-01', '2025-12-31', '2025-12-30', '2024-12-01'].map((d) => ago(d, t))).toEqual(
    ['idag', 'igår', 'för 13 dagar sedan', 'för 2 veckor sedan', 'för 8 veckor sedan', 'för 11 månader sedan', 'för över ett år sedan', 'för över 2 år sedan']);
});
test('dagboken har senaste måltiden först, månad för månad', () => {
  const months = byMonth([m('2026-12-01', 'a'), m('2025-12-30', 'b'), m('2026-12-29', 'c'), m('2026-12-29', 'd')]);
  expect(months.map((x) => [x.label, x.meals.map((y) => y.title)])).toEqual([['december 2026', ['d', 'c', 'a']], ['december 2025', ['b']]]);
});
test('samma rätt räknas ihop, även fri text och omdöpta recept', () => {
  const recipes = [r('lax', 'Citronlax', 'Fisk', 'Vardag'), r('p', 'Pasta', 'Vardag')];
  const meals = [m('2026-12-01', 'Lax med citron', 'lax'), m('2026-12-02', 'citronlax'), m('2026-12-03', 'Pizza'), m('2026-12-04', 'pizza '),
    m('2026-12-05', 'Pizza'), m('2026-12-06', 'Pasta', 'p'), m('2026-12-07', 'Borttagen', 'finns-ej')];
  expect(dishCounts(meals, recipes).map((c) => [c.label, c.count])).toEqual([['Pizza', 3], ['Citronlax', 2], ['Borttagen', 1], ['Pasta', 1]]);
  expect(dishCounts(meals, recipes)[0].days).toEqual(['2026-12-05', '2026-12-04', '2026-12-03']);
  expect(tagCounts(meals, recipes).map((c) => [c.label, c.count])).toEqual([['Vardag', 3], ['Fisk', 2]]);
});
test('perioden räknar med idag men inte dagen före', () => {
  const meals = [m('2026-12-30', 'a'), m('2026-12-01', 'b'), m('2026-11-30', 'c')];
  expect(recent(meals, 30, '2026-12-30').map((x) => x.title)).toEqual(['a', 'b']);
  expect(recent(meals, 0, '2026-12-30')).toHaveLength(3);
});
test('snabbvalen börjar med dagens val och hoppar över det som redan är loggat', () => {
  const recipes = [r('a', 'Aa'), r('b', 'Bb'), r('c', 'Cc'), r('d', 'Dd')];
  const meals = [m('2026-12-30', 'Pizza'), m('2026-12-29', 'Bb', 'b'), m('2026-12-28', 'Bb', 'b'), m('2026-12-27', 'pizza')];
  expect(picks(meals, recipes, new Set(['d']), recipes[2], '2026-12-30')).toEqual(['Cc', 'Bb', 'Dd', 'Aa']);
  expect(picks(meals, recipes, new Set(), undefined, '2026-12-29', 2)).toEqual(['Pizza', 'Aa']);
});
test('tidslinjen går från första till sista dagen', () => {
  expect([place('2026-12-01', '2026-12-01', '2026-12-31'), place('2026-12-16', '2026-12-01', '2026-12-31'), place('2026-12-30', '2026-12-30', '2026-12-30')]).toEqual([0, 0.5, 1]);
});
