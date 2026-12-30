import type { Recipe } from './recipe';

const NOT_DINNER = ['bakning', 'efterrätt'];

/** Recept som bara är märkta som bakning eller efterrätt föreslås inte, om man inte själv har valt en sådan tagg. */
export function dinners(recipes: Recipe[], chosenTags: string[]): Recipe[] {
  const sweet = (t: string): boolean => NOT_DINNER.includes(t.toLocaleLowerCase('sv'));
  if (chosenTags.some(sweet)) return recipes;
  return recipes.filter((r) => !r.tags.length || !r.tags.every(sweet));
}

/** Förslagen i slumpad ordning, utan dem man redan sagt nej till. `luck` håller ordningen stabil när sidan ritas om. */
export function queue(recipes: Recipe[], passed: string[], luck: Map<string, number>, random = Math.random): Recipe[] {
  for (const r of recipes) if (!luck.has(r.id)) luck.set(r.id, random());
  return recipes.filter((r) => !passed.includes(r.id)).sort((a, b) => luck.get(a.id)! - luck.get(b.id)!);
}

/** Vad ett drag betyder: höger är ja, vänster är nej. Kort men snabb rörelse räknas också. */
export function swipe(dx: number, ms: number): 'yes' | 'no' | null {
  const far = Math.abs(dx) >= 90;
  const flick = Math.abs(dx) >= 35 && Math.abs(dx) / Math.max(ms, 1) >= 0.5;
  if (!far && !flick) return null;
  return dx > 0 ? 'yes' : 'no';
}

/** Dagens datum på den här enheten, t.ex. 2026-12-30. */
export const day = (d = new Date()): string =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
