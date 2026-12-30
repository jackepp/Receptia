import { expect, it } from 'vitest';
import { emptyDraft, search, type Recipe } from './recipe';
import { applyFilter, minutes, parseTags, usedTags } from './tags';

const mk = (id: string, tags: string[], time = ''): Recipe => ({ ...emptyDraft(), id, title: id, tags, time, updated_at: '' });

it('parseTags städar, tar bort dubbletter och behåller befintlig stavning', () => {
  expect(parseTags(' #vardag, VARDAG,, god  mat ,bbq', ['BBQ'])).toEqual(['Vardag', 'God mat', 'BBQ']);
  expect(parseTags(' , #')).toEqual([]);
});
it('minutes', () => {
  const cases: [string, number | null][] = [['30 min', 30], ['1 tim 15 min', 75], ['1,5 timme', 90], ['30-40 min', 40], ['ca 20 minuter', 20],
    ['2 h', 120], ['45', 45], ['', null], ['över natten', null], ['1 h 30 m', 90]];
  for (const [t, want] of cases) expect(minutes(t), t).toBe(want);
});
it('filter kombineras', () => {
  const all = [mk('a', ['Vardag', 'Fisk'], '20 min'), mk('b', ['vardag'], '1 tim'), mk('c', [])];
  const ids = (f: Partial<Parameters<typeof applyFilter>[1]>) =>
    applyFilter(all, { favorites: false, quick: false, tags: [], ...f }, new Set(['b', 'c'])).map((r) => r.id).join('');
  expect(ids({})).toBe('abc');
  expect(ids({ tags: ['Vardag'] })).toBe('ab');
  expect(ids({ tags: ['Vardag'], favorites: true })).toBe('b');
  expect(ids({ quick: true })).toBe('a');
  expect(ids({ tags: ['Vardag', 'Fisk'] })).toBe('a');
  expect(usedTags(all)).toEqual(['Fisk', 'Vardag']);
  expect(search(all, 'fisk').map((r) => r.id)).toEqual(['a']);
});
