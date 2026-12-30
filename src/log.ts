import type { Recipe } from './recipe';
import { day } from './today';

/** En rad i matloggen. `day` är t.ex. 2026-12-30. Utan `recipe_id` är det fri text. */
export interface Meal { id: string; day: string; title: string; recipe_id: string | null }
export interface Count { label: string; count: number; recipe?: Recipe }

const lower = (s: string): string => s.trim().toLocaleLowerCase('sv');
const date = (d: string): Date => {
  const [y, m, n] = d.split('-').map(Number);
  return new Date(y, m - 1, n);
};

export function addDays(d: string, n: number): string {
  const x = date(d);
  x.setDate(x.getDate() + n);
  return day(x);
}
/** Dagarna i veckan (måndag–söndag) som `d` ligger i. */
export function week(d: string): string[] {
  const monday = addDays(d, -((date(d).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
export function dayLabel(d: string, today: string): string {
  if (d === today) return 'Idag';
  if (d === addDays(today, -1)) return 'Igår';
  const text = date(d).toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' });
  return text[0].toUpperCase() + text.slice(1);
}
export function weekLabel(days: string[], today: string): string {
  if (days.includes(today)) return 'Den här veckan';
  if (days.includes(addDays(today, -7))) return 'Förra veckan';
  const short = (d: string, year: boolean): string =>
    date(d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });
  return `${short(days[0], false)} – ${short(days[6], days[6].slice(0, 4) !== today.slice(0, 4))}`;
}

/** Receptet med exakt det namnet, så att en rätt som skrivs för hand ändå kopplas till sitt recept. */
export const findRecipe = (title: string, recipes: Recipe[]): Recipe | undefined => recipes.find((r) => lower(r.title) === lower(title));
/** Receptets nuvarande namn, eller det som skrevs om receptet är borttaget. */
export const mealRecipe = (m: Meal, recipes: Recipe[]): Recipe | undefined => recipes.find((r) => r.id === m.recipe_id);

/** Måltider de senaste `days` dagarna till och med idag. 0 betyder alla. */
export const recent = (meals: Meal[], days: number, today: string): Meal[] =>
  days ? meals.filter((m) => m.day <= today && m.day > addDays(today, -days)) : meals;

const ranked = (all: Map<string, Count>): Count[] => [...all.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'sv'));
function add(all: Map<string, Count>, key: string, label: string, recipe?: Recipe): void {
  const c = all.get(key);
  if (c) c.count++;
  else all.set(key, { label, count: 1, recipe });
}
export function dishCounts(meals: Meal[], recipes: Recipe[]): Count[] {
  const all = new Map<string, Count>();
  for (const m of meals) {
    const r = mealRecipe(m, recipes) ?? findRecipe(m.title, recipes);
    add(all, r?.id ?? lower(m.title), r?.title ?? m.title, r);
  }
  return ranked(all);
}
export function tagCounts(meals: Meal[], recipes: Recipe[]): Count[] {
  const all = new Map<string, Count>();
  for (const m of meals) for (const t of (mealRecipe(m, recipes) ?? findRecipe(m.title, recipes))?.tags ?? []) add(all, lower(t), t);
  return ranked(all);
}
