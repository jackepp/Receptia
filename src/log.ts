import type { Recipe } from './recipe';
import { day } from './today';

/** En rad i matloggen. `day` är t.ex. 2026-12-30. Utan `recipe_id` är det fri text. */
export interface Meal { id: string; day: string; title: string; recipe_id: string | null }
/** `days`: dagarna det åts, senaste först. */
export interface Count { label: string; count: number; days: string[]; recipe?: Recipe }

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

const ranked = (all: Map<string, Count>): Count[] => {
  for (const c of all.values()) c.days.sort().reverse();
  return [...all.values()].sort((a, b) => b.count - a.count || b.days[0].localeCompare(a.days[0]) || a.label.localeCompare(b.label, 'sv'));
};
function add(all: Map<string, Count>, key: string, label: string, on: string, recipe?: Recipe): void {
  const c = all.get(key) ?? { label, count: 0, days: [], recipe };
  c.count++;
  c.days.push(on);
  all.set(key, c);
}
export function dishCounts(meals: Meal[], recipes: Recipe[]): Count[] {
  const all = new Map<string, Count>();
  for (const m of meals) {
    const r = mealRecipe(m, recipes) ?? findRecipe(m.title, recipes);
    add(all, r?.id ?? lower(m.title), r?.title ?? m.title, m.day, r);
  }
  return ranked(all);
}
export function tagCounts(meals: Meal[], recipes: Recipe[]): Count[] {
  const all = new Map<string, Count>();
  for (const m of meals) for (const t of (mealRecipe(m, recipes) ?? findRecipe(m.title, recipes))?.tags ?? []) add(all, lower(t), t, m.day);
  return ranked(all);
}

/** Rätter att logga med ett tryck: dagens val, sedan det som äts oftast, favoriter och övriga recept. */
export function picks(meals: Meal[], recipes: Recipe[], favorites: Set<string>, chosen: Recipe | undefined, on: string, max = 6): string[] {
  const usual = dishCounts(meals, recipes).map((c) => c.label);
  const fav = recipes.filter((r) => favorites.has(r.id)).map((r) => r.title);
  const all = new Map<string, string>();
  for (const t of [...(chosen ? [chosen.title] : []), ...usual, ...fav, ...recipes.map((r) => r.title)]) if (!all.has(lower(t))) all.set(lower(t), t);
  for (const c of dishCounts(meals.filter((m) => m.day === on), recipes)) all.delete(lower(c.label));
  return [...all.values()].slice(0, max);
}
/** Var på tidslinjen en dag ligger, 0 = första dagen och 1 = sista. */
export function place(d: string, from: string, to: string): number {
  const span = date(to).getTime() - date(from).getTime();
  return span > 0 ? (date(d).getTime() - date(from).getTime()) / span : 1;
}
