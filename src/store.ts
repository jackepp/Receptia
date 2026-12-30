import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { parseChoice, type ThemeChoice } from './theme';
import type { Meal } from './log';
import { parseBlocks, safeUrl, type Draft, type Recipe } from './recipe';

/** `npm run dev`: ingen inloggning, allt sparas bara i den här webbläsaren. */
export const LOCAL_MODE = import.meta.env.DEV && import.meta.env.MODE !== 'db';
export const CONFIGURED = LOCAL_MODE || !!(SUPABASE_URL && SUPABASE_KEY);

export const sb = createClient(SUPABASE_URL || 'https://ej-konfigurerad.invalid', SUPABASE_KEY || 'saknas');
const LOCAL_KEY = 'receptia-local';
const BUCKET = 'recipe-images';

export interface Household { id: string; name: string; invite_code: string }

export async function getHousehold(): Promise<Household | null> {
  const { data, error } = await sb.from('households').select('id, name, invite_code').maybeSingle();
  if (error) throw error;
  return data;
}
export async function createHousehold(name: string): Promise<void> {
  const { error } = await sb.rpc('create_household', { household_name: name });
  if (error) throw error;
}
export async function joinHousehold(code: string): Promise<void> {
  const { error } = await sb.rpc('join_household', { code });
  if (error) throw error;
}

// Temat är personligt och sparas därför på kontot, inte i hushållet
export async function loadThemeChoice(): Promise<ThemeChoice> {
  const { data, error } = await sb.auth.getUser();
  if (error) throw error;
  return parseChoice(data.user.user_metadata.appearance);
}
export async function saveThemeChoice(appearance: ThemeChoice): Promise<void> {
  if (LOCAL_MODE) return;
  const { error } = await sb.auth.updateUser({ data: { appearance } });
  if (error) throw error;
}

const readLocal = (): Recipe[] =>
  (JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as Recipe[]).map((r) => ({ ...r, tags: r.tags ?? [] }));
const writeLocal = (r: Recipe[]): void => localStorage.setItem(LOCAL_KEY, JSON.stringify(r));

export async function loadRecipes(): Promise<Recipe[]> {
  if (LOCAL_MODE) return readLocal();
  const { data, error } = await sb.from('recipes')
    .select('id, title, description, servings, time, ingredients, steps, notes, source_url, image, tags, updated_at');
  if (error) throw error;
  return data;
}

// Favoriter är personliga: databasen lämnar bara ut den inloggades egna
const LOCAL_FAVORITES = 'receptia-favorites';
export async function loadFavorites(): Promise<Set<string>> {
  if (LOCAL_MODE) return new Set(JSON.parse(localStorage.getItem(LOCAL_FAVORITES) ?? '[]'));
  const { data, error } = await sb.from('recipe_favorites').select('recipe_id');
  if (error) throw error;
  return new Set(data.map((f) => f.recipe_id as string));
}
export async function setFavorite(id: string, on: boolean): Promise<void> {
  if (LOCAL_MODE) {
    const all = await loadFavorites();
    if (on) all.add(id);
    else all.delete(id);
    localStorage.setItem(LOCAL_FAVORITES, JSON.stringify([...all]));
    return;
  }
  const { error } = on
    ? await sb.from('recipe_favorites').insert({ recipe_id: id })
    : await sb.from('recipe_favorites').delete().eq('recipe_id', id);
  if (error && error.code !== '23505') throw error; // redan favorit, t.ex. från en annan enhet
}

// Matloggen delas av hushållet, precis som recepten
const LOCAL_MEALS = 'receptia-meals';
export async function loadMeals(): Promise<Meal[]> {
  if (LOCAL_MODE) return JSON.parse(localStorage.getItem(LOCAL_MEALS) ?? '[]');
  // Supabase lämnar högst 1000 rader åt gången
  const all: Meal[] = [];
  for (;;) {
    const { data, error } = await sb.from('meals').select('id, day, title, recipe_id')
      .order('day', { ascending: false }).order('id').range(all.length, all.length + 999);
    if (error) throw error;
    all.push(...data);
    if (data.length < 1000) return all;
  }
}
export async function addMeal(meal: Omit<Meal, 'id'>, household: Household | null): Promise<Meal> {
  const saved = { ...meal, id: crypto.randomUUID() };
  if (LOCAL_MODE) {
    localStorage.setItem(LOCAL_MEALS, JSON.stringify([...await loadMeals(), saved]));
    return saved;
  }
  if (!household) throw new Error('Inget hushåll valt.');
  const { error } = await sb.from('meals').insert({ ...saved, household_id: household.id });
  if (error) throw error;
  return saved;
}
export async function deleteMeal(id: string): Promise<void> {
  if (LOCAL_MODE) {
    localStorage.setItem(LOCAL_MEALS, JSON.stringify((await loadMeals()).filter((m) => m.id !== id)));
    return;
  }
  const { error } = await sb.from('meals').delete().eq('id', id);
  if (error) throw error;
}

const isStored = (image: string): boolean => !!image && !/^(https?|data):/.test(image);

/** Tar bort en uppladdad bild. Ett fel här får inte stoppa användaren: receptet är redan sparat. */
async function removeImage(image: string): Promise<void> {
  if (!isStored(image)) return;
  const { error } = await sb.storage.from(BUCKET).remove([image]);
  if (error) console.warn('Bilden kunde inte tas bort', error);
}

export async function saveRecipe(draft: Draft, old: Recipe | null, photo: Blob | null, household: Household | null): Promise<Recipe> {
  const recipe: Recipe = { ...draft, id: old?.id ?? crypto.randomUUID(), updated_at: new Date().toISOString() };
  if (LOCAL_MODE) {
    if (photo) recipe.image = await dataUrl(photo);
    writeLocal([...readLocal().filter((r) => r.id !== recipe.id), recipe]);
    return recipe;
  }
  if (!household) throw new Error('Inget hushåll valt.');
  if (photo) {
    recipe.image = `${household.id}/${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from(BUCKET).upload(recipe.image, photo, { contentType: 'image/jpeg' });
    if (error) throw error;
  }
  // Uppdatering av ett recept som någon annan hunnit ta bort ska ge fel, inte tyst försvinna
  const { error } = old
    ? await sb.from('recipes').update(recipe).eq('id', recipe.id).select('id').single()
    : await sb.from('recipes').insert({ ...recipe, household_id: household.id });
  if (error) {
    if (photo) await removeImage(recipe.image);
    throw error.code === 'PGRST116' ? new Error('Receptet har tagits bort av någon annan.') : error;
  }
  if (old && old.image !== recipe.image) await removeImage(old.image);
  return recipe;
}

export async function deleteRecipe(recipe: Recipe): Promise<void> {
  if (LOCAL_MODE) {
    writeLocal(readLocal().filter((r) => r.id !== recipe.id));
    return;
  }
  const { error } = await sb.from('recipes').delete().eq('id', recipe.id);
  if (error) throw error;
  await removeImage(recipe.image);
}

// Privata bilder visas med tidsbegränsade länkar
const signed = new Map<string, { url: string; expires: number }>();
export async function imageUrl(image: string): Promise<string> {
  if (!image) return '';
  if (image.startsWith('data:image/')) return image;
  if (!isStored(image)) return safeUrl(image);
  const hit = signed.get(image);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(image, 3600);
  if (error) return '';
  signed.set(image, { url: data.signedUrl, expires: Date.now() + 3000_000 });
  return data.signedUrl;
}

export async function importFromUrl(url: string): Promise<Draft> {
  let result: { url?: string; blocks?: string[]; error?: string };
  if (LOCAL_MODE) {
    const res = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    result = await res.json();
  } else {
    const { data, error } = await sb.functions.invoke('import-recipe', { body: { url } });
    if (error) throw new Error('Importen svarar inte. Är funktionen import-recipe publicerad i Supabase?');
    result = data;
  }
  if (result.error) throw new Error(result.error);
  const draft = parseBlocks(result.blocks ?? [], result.url ?? url);
  if (!draft) throw new Error('Hittade inget recept på sidan. Du kan skriva in det själv i stället.');
  return draft;
}

const dataUrl = (b: Blob): Promise<string> => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => fail(r.error);
  r.readAsDataURL(b);
});

/** Krymper fotot till högst 1200 px och gör om det till JPEG (tar även bort platsdata). */
export async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('Bilden kunde inte läsas.'); });
  const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('Bilden kunde inte sparas.'))), 'image/jpeg', 0.82));
}
