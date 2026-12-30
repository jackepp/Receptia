import '@fontsource-variable/schibsted-grotesk';
import './style.css';
import { emptyDraft, lines, safeUrl, search, type Draft, type Recipe } from './recipe';
import { baseServings, scaleIngredient, scaleServings, splitAmount } from './scale';
import {
  CONFIGURED, createHousehold, deleteRecipe, getHousehold, imageUrl, importFromUrl, joinHousehold, loadFavorites, loadRecipes,
  loadThemeChoice, LOCAL_MODE, saveRecipe, saveThemeChoice, sb, setFavorite, shrink, type Household,
} from './store';
import { applyFilter, minutes, parseTags, SUGGESTED_TAGS, usedTags, type Filter } from './tags';
import { applyTheme, currentChoice, initTheme, isDark, MODES, THEMES, type Mode, type ThemeChoice } from './theme';

type Child = Node | string | null | false;
type Props = Record<string, unknown>;

/** Bygger element utan innerHTML, så att recepttext aldrig kan bli kod. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value') (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== false));
  return el;
}

const app = document.getElementById('app')!;
const toastEl = document.getElementById('toast')!;
let recipes: Recipe[] = [];
let household: Household | null = null;
let userId: string | null = null;
let favorites = new Set<string>();
let query = '';
let filter: Filter = { favorites: false, quick: false, tags: [] };
let imported: Draft | null = null;
let dirty = false;
let currentHash = location.hash;

let toastTimer = 0;
function toast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.className = 'show';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastEl.className = ''; }, 4500);
}
const errMsg = (e: unknown): string => (e as { message?: string })?.message || 'Något gick fel.';

/** Kör en åtgärd med knappen avstängd och visar eventuella fel. */
async function run(btn: HTMLButtonElement, busy: string, fn: () => Promise<void>): Promise<void> {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = busy;
  try {
    await fn();
  } catch (e) {
    console.error(e);
    toast(errMsg(e));
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}
const go = (hash: string): void => {
  if (location.hash === hash) render();
  else location.hash = hash;
};

function page(...children: Child[]): void {
  app.replaceChildren(
    h('header', {},
      h('a', { class: 'brand', href: '#/' }, 'Receptia'),
      h('nav', {},
        h('a', { class: 'btn ghost', href: '#/installningar' }, 'Inställningar'),
        h('a', { class: 'btn primary', href: '#/nytt' }, 'Nytt recept'))),
    h('main', {}, LOCAL_MODE && h('p', { class: 'notice' }, 'Testläge: recepten sparas bara i den här webbläsaren.'), ...children));
}
function center(...children: Child[]): void {
  app.replaceChildren(h('main', { class: 'center' }, h('h1', {}, 'Receptia'), ...children));
}
function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', {}, label), hint ? h('small', {}, hint) : null, input);
}
function picture(image: string, cls: string): HTMLElement {
  const box = h('div', { class: cls });
  if (image) {
    void imageUrl(image).then((src) => {
      if (!src) return;
      const img = h('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', () => img.remove());
      img.src = src;
      box.append(img);
    });
  }
  return box;
}

// ---------- Vyer ----------

function favoriteButton(r: Recipe, cls: string, onchange?: () => void): HTMLElement {
  const btn = h('button', { type: 'button', class: `btn fav ${cls}`, onclick: async () => {
    const on = !favorites.has(r.id);
    const set = (value: boolean): void => {
      if (value) favorites.add(r.id);
      else favorites.delete(r.id);
      draw();
    };
    set(on);
    btn.disabled = true;
    try {
      await setFavorite(r.id, on);
      onchange?.();
    } catch (e) {
      console.error(e);
      set(!on);
      toast('Favoriten kunde inte sparas. Försök igen.');
    } finally {
      btn.disabled = false;
    }
  } });
  const draw = (): void => {
    const on = favorites.has(r.id);
    btn.textContent = on ? '♥\uFE0E' : '♡\uFE0E';
    if (cls === 'labelled') btn.append(h('span', {}, 'Favorit'));
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', `Favorit: ${r.title}`);
  };
  draw();
  return btn;
}

function listView(): void {
  const grid = h('div', { class: 'grid' });
  const filters = h('div', { class: 'chips filters', role: 'group', 'aria-label': 'Filtrera recept' });
  const drawFilters = (): void => {
    const tags = usedTags(recipes);
    filter.tags = filter.tags.filter((t) => tags.includes(t)); // taggen kan ha försvunnit
    const chip = (label: string, on: boolean, toggle: () => void): HTMLElement =>
      h('button', { type: 'button', class: 'btn chip', 'aria-pressed': String(on), onclick: () => {
        const i = [...filters.children].findIndex((c) => c.contains(document.activeElement));
        toggle();
        drawFilters();
        draw();
        (filters.children[Math.min(i, filters.children.length - 1)] as HTMLElement | undefined)?.focus();
      } }, label);
    const chips: HTMLElement[] = [];
    if (recipes.length) chips.push(chip('♥\uFE0E Favoriter', filter.favorites, () => { filter.favorites = !filter.favorites; }));
    if (filter.quick || recipes.some((r) => (minutes(r.time) ?? Infinity) <= 30)) {
      chips.push(chip('Högst 30 min', filter.quick, () => { filter.quick = !filter.quick; }));
    }
    for (const t of tags) {
      const on = filter.tags.includes(t);
      chips.push(chip(t, on, () => { filter.tags = on ? filter.tags.filter((x) => x !== t) : [...filter.tags, t]; }));
    }
    if (filter.favorites || filter.quick || filter.tags.length) {
      const clear = chip('Rensa filter', false, () => { filter = { favorites: false, quick: false, tags: [] }; });
      clear.removeAttribute('aria-pressed');
      clear.classList.add('ghost');
      chips.push(clear);
    }
    filters.replaceChildren(...chips);
  };
  const draw = (): void => {
    const hits = search(applyFilter(recipes, filter, favorites), query);
    grid.replaceChildren(...hits.map((r) => h('div', { class: 'card-wrap' }, h('a', { class: 'card', href: `#/recept/${r.id}` },
      picture(r.image, r.image ? 'thumb' : 'thumb no-image'),
      h('div', { class: 'card-text' }, h('h2', {}, r.title),
        h('p', { class: 'muted' }, [r.time, r.servings].filter(Boolean).join(' · ')),
        r.tags.length ? h('p', { class: 'card-tags' }, r.tags.join(', ')) : null)),
      favoriteButton(r, 'on-card', () => { if (filter.favorites) draw(); }))));
    if (!hits.length) {
      grid.append(h('p', { class: 'empty' }, recipes.length
        ? 'Inga recept matchar din sökning och dina filter.'
        : 'Inga recept än. Lägg till det första med knappen Nytt recept.'));
    }
  };
  page(
    h('input', { type: 'search', class: 'search', placeholder: 'Sök på namn eller ingrediens', 'aria-label': 'Sök recept', value: query,
      oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; draw(); } }),
    filters, grid);
  drawFilters();
  draw();
}

/** Rader som slutar med kolon visas som mellanrubriker, t.ex. "Till såsen:". */
function sections(items: string[], tag: 'ul' | 'ol'): HTMLElement[] {
  const out: HTMLElement[] = [];
  let cur: HTMLElement | null = null;
  for (const item of items) {
    if (item.endsWith(':')) {
      out.push(h('h3', {}, item.slice(0, -1)));
      cur = null;
    } else {
      if (!cur) out.push(cur = h(tag, { role: 'list' }));
      const [amount, name] = tag === 'ul' ? splitAmount(item) : ['', item];
      cur.append(tag === 'ul' ? h('li', {}, h('span', { class: 'amount' }, amount), ' ', h('span', {}, name)) : h('li', {}, h('span', {}, name)));
    }
  }
  return out;
}

// Vald storlek per recept. Gäller tills appen stängs och ändrar aldrig det sparade receptet.
const factors = new Map<string, number>();

function portionPicker(r: Recipe, onchange: (factor: number) => void): HTMLElement {
  const base = baseServings(r.servings);
  const box = h('div', { class: 'portions', role: 'group', 'aria-label': 'Välj storlek' });
  const label = h('output', { 'aria-live': 'polite' });
  const step = (delta: number): void => {
    if (!base) return;
    const now = base * (factors.get(r.id) ?? 1);
    // Från t.ex. 4,5 går man till närmaste heltal åt rätt håll
    set(Math.max(1, delta > 0 ? Math.floor(now + 1e-6) + 1 : Math.ceil(now - 1e-6) - 1) / base);
  };
  const minus = h('button', { type: 'button', class: 'btn step', 'aria-label': 'Färre', onclick: () => step(-1) }, '−');
  const plus = h('button', { type: 'button', class: 'btn step', 'aria-label': 'Fler', onclick: () => step(1) }, '+');
  const sizes: [number, string][] = [[0.5, 'Halv'], [1, 'Original'], [2, 'Dubbel'], [3, 'Tredubbel']];
  const chips = sizes.map(([f, text]) => h('button', { type: 'button', class: 'btn chip', onclick: () => set(f) }, text));
  const set = (factor: number): void => {
    factors.set(r.id, factor);
    label.textContent = scaleServings(r.servings, factor);
    minus.disabled = !!base && base * factor <= 1;
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(Math.abs(sizes[i][0] - factor) < 1e-6)));
    onchange(factor);
  };
  if (base) box.append(h('div', { class: 'stepper' }, minus, label, plus));
  box.append(h('div', { class: 'chips' }, ...chips));
  set(factors.get(r.id) ?? 1);
  return box;
}

function recipeView(r: Recipe): void {
  const ingredients = h('div');
  const hint = h('p', { class: 'muted' }, 'Mängder som nämns i stegen gäller originalreceptet, och tiden kan behöva justeras.');
  const picker = portionPicker(r, (factor) => {
    ingredients.replaceChildren(...sections(r.ingredients.map((i) => scaleIngredient(i, factor)), 'ul'));
    hint.hidden = factor === 1;
  });
  const src = safeUrl(r.source_url);
  const del = h('button', { class: 'btn ghost danger', type: 'button', onclick: () => {
    if (!confirm(`Ta bort "${r.title}"? Det går inte att ångra.`)) return;
    void run(del, 'Tar bort…', async () => {
      await deleteRecipe(r);
      recipes = recipes.filter((x) => x.id !== r.id);
      toast('Receptet är borttaget');
      go('#/');
    });
  } }, 'Ta bort');
  page(h('article', {},
    h('div', { class: r.image ? 'intro with-image' : 'intro' }, r.image ? picture(r.image, 'hero') : null, h('div', { class: 'intro-text' },
    h('h1', {}, r.title),
    r.tags.length ? h('div', { class: 'chips' }, ...r.tags.map((t) => h('a', { class: 'btn chip', href: '#/', onclick: () => {
      query = '';
      filter = { favorites: false, quick: false, tags: usedTags(recipes).filter((u) => u.toLocaleLowerCase('sv') === t.toLocaleLowerCase('sv')) };
    } }, t))) : null,
    h('div', { class: 'facts' },
      r.time ? h('div', {}, h('span', { class: 'fact-label' }, 'Tid'), h('strong', {}, r.time)) : null,
      r.servings ? h('div', {}, h('span', { class: 'fact-label' }, 'Originalet'), h('strong', {}, scaleServings(r.servings, 1))) : null,
      favoriteButton(r, 'labelled')))),
    h('div', { class: 'cols' },
      h('section', { class: 'ingredients' }, h('h2', {}, 'Ingredienser'), r.ingredients.length ? picker : null, ingredients),
      h('section', { class: 'method' }, h('h2', {}, 'Gör så här'), hint, ...sections(r.steps, 'ol'))),
    r.notes ? h('section', { class: 'notes' }, h('h2', {}, 'Anteckningar'), h('p', { class: 'pre' }, r.notes)) : null,
    src ? h('p', {}, h('a', { href: src, target: '_blank', rel: 'noopener noreferrer' }, `Från ${new URL(src).hostname.replace(/^www\./, '')}`)) : null,
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: `#/redigera/${r.id}` }, 'Redigera'), del)));
}

function editView(old: Recipe | null): void {
  const start: Draft = old ?? imported ?? emptyDraft();
  let photo: Blob | null = null;
  let image = start.image;
  dirty = !old && !!imported;

  const text = (value: string, props: Props = {}) => h('input', { type: 'text', value, ...props });
  const area = (value: string, rows: number) => h('textarea', { rows, value });
  const title = text(start.title, { required: true, maxlength: 200 });
  const description = area(start.description, 2);
  const servings = text(start.servings, { placeholder: '4 portioner' });
  const time = text(start.time, { placeholder: '30 min' });
  const ingredients = area(start.ingredients.join('\n'), 9);
  const steps = area(start.steps.join('\n'), 9);
  const notes = area(start.notes, 3);
  const known = usedTags(recipes);
  const tags = text(start.tags.join(', '), { placeholder: 'Vardag, Fisk', autocomplete: 'off', oninput: () => drawTags() });
  const tagChips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Välj bland taggar' });
  const tagOptions = parseTags([...known, ...SUGGESTED_TAGS].join(','), known);
  const drawTags = (): void => {
    const now = parseTags(tags.value, known);
    tagButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(now.includes(tagOptions[i]))));
  };
  const tagButtons = tagOptions.map((t) => h('button', { type: 'button', class: 'btn chip', onclick: () => {
    const now = parseTags(tags.value, known);
    tags.value = (now.includes(t) ? now.filter((x) => x !== t) : [...now, t]).join(', ');
    dirty = true;
    drawTags();
  } }, t));
  tagChips.append(...tagButtons);
  drawTags();
  const source = text(start.source_url, { type: 'url', placeholder: 'https://' });

  const preview = h('div', { class: 'preview' });
  const drawPreview = (): void => {
    preview.replaceChildren();
    if (!image && !photo) return;
    const box = picture(photo ? '' : image, 'thumb');
    if (photo) box.append(h('img', { alt: '', src: URL.createObjectURL(photo) }));
    preview.append(box, h('button', { class: 'btn ghost', type: 'button', onclick: () => {
      photo = null; image = ''; file.value = ''; dirty = true; drawPreview();
    } }, 'Ta bort bilden'));
  };
  const file = h('input', { type: 'file', accept: 'image/*', onchange: async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      photo = await shrink(f);
      dirty = true;
      drawPreview();
    } catch (e) {
      toast(errMsg(e));
    }
  } });
  drawPreview();

  const save = h('button', { class: 'btn primary' }, 'Spara');
  const form = h('form', { oninput: () => { dirty = true; }, onsubmit: (e: Event) => {
    e.preventDefault();
    if (!title.value.trim()) { toast('Receptet behöver ett namn'); title.focus(); return; }
    void run(save, 'Sparar…', async () => {
      const saved = await saveRecipe({
        title: title.value.trim(), description: description.value.trim(), servings: servings.value.trim(), time: time.value.trim(),
        ingredients: lines(ingredients.value), steps: lines(steps.value), notes: notes.value.trim(),
        source_url: safeUrl(source.value.trim()), image, tags: parseTags(tags.value, known),
      }, old, photo, household);
      recipes = [...recipes.filter((r) => r.id !== saved.id), saved];
      dirty = false;
      imported = null;
      toast('Receptet är sparat');
      go(`#/recept/${saved.id}`);
    });
  } },
    field('Namn', title),
    h('div', { class: 'row' }, field('Portioner', servings), field('Tid', time)),
    h('div', { class: 'field' }, field('Taggar', tags, 'Skriv egna med kommatecken emellan, eller välj nedan. Hela hushållet ser dem.'), tagChips),
    field('Ingredienser', ingredients, 'En per rad. Avsluta en rad med kolon för att göra en mellanrubrik.'),
    field('Gör så här', steps, 'Ett steg per rad.'),
    field('Beskrivning', description),
    field('Anteckningar', notes),
    field('Länk till originalet', source),
    field('Bild', file),
    preview,
    h('div', { class: 'actions' }, save, h('a', { class: 'btn ghost', href: old ? `#/recept/${old.id}` : '#/' }, 'Avbryt')));

  let importer: HTMLElement | null = null;
  if (!old) {
    const link = h('input', { type: 'url', required: true, placeholder: 'https://', 'aria-label': 'Länk till recept' });
    const btn = h('button', { class: 'btn' }, 'Hämta');
    importer = h('form', { class: 'importer', onsubmit: (e: Event) => {
      e.preventDefault();
      if (dirty && !confirm('Ersätta det du har fyllt i med det hämtade receptet?')) return;
      void run(btn, 'Hämtar…', async () => {
        const draft = await importFromUrl(link.value.trim());
        if (!importer?.isConnected) return; // användaren har gått vidare under tiden
        imported = draft;
        editView(null);
        toast('Receptet är hämtat. Kontrollera och spara.');
      });
    } }, h('h2', {}, 'Hämta från länk'), h('div', { class: 'inline' }, link, btn));
  }
  page(h('h1', {}, old ? 'Redigera recept' : 'Nytt recept'), importer, form);
}

function joinForm(): HTMLElement {
  const code = h('input', { type: 'text', required: true, autocapitalize: 'characters', autocomplete: 'off' });
  const btn = h('button', { class: 'btn' }, 'Gå med');
  return h('form', { onsubmit: (e: Event) => {
    e.preventDefault();
    void run(btn, 'Går med…', async () => { await joinHousehold(code.value); await refresh(); go('#/'); });
  } }, field('Kod från någon i hushållet', code), btn);
}
const logoutButton = (): HTMLElement =>
  h('button', { class: 'btn ghost', type: 'button', onclick: () => void sb.auth.signOut({ scope: 'local' }) }, 'Logga ut');

let themeChanges = 0;
let themeSaves: Promise<void> = Promise.resolve();
function chooseTheme(next: ThemeChoice): void {
  applyTheme(next);
  const change = ++themeChanges;
  // Spara i tur och ordning, och hoppa över val som redan har ersatts av ett nyare
  themeSaves = themeSaves.then(() => (change === themeChanges ? saveThemeChoice(next) : undefined)).catch((e) => {
    console.error(e);
    toast('Temat kunde inte sparas på ditt konto. Försök igen.');
  });
}

function themePicker(): HTMLElement {
  const grid = h('div', { class: 'themes' });
  const draw = (): void => {
    const dark = isDark(currentChoice().mode);
    grid.replaceChildren(...Object.entries(THEMES).map(([id, t]) => {
      const c = t[dark ? 'dark' : 'light'];
      const input = h('input', { type: 'radio', name: 'theme', checked: id === currentChoice().theme,
        onchange: () => chooseTheme({ ...currentChoice(), theme: id }) });
      const swatch = h('span', { class: 'swatch', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
      swatch.style.background = c.bg;
      [c.accent, c.soft, c.text].forEach((color, i) => { (swatch.children[i] as HTMLElement).style.background = color; });
      return h('label', { class: 'theme' }, input, swatch, h('span', {}, t.name));
    }));
  };
  draw();
  const modes = Object.entries(MODES).map(([id, label]) => h('label', { class: 'mode' },
    h('input', { type: 'radio', name: 'mode', checked: id === currentChoice().mode,
      onchange: () => { chooseTheme({ ...currentChoice(), mode: id as Mode }); draw(); } }), label));
  const images = ([[true, 'Visa'], [false, 'Dölj']] as const).map(([on, label]) => h('label', { class: 'mode' },
    h('input', { type: 'radio', name: 'images', checked: on === currentChoice().images,
      onchange: () => chooseTheme({ ...currentChoice(), images: on }) }), label));
  return h('section', { class: 'setting' }, h('h2', {}, 'Utseende'),
    h('p', { class: 'muted' }, LOCAL_MODE ? 'Sparas i den här webbläsaren.' : 'Gäller bara dig och följer med ditt konto.'),
    h('fieldset', {}, h('legend', {}, 'Färgtema'), grid),
    h('fieldset', {}, h('legend', {}, 'Ljust eller mörkt'), h('div', { class: 'modes' }, ...modes)),
    h('fieldset', {}, h('legend', {}, 'Bilder på recepten'), h('div', { class: 'modes' }, ...images)));
}

function settingsView(): void {
  page(h('h1', {}, 'Inställningar'), themePicker(), household && householdSection(household), !LOCAL_MODE && logoutButton());
}
function householdSection(household: Household): HTMLElement {
  return h('section', { class: 'setting' }, h('h2', {}, `Hushåll: ${household.name}`),
    h('p', {}, 'Den som ska dela era recept loggar in med sitt eget konto och skriver in koden:'),
    h('p', { class: 'code' }, household.invite_code),
    recipes.length ? null : h('div', {}, h('h3', {}, 'Byt till ett annat hushåll'), joinForm()));
}

function onboardingView(): void {
  const name = h('input', { type: 'text', required: true, maxlength: 80, placeholder: 'Familjen' });
  const btn = h('button', { class: 'btn primary' }, 'Skapa hushåll');
  center(
    h('p', {}, 'Recept delas inom ett hushåll. Skapa ett nytt eller gå med i ett som redan finns.'),
    h('form', { onsubmit: (e: Event) => {
      e.preventDefault();
      void run(btn, 'Skapar…', async () => { await createHousehold(name.value); await refresh(); });
    } }, field('Hushållets namn', name), btn),
    h('hr'), joinForm(), logoutButton());
}

function loginView(): void {
  const email = h('input', { type: 'email', required: true, autocomplete: 'username' });
  const pass = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const btn = h('button', { class: 'btn primary' }, 'Logga in');
  center(h('form', { onsubmit: (e: Event) => {
    e.preventDefault();
    void run(btn, 'Loggar in…', async () => {
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      if (error) throw error.code === 'invalid_credentials' ? new Error('Fel e-post eller lösenord.') : error;
    });
  } }, field('E-post', email), field('Lösenord', pass), btn));
}

// ---------- Start och navigering ----------

function render(): void {
  const [, view = '', id = ''] = location.hash.split('/');
  const recipe = recipes.find((r) => r.id === id);
  if (view !== 'nytt') imported = null;
  dirty = false;
  if (view === 'nytt') editView(null);
  else if (view === 'installningar') settingsView();
  else if (view === 'recept' && recipe) recipeView(recipe);
  else if (view === 'redigera' && recipe) editView(recipe);
  else if (view) location.replace('#/');
  else listView();
}

async function refresh(): Promise<void> {
  const user = userId;
  try {
    const hh = LOCAL_MODE ? null : await getHousehold();
    const [all, favs] = LOCAL_MODE || hh ? await Promise.all([loadRecipes(), loadFavorites()]) : [[], new Set<string>()];
    if (user !== userId) return; // utloggad eller bytt konto under hämtningen
    household = hh;
    recipes = all;
    favorites = favs;
    if (LOCAL_MODE || hh) render();
    else onboardingView();
  } catch (e) {
    console.error(e);
    center(h('p', {}, `Recepten kunde inte hämtas: ${errMsg(e)}`),
      h('button', { class: 'btn', type: 'button', onclick: () => void refresh() }, 'Försök igen'), LOCAL_MODE ? null : logoutButton());
  }
}

window.addEventListener('hashchange', () => {
  if (location.hash === currentHash) return;
  if (dirty && !confirm('Lämna sidan utan att spara?')) {
    history.replaceState(null, '', currentHash || '#/');
    return;
  }
  currentHash = location.hash;
  if (!LOCAL_MODE && !household) return;
  render();
  scrollTo(0, 0);
});
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// Hämta den andres ändringar när appen öppnas igen, men stör aldrig någon som skriver
document.addEventListener('visibilitychange', () => {
  const editing = /^#\/(nytt|redigera|installningar)/.test(location.hash);
  if (document.hidden || LOCAL_MODE || !household || editing) return;
  void Promise.all([loadRecipes(), loadFavorites()]).then(([all, favs]) => {
    if (!household || /^#\/(nytt|redigera|installningar)/.test(location.hash)) return;
    const same = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((x) => b.has(x));
    if (JSON.stringify(all) === JSON.stringify(recipes) && same(favs, favorites)) return;
    recipes = all;
    favorites = favs;
    render();
  }).catch((e) => console.warn('Kunde inte uppdatera', e));
});

initTheme();
if (!CONFIGURED) {
  center(h('p', {}, 'Appen är inte kopplad till Supabase än. Följ stegen i SETUP.md.'));
} else if (LOCAL_MODE) {
  void refresh();
} else {
  center(h('p', { class: 'muted' }, 'Hämtar…'));
  sb.auth.onAuthStateChange((_event, session) => {
    const next = session?.user.id ?? null;
    if (next === userId && (next || app.querySelector('form'))) return;
    userId = next;
    recipes = [];
    favorites = new Set();
    query = '';
    filter = { favorites: false, quick: false, tags: [] };
    household = null;
    dirty = false;
    // setTimeout: Supabase-anrop direkt i den här callbacken kan låsa sig
    if (next) {
      setTimeout(() => {
        void refresh();
        const before = themeChanges;
        loadThemeChoice().then((c) => {
          if (userId !== next || before !== themeChanges) return;
          applyTheme(c);
          if (location.hash === '#/installningar' && household) render();
        }).catch((e) => console.warn('Temat kunde inte hämtas', e));
      }, 0);
    }
    else loginView();
  });
}
