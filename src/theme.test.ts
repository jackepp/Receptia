import { expect, it } from 'vitest';
import { DEFAULT_CHOICE, parseChoice, THEMES } from './theme';

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

for (const [id, t] of Object.entries(THEMES)) {
  for (const mode of ['light', 'dark'] as const) {
    it(`${id} ${mode} är läsbart (WCAG AA)`, () => {
      const c = t[mode], danger = mode === 'dark' ? '#ff9d92' : '#b3261e';
      const pairs = [[c.text, c.bg], [c.text, c.surface], [c.text, c.soft], [c.muted, c.bg], [c.muted, c.surface], [c.muted, c.soft],
        [c.onAccent, c.accent], [danger, c.bg], [danger, c.soft]];
      for (const [a, b] of pairs) expect(contrast(a, b), `${a} på ${b}`).toBeGreaterThanOrEqual(4.5);
    });
  }
}

it('parseChoice faller tillbaka på standard', () => {
  expect(parseChoice(undefined)).toEqual(DEFAULT_CHOICE);
  expect(parseChoice({ theme: 'constructor', mode: 'x' })).toEqual(DEFAULT_CHOICE);
  expect(parseChoice({ theme: 'hallon', mode: 'dark' })).toEqual({ theme: 'hallon', mode: 'dark', images: true });
  expect(parseChoice({ images: false }).images).toBe(false);
  expect(parseChoice({ images: 'x' }).images).toBe(true);
});
