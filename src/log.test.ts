import { expect, test } from 'vitest';
import { addDays, dayLabel, dishCounts, recent, tagCounts, week, weekLabel, type Meal } from './log';
import { emptyDraft, type Recipe } from './recipe';

const r = (id: string, title: string, ...tags: string[]): Recipe => ({ ...emptyDraft(), id, title, tags, updated_at: '' });
const m = (day: string, title: string, recipe_id: string | null = null): Meal => ({ id: day + title, day, title, recipe_id });

test('veckan börjar på måndag, även över årsskifte och sommartid', () => {
  expect(week('2026-12-30')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  expect(week('2027-01-03')[0]).toBe('2026-12-28');
  expect(new Set(week('2026-03-29')).size).toBe(7);
  expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
});
test('dagar och veckor får läsbara namn', () => {
  expect(dayLabel('2026-12-30', '2026-12-30')).toBe('Idag');
  expect(dayLabel('2026-12-29', '2026-12-30')).toBe('Igår');
  expect(dayLabel('2026-12-28', '2026-12-30')).toBe('Måndag 28 december');
  expect(weekLabel(week('2026-12-30'), '2026-12-30')).toBe('Den här veckan');
  expect(weekLabel(week('2026-12-23'), '2026-12-30')).toBe('Förra veckan');
  expect(weekLabel(week('2025-12-10'), '2026-12-30')).toContain('2025');
});
test('samma rätt räknas ihop, även fri text och omdöpta recept', () => {
  const recipes = [r('lax', 'Citronlax', 'Fisk', 'Vardag'), r('p', 'Pasta', 'Vardag')];
  const meals = [m('2026-12-01', 'Lax med citron', 'lax'), m('2026-12-02', 'citronlax'), m('2026-12-03', 'Pizza'), m('2026-12-04', 'pizza '),
    m('2026-12-05', 'Pizza'), m('2026-12-06', 'Pasta', 'p'), m('2026-12-07', 'Borttagen', 'finns-ej')];
  expect(dishCounts(meals, recipes).map((c) => [c.label, c.count])).toEqual([['Pizza', 3], ['Citronlax', 2], ['Borttagen', 1], ['Pasta', 1]]);
  expect(tagCounts(meals, recipes).map((c) => [c.label, c.count])).toEqual([['Vardag', 3], ['Fisk', 2]]);
});
test('perioden räknar med idag men inte dagen före', () => {
  const meals = [m('2026-12-30', 'a'), m('2026-12-01', 'b'), m('2026-11-30', 'c')];
  expect(recent(meals, 30, '2026-12-30').map((x) => x.title)).toEqual(['a', 'b']);
  expect(recent(meals, 0, '2026-12-30')).toHaveLength(3);
});
