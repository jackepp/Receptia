import './style.css';
import { emptyDraft, lines, safeUrl, search, type Draft, type Recipe } from './recipe';
import { baseServings, scaleIngredient, scaleServings } from './scale';
import {
  CONFIGURED, createHousehold, deleteRecipe, getHousehold, imageUrl, importFromUrl, joinHousehold, loadRecipes,
  loadThemeChoice, LOCAL_MODE, saveRecipe, saveThemeChoice, sb, shrink, type Household,
} from './store';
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
let query = '';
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

function listView(): void {
  const grid = h('div', { class: 'grid' });
  const draw = (): void => {
    const hits = search(recipes, query);
    grid.replaceChildren(...hits.map((r) => h('a', { class: 'card', href: `#/recept/${r.id}` },
      picture(r.image, 'thumb'),
      h('div', { class: 'card-text' }, h('h2', {}, r.title),
        h('p', { class: 'muted' }, [r.time, r.servings].filter(Boolean).join(' · '))))));
    if (!hits.length) {
      grid.append(h('p', { class: 'empty' }, recipes.length
        ? 'Inga recept matchar sökningen.'
        : 'Inga recept än. Lägg till det första med knappen Nytt recept.'));
    }
  };
  page(
    h('input', { type: 'search', class: 'search', placeholder: 'Sök på namn eller ingrediens', 'aria-label': 'Sök recept', value: query,
      oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; draw(); } }),
    grid);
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
      if (!cur) out.push(cur = h(tag));
      cur.append(h('li', {}, item));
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
    r.image ? picture(r.image, 'hero') : null,
    h('h1', {}, r.title),
    h('p', { class: 'muted' }, [r.time, r.servings].filter(Boolean).join(' · ')),
    r.description ? h('p', {}, r.description) : null,
    h('div', { class: 'cols' },
      h('section', {}, h('h2', {}, 'Ingredienser'), r.ingredients.length ? picker : null, ingredients),
      h('section', {}, h('h2', {}, 'Gör så här'), hint, ...sections(r.steps, 'ol'))),
    r.notes ? h('section', {}, h('h2', {}, 'Anteckningar'), h('p', { class: 'pre' }, r.notes)) : null,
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
        source_url: safeUrl(source.value.trim()), image,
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
  return h('section', { class: 'setting' }, h('h2', {}, 'Utseende'),
    h('p', { class: 'muted' }, LOCAL_MODE ? 'Sparas i den här webbläsaren.' : 'Gäller bara dig och följer med ditt konto.'),
    h('fieldset', {}, h('legend', {}, 'Färgtema'), grid),
    h('fieldset', {}, h('legend', {}, 'Ljust eller mörkt'), h('div', { class: 'modes' }, ...modes)));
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
    const all = LOCAL_MODE || hh ? await loadRecipes() : [];
    if (user !== userId) return; // utloggad eller bytt konto under hämtningen
    household = hh;
    recipes = all;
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
  void loadRecipes().then((all) => {
    if (!household || /^#\/(nytt|redigera|installningar)/.test(location.hash)) return;
    if (JSON.stringify(all) === JSON.stringify(recipes)) return;
    recipes = all;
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
