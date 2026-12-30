import { markHeadings } from './headings';

export interface Recipe {
  id: string;
  title: string;
  description: string;
  servings: string;
  time: string;
  ingredients: string[];
  steps: string[];
  notes: string;
  source_url: string;
  image: string;
  tags: string[];
  updated_at: string;
}
export type Draft = Omit<Recipe, 'id' | 'updated_at'>;

export const emptyDraft = (): Draft => ({
  title: '', description: '', servings: '', time: '', ingredients: [], steps: [], notes: '', source_url: '', image: '', tags: [],
});

export const lines = (text: string): string[] => text.split('\n').map((l) => l.trim()).filter(Boolean);

/** Tillåter bara http(s), så att t.ex. javascript:-länkar aldrig hamnar i sidan. */
export function safeUrl(value: string): string {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

/** Alla sökord måste finnas någonstans i titel, beskrivning, taggar, ingredienser eller anteckningar. */
export function search(recipes: Recipe[], query: string): Recipe[] {
  const words = query.toLocaleLowerCase('sv').split(/\s+/).filter(Boolean);
  return recipes
    .filter((r) => {
      const text = [r.title, r.description, r.notes, ...r.tags, ...r.ingredients].join('\n').toLocaleLowerCase('sv');
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'sv'));
}

// ---------- Tolkning av JSON-LD (schema.org/Recipe) ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aring: 'å', auml: 'ä', ouml: 'ö', Aring: 'Å', Auml: 'Ä',
  Ouml: 'Ö', eacute: 'é', egrave: 'è', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '—',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…',
};
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e] ?? all;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** HTML → ren text. Styckebrytningar blir radbrytningar. */
function plain(v: unknown): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  const text = decode(String(v)).replace(/<(br|\/p|\/li|\/div)\b[^>]*>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, '');
  return decode(text).replace(/[^\S\n]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
}
const oneLine = (v: unknown): string => plain(v).replace(/\n/g, ' ');

function findRecipe(node: unknown, depth = 0): Obj | null {
  if (depth > 8) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findRecipe(n, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (!isObj(node)) return null;
  if (list(node['@type']).some((t) => typeof t === 'string' && /(^|[/:])Recipe$/.test(t))) return node;
  return findRecipe(Object.values(node).filter((v) => typeof v === 'object'), depth + 1);
}

function steps(v: unknown): string[] {
  return list(v).flatMap((s): string[] => {
    if (!isObj(s)) return lines(plain(s));
    if (s.itemListElement !== undefined) {
      const name = oneLine(s.name).replace(/:$/, '');
      const inner = steps(s.itemListElement);
      return name && inner.length ? [`${name}:`, ...inner] : inner;
    }
    return lines(plain(s.text ?? s.name));
  });
}

export function duration(v: unknown): string {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i.exec(typeof v === 'string' ? v.trim() : '');
  if (!m) return '';
  const total = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  const h = Math.floor(total / 60), min = total % 60;
  return [h ? `${h} tim` : '', min ? `${min} min` : ''].filter(Boolean).join(' ');
}

function image(v: unknown): string {
  for (const i of list(v)) {
    const url = safeUrl(String(isObj(i) ? i.url ?? i.contentUrl ?? '' : i));
    if (url) return url;
  }
  return '';
}

export function parseBlocks(blocks: string[], url: string): Draft | null {
  for (const block of blocks) {
    let data: unknown;
    try {
      // En del sajter har råa radbrytningar inuti texterna, vilket inte är giltig JSON
      data = JSON.parse(block.replace(/[\u0000-\u001f]+/g, ' '));
    } catch {
      continue;
    }
    const r = findRecipe(data);
    if (!r) continue;
    const yields = list(r.recipeYield).map(oneLine).filter(Boolean);
    return markHeadings({
      title: oneLine(r.name).slice(0, 200),
      description: oneLine(r.description),
      servings: yields.find((y) => /\D/.test(y)) ?? (yields[0] ? `${yields[0]} portioner` : ''),
      time: duration(r.totalTime) || duration(r.cookTime) || duration(r.prepTime),
      ingredients: list(r.recipeIngredient ?? r.ingredients).map(oneLine).filter(Boolean),
      steps: steps(r.recipeInstructions),
      notes: '',
      source_url: safeUrl(url),
      image: image(r.image),
      tags: [],
    });
  }
  return null;
}
