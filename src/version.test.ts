import { expect, it } from 'vitest';
import { isNewer, versionLabel } from './version';

const shown = { commit: 'aaaaaaa', time: '2026-12-30T10:00:00Z' };
it('bara ett senare bygge räknas som nyare', () => {
  expect(isNewer({ commit: 'bbbbbbb', time: '2026-12-30T11:00:00Z' }, shown)).toBe(true);
  expect(isNewer({ commit: 'bbbbbbb', time: '2026-12-30T09:00:00Z' }, shown)).toBe(false);
  expect(isNewer({ commit: 'aaaaaaa', time: '2026-12-30T11:00:00Z' }, shown)).toBe(false);
});
it('visar datum, tid och kod', () => {
  expect(versionLabel(shown)).toMatch(/30 december 2026.*\d\d:\d\d \(aaaaaaa\)/);
});
