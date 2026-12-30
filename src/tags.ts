import type { Recipe } from './recipe';

export const SUGGESTED_TAGS = ['Vardag', 'Vegetariskt', 'Fest', 'Bakning', 'Efterrätt', 'Kyckling', 'Fisk', 'Pasta'];
const key = (t: string): string => t.toLocaleLowerCase('sv');

/** Delar upp kommaseparerad text, tar bort dubbletter och återanvänder stavningen på taggar som redan finns. */
export function parseTags(text: string, known: string[] = []): string[] {
  const spelling = new Map([...SUGGESTED_TAGS, ...known].map((t) => [key(t), t]));
  const out = new Map<string, string>();
  for (const part of text.split(/[,\n]/)) {
    const t = part.replace(/^[\s#]+/, '').replace(/\s+/g, ' ').trim().slice(0, 30).trim();
    if (t && !out.has(key(t))) out.set(key(t), spelling.get(key(t)) ?? t[0].toLocaleUpperCase('sv') + t.slice(1));
  }
  return [...out.values()].slice(0, 20);
}

/** Alla taggar som används, i bokstavsordning. */
export function usedTags(recipes: Recipe[]): string[] {
  const all = new Map<string, string>();
  for (const t of recipes.flatMap((r) => r.tags)) if (!all.has(key(t))) all.set(key(t), t);
  return [...all.values()].sort((a, b) => a.localeCompare(b, 'sv'));
}

/** Tiden i minuter ur fri text. "30-40 min" räknas som 40. Null om det inte går att tolka. */
export function minutes(time: string): number | null {
  const num = (s?: string): number => Number((s ?? '0').replace(',', '.'));
  const h = /(\d+(?:[.,]\d+)?)\s*(?:h|tim)/i.exec(time)?.[1];
  const m = /(\d+)\s*m(?:in|\b)/i.exec(time)?.[1] ?? /^\s*(\d+)\s*$/.exec(time)?.[1];
  const total = num(h) * 60 + num(m);
  return total > 0 ? total : null;
}

export interface Filter { favorites: boolean; quick: boolean; tags: string[] }

/** Recepten måste uppfylla alla valda filter. */
export function applyFilter(recipes: Recipe[], f: Filter, favorites: Set<string>): Recipe[] {
  const wanted = f.tags.map(key);
  return recipes.filter((r) => {
    if (f.favorites && !favorites.has(r.id)) return false;
    if (f.quick && (minutes(r.time) ?? Infinity) > 30) return false;
    const have = new Set(r.tags.map(key));
    return wanted.every((t) => have.has(t));
  });
}
