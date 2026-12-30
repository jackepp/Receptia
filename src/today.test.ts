import { expect, test } from 'vitest';
import { emptyDraft, type Recipe } from './recipe';
import { day, dinners, queue, swipe } from './today';

const r = (id: string, ...tags: string[]): Recipe => ({ ...emptyDraft(), id, title: id, tags, updated_at: '' });
const ids = (list: Recipe[]): string[] => list.map((x) => x.id);

test('bakning och efterrätt föreslås bara när man har valt det', () => {
  const all = [r('lax', 'Fisk'), r('kaka', 'Bakning', 'Efterrätt'), r('pannkakor', 'Vardag', 'Efterrätt'), r('utan')];
  expect(ids(dinners(all, []))).toEqual(['lax', 'pannkakor', 'utan']);
  expect(ids(dinners(all, ['Fisk']))).toEqual(['lax', 'pannkakor', 'utan']);
  expect(ids(dinners(all, ['Efterrätt']))).toContain('kaka');
});

test('kön är slumpad, stabil och hoppar över nej', () => {
  const luck = new Map<string, number>();
  const nums = [0.9, 0.1, 0.5];
  const all = [r('a'), r('b'), r('c')];
  expect(ids(queue(all, [], luck, () => nums.shift()!))).toEqual(['b', 'c', 'a']);
  expect(ids(queue(all, ['b'], luck))).toEqual(['c', 'a']);
  expect(queue(all, ['a', 'b', 'c'], luck)).toEqual([]);
});

test('höger är ja, vänster är nej, små rörelser räknas inte', () => {
  expect(swipe(120, 900)).toBe('yes');
  expect(swipe(-120, 900)).toBe('no');
  expect(swipe(50, 60)).toBe('yes');
  expect(swipe(-50, 60)).toBe('no');
  expect(swipe(50, 800)).toBeNull();
  expect(swipe(5, 1)).toBeNull();
});

test('datum utan tidszonsfel', () => {
  expect(day(new Date(2026, 0, 5, 0, 5))).toBe('2026-01-05');
});
