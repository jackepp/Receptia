import '@fontsource-variable/inter';
import './style.css';
import './designs.css';
import { addDays, ago, byMonth, dayLabel, dishCounts, findRecipe, mealRecipe, picks, place, recent, tagCounts, weekday, type Count, type Meal } from './log';
import { emptyDraft, lines, safeUrl, search, type Draft, type Recipe } from './recipe';
import { baseServings, scaleIngredient, scaleServings, splitAmount } from './scale';
import {
  addMeal, CONFIGURED, createHousehold, deleteMeal, deleteRecipe, getHousehold, imageUrl, importFromUrl, joinHousehold, loadFavorites, loadMeals, loadRecipes,
  loadThemeChoice, LOCAL_MODE, saveRecipe, saveThemeChoice, sb, setFavorite, shrink, type Household,
} from './store';
import { isSpice } from './spices';
import { applyFilter, minutes, parseTags, SUGGESTED_TAGS, usedTags, type Filter } from './tags';
import { day, dinners, queue, swipe } from './today';
import { cleanAddress, isNewer, loadVersion, publishedVersion, VERSION, versionLabel, type Version } from './version';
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
let meals: Meal[] | null = []; // null: loggen gick inte att hämta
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

/** Menyn: adress, namn, vilka sidor som hör dit och ikonens linjer (24 × 24). */
const MENU: [hash: string, label: string, views: string[], path: string][] = [
  ['#/', 'Recept', ['', 'recept', 'redigera'], 'M12 6.5C10 5 7 4.5 3.5 4.5v13.5c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V4.5C17 4.5 14 5 12 6.5zM12 6.5V20'],
  ['#/idag', 'Idag', ['idag'], 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-2 0-3-1.8-3-5s1.3-6 3-6 3 2.8 3 6-1 5-3 5z'],
  ['#/logg', 'Logg', ['logg'], 'M5 5.5h14v14.5H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4'],
  ['#/nytt', 'Nytt', ['nytt'], 'M12 5v14M5 12h14'],
  ['#/installningar', 'Inställningar', ['installningar'], 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
];
function icon(path: string, viewBox = '0 0 24 24'): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(svg.namespaceURI!, 'path');
  line.setAttribute('d', path);
  svg.append(line);
  return svg;
}
/** Logotypen: ett R med en gaffel som stapel. Samma form som public/icon.svg och icon.png. */
function logo(): SVGSVGElement {
  const svg = icon('M14 13v9a7 7 0 0 0 14 0v-9M21 13v38M36 14h2a10.5 10.5 0 0 1 0 21H22M35 35l12 16', '-1 0 64 64');
  svg.classList.add('logo');
  return svg;
}
function menu(): HTMLElement {
  const view = location.hash.split('/')[1] ?? '';
  return h('nav', { 'aria-label': 'Meny' }, ...MENU.map(([href, label, views, path]) =>
    h('a', { href, 'aria-current': views.includes(view) && 'page' }, icon(path), h('span', {}, label))));
}

// ---------- Version ----------

// Elementen finns kvar mellan vyerna, så att svaret kan visas utan att ett halvskrivet recept ritas om.
const updateButton = (): HTMLElement => h('button', { class: 'btn primary', type: 'button', onclick: () => { if (newest) void loadVersion(newest); } }, 'Uppdatera');
const updateNotice = h('div', { class: 'notice update', role: 'status', hidden: true }, h('span', {}, 'Det finns en ny version'), updateButton());
const versionStatus = h('p', { class: 'version-status', role: 'status' });
const versionUpdate = h('div', { hidden: true }, updateButton());
let newest: Version | null = null;
let checked = 0;
async function checkVersion(): Promise<void> {
  if (import.meta.env.DEV) {
    versionStatus.textContent = 'Lokal testversion, inte den publicerade sidan.';
    return;
  }
  checked = Date.now();
  if (!newest) versionStatus.textContent = 'Kontrollerar om det finns en nyare version…';
  try {
    const published = await publishedVersion();
    newest = isNewer(published, VERSION) ? published : null;
    updateNotice.hidden = versionUpdate.hidden = !newest;
    versionStatus.textContent = newest ? `Det finns en nyare version från ${versionLabel(newest)}.` : '✓ Du har den senaste versionen.';
  } catch {
    if (!newest) versionStatus.textContent = 'Kunde inte kontrollera om det finns en nyare version. Är du uppkopplad?';
  }
}
function versionSection(): HTMLElement {
  void checkVersion();
  return h('section', { class: 'setting' }, h('h2', {}, 'Version'), h('p', {}, versionLabel(VERSION)), versionStatus, versionUpdate);
}

function page(...children: Child[]): void {
  app.replaceChildren(
    h('header', {},
      h('a', { class: 'brand', href: '#/' }, logo(), 'Receptia'),
      menu()),
    h('main', {}, updateNotice, LOCAL_MODE && h('p', { class: 'notice' }, 'Testläge: recepten sparas bara i den här webbläsaren.'), ...children));
}
function center(...children: Child[]): void {
  app.replaceChildren(h('main', { class: 'center' }, logo(), h('h1', {}, 'Receptia'), ...children));
}
function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', {}, label), hint ? h('small', {}, hint) : null, input);
}
/** Tallrik med bestick: visas där ett recept saknar bild. */
const PLATE = 'M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10M12 9.700a2.300 2.300 0 1 0 0 4.600a2.300 2.300 0 0 0 0-4.600M2.500 5v3.500a1.500 1.500 0 0 0 3 0V5M4 5v14M20 19V5c-1.300 1-2 3-2 5.500V13h2';
function picture(image: string, cls: string): HTMLElement {
  const box = h('div', { class: cls });
  /** Bilden går inte att hämta: visa receptet som om det saknade bild. */
  const missing = (): void => {
    const owner = box.closest('.card, .proposal, .intro');
    if (!owner && cls !== 'poster') return;
    if (!owner || owner.matches('.card')) {
      box.classList.add('empty');
      box.replaceChildren(icon(PLATE));
      return;
    }
    owner.classList.remove('with-image');
    box.remove();
  };
  if (image) {
    void imageUrl(image).then((src) => {
      if (!src) return missing();
      const img = h('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', () => { img.remove(); missing(); });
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

/** Filterknapparna. Ändrar `filter` på plats och anropar `draw` efteråt. */
function filterBar(filter: Filter, draw: () => void): HTMLElement {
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
      const clear = chip('Rensa filter', false, () => { Object.assign(filter, { favorites: false, quick: false, tags: [] }); });
      clear.removeAttribute('aria-pressed');
      clear.classList.add('ghost');
      chips.push(clear);
    }
    filters.replaceChildren(...chips);
  };
  drawFilters();
  return filters;
}

const LAYOUT = 'receptia-receptvy';
/** Vald vy på receptsidan. Sparas på enheten, så att telefon och dator kan ha olika. */
function savedLayout(): 'kort' | 'lista' {
  try { return localStorage.getItem(LAYOUT) === 'lista' ? 'lista' : 'kort'; } catch { return 'kort'; }
}

function listView(): void {
  let layout = savedLayout();
  const eaten = new Map(dishCounts(meals ?? [], recipes).filter((c) => c.recipe).map((c) => [c.recipe!.id, c]));
  const row = (r: Recipe): HTMLElement => {
    const c = eaten.get(r.id);
    return h('li', {}, h('a', { href: `#/recept/${r.id}` }, poster(r), h('span', { class: 'row-text' }, h('strong', {}, r.title),
      meals && h('small', {}, c ? `Senast äten ${ago(c.days[0], day())} ·\u00a0${c.count}\u00a0${c.count === 1 ? 'gång' : 'gånger'}` : 'Inte loggad än'))),
    favoriteButton(r, 'ghost', () => { if (filter.favorites) draw(); }));
  };
  const layouts = h('div', { class: 'layouts', role: 'group', 'aria-label': 'Visa recepten som' });
  const drawLayouts = (): void => { for (const b of layouts.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.layout === layout)); };
  layouts.append(...([['kort', 'Kort', 'M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z'], ['lista', 'Lista', 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01']] as const).map(([id, label, path]) =>
    h('button', { type: 'button', 'data-layout': id, 'aria-label': label, title: label, onclick: () => {
      layout = id;
      try { localStorage.setItem(LAYOUT, id); } catch { /* gäller ändå tills sidan stängs */ }
      drawLayouts();
      draw();
    } }, icon(path))));
  drawLayouts();
  const grid = h('div', { class: 'grid' });
  const draw = (): void => {
    const hits = search(applyFilter(recipes, filter, favorites), query);
    grid.className = layout === 'lista' ? 'recipe-list' : 'grid';
    if (layout === 'lista') grid.replaceChildren(...(hits.length ? [h('ul', { role: 'list' }, ...hits.map(row))] : []));
    else grid.replaceChildren(...hits.map((r) => h('div', { class: 'card-wrap' }, h('a', { class: 'card', href: `#/recept/${r.id}` },
      r.image ? picture(r.image, 'thumb') : h('div', { class: 'thumb empty' }, icon(PLATE)),
      h('div', { class: 'card-text' }, h('h2', {}, r.title),
        r.tags.length ? h('p', { class: 'card-tags' }, r.tags.join(', ')) : null)),
      favoriteButton(r, 'on-card', () => { if (filter.favorites) draw(); }))));
    if (!hits.length) {
      grid.append(h('p', { class: 'empty' }, recipes.length
        ? 'Inga recept matchar din sökning och dina filter.'
        : 'Inga recept än. Lägg till det första med Nytt recept i menyn.'));
    }
  };
  page(
    h('div', { class: 'welcome' }, h('h1', {}, 'Vad är du ', h('span', {}, 'sugen på?')),
      h('div', { class: 'welcome-links' }, h('a', { class: 'btn primary', href: '#/idag' }, 'Föreslå en rätt'), h('a', { class: 'btn', href: '#/nytt' }, 'Nytt recept'))),
    h('div', { class: 'search-row' }, h('input', { type: 'search', class: 'search', placeholder: 'Sök på namn eller ingrediens', 'aria-label': 'Sök recept', value: query,
      oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; draw(); } }), layouts),
    filterBar(filter, draw), grid);
  draw();
}

// ---------- Vad ska vi äta idag? ----------

// Nej-svaren och ordningen gäller tills appen stängs. Dagens val sparas på enheten till midnatt.
let todayFilter: Filter = { favorites: false, quick: false, tags: [] };
let passed: string[] = [];
let luck = new Map<string, number>();
let answer: ((yes: boolean) => void) | null = null;
const CHOICE = 'receptia-idag';
function todaysChoice(): Recipe | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(CHOICE) ?? 'null') as { id?: string; day?: string } | null;
    return saved?.day === day() ? recipes.find((r) => r.id === saved.id) : undefined;
  } catch {
    return undefined;
  }
}

function proposal(r: Recipe): HTMLElement {
  return h('div', { class: 'proposal' }, r.image ? picture(r.image, 'thumb') : null, h('h2', {}, r.title),
    h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Ja'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Nej'));
}

/** Låter kortet följa fingret eller musen i sidled. Lodrät rörelse rullar sidan som vanligt. */
function draggable(card: HTMLElement, done: (yes: boolean) => void): void {
  let start: { x: number; t: number; id: number } | null = null;
  const move = (dx: number): void => {
    card.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 25}deg)` : '';
    card.style.setProperty('--yes', String(Math.min(Math.max(dx / 90, 0), 1)));
    card.style.setProperty('--no', String(Math.min(Math.max(-dx / 90, 0), 1)));
  };
  card.addEventListener('dragstart', (e) => e.preventDefault());
  card.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    start = { x: e.clientX, t: e.timeStamp, id: e.pointerId };
    card.setPointerCapture(e.pointerId);
    card.classList.add('dragging');
  });
  card.addEventListener('pointermove', (e) => { if (start?.id === e.pointerId) move(e.clientX - start.x); });
  const end = (e: PointerEvent): void => {
    if (start?.id !== e.pointerId) return;
    const result = e.type === 'pointerup' ? swipe(e.clientX - start.x, e.timeStamp - start.t) : null;
    start = null;
    card.classList.remove('dragging');
    if (result) done(result === 'yes');
    else move(0);
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}

function todayView(): void {
  const chosen = todaysChoice();
  if (chosen) {
    const title = h('h2', { tabindex: '-1' }, chosen.title);
    page(h('h1', { class: 'big' }, 'Idag ', h('span', {}, 'blir det')), h('section', { class: 'today' },
      h('div', { class: 'proposal' }, chosen.image ? picture(chosen.image, 'thumb') : null, title),
      h('div', { class: 'answers' },
        h('button', { class: 'btn', type: 'button', onclick: () => {
          localStorage.removeItem(CHOICE);
          passed.push(chosen.id);
          render();
        } }, 'Välj något annat'),
        h('a', { class: 'btn primary', href: `#/recept/${chosen.id}` }, 'Visa receptet')), logButton(chosen)));
    return;
  }
  const deck = h('div', { class: 'deck', 'aria-live': 'polite' });
  const no = h('button', { class: 'btn', type: 'button', onclick: () => answer?.(false) }, '← Nej');
  const yes = h('button', { class: 'btn primary', type: 'button', onclick: () => answer?.(true) }, 'Ja →');
  const undo = h('button', { class: 'btn ghost', type: 'button', onclick: () => { passed.pop(); draw(); } }, 'Ångra senaste nej');
  const buttons = h('div', { class: 'answers' }, no, yes);
  const draw = (): void => {
    const pool = applyFilter(dinners(recipes, todayFilter.tags), todayFilter, favorites);
    const [first, next] = queue(pool, passed, luck);
    answer = null;
    buttons.hidden = !first;
    undo.hidden = !first || !passed.length;
    if (!first) {
      deck.replaceChildren(h('div', { class: 'proposal' },
        h('h2', {}, pool.length ? 'Du har sagt nej till alla' : 'Inga förslag'),
        h('p', {}, pool.length ? 'Gå igenom dem igen eller ändra filtren.'
          : recipes.length ? 'Inga recept passar filtren.' : 'Lägg till några recept först, så får du förslag här.'),
        pool.length ? h('button', { class: 'btn primary', type: 'button', onclick: () => { passed = []; luck = new Map(); draw(); } }, 'Börja om') : null));
      return;
    }
    const card = proposal(first);
    card.classList.add('top');
    const decide = (isYes: boolean): void => {
      if (answer !== decide) return; // svaret är redan på väg
      answer = null;
      card.classList.add(isYes ? 'out-yes' : 'out-no');
      card.style.transform = '';
      setTimeout(() => {
        if (!card.isConnected) return;
        if (isYes) {
          localStorage.setItem(CHOICE, JSON.stringify({ id: first.id, day: day() }));
          render();
          app.querySelector<HTMLElement>('.today h2')?.focus();
        } else {
          passed.push(first.id);
          draw();
        }
      }, 220);
    };
    answer = decide;
    draggable(card, decide);
    const behind = next && proposal(next);
    behind?.setAttribute('aria-hidden', 'true');
    deck.replaceChildren(...(behind ? [behind, card] : [card]));
  };
  page(h('h1', { class: 'big' }, 'Vad ska vi ', h('span', {}, 'äta idag?')),
    h('p', { class: 'muted' }, 'Svep åt höger för ja och åt vänster för nej.'),
    filterBar(todayFilter, draw), h('section', { class: 'today' }, deck, buttons, undo));
  draw();
}
document.addEventListener('keydown', (e) => {
  if (!answer || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  if (e.key === 'ArrowRight') answer(true);
  else if (e.key === 'ArrowLeft') answer(false);
});

/** Loggar receptet som dagens mat med ett tryck. */
function logButton(r: Recipe): HTMLElement | null {
  if (!meals) return null;
  const done = meals.some((m) => m.day === day() && m.recipe_id === r.id);
  const btn = h('button', { class: 'btn', type: 'button', disabled: done, onclick: () => void run(btn, 'Loggar…', async () => {
    const saved = await addMeal({ day: day(), title: r.title, recipe_id: r.id }, household);
    meals = [...meals ?? [], saved];
    toast(`${r.title} är loggad idag`);
    btn.replaceWith(logButton(r)!);
  }) }, done ? '✓ Loggad idag' : 'Vi åt det här idag');
  return btn;
}

const PERIODS: [days: number, label: string][] = [[30, '30 dagar'], [90, '3 månader'], [0, 'Allt']];
let logPeriod = 30;
let logTab = 'dagbok'; // på telefonen visas en flik i taget
const DIARY_STEP = 30;

/** Liten stående bild av rätten, eller en tallrik om den saknar bild. */
const poster = (r: Recipe | undefined): HTMLElement =>
  r?.image ? picture(r.image, 'poster') : h('div', { class: 'poster empty' }, icon(PLATE));

function bars(title: string, counts: Count[]): HTMLElement | null {
  if (!counts.length) return null;
  return h('section', { class: 'bars' }, h('h3', {}, title), h('ol', { role: 'list' }, ...counts.map((c) => h('li', {},
    h('span', {}, c.label), h('strong', {}, String(c.count), h('span', { class: 'sr' }, c.count === 1 ? ' gång' : ' gånger')),
    h('span', { class: 'bar', 'aria-hidden': 'true', style: `--part: ${c.count / counts[0].count}` })))));
}
const inText = (d: string, today: string): string => {
  const label = dayLabel(d, today);
  return label[0].toLocaleLowerCase('sv') + label.slice(1);
};

/** Rätterna efter antal, med en prick för varje dag de åts. Tryck på en rätt för alla dagar. */
function timeline(counts: Count[], from: string, today: string): HTMLElement {
  const row = (c: Count): HTMLElement => h('li', {}, h('details', {},
    h('summary', {}, poster(c.recipe), h('span', { class: 'dish' }, c.label), h('strong', {}, `${c.count} ${c.count === 1 ? 'gång' : 'gånger'}`),
      h('span', { class: 'dots', 'aria-hidden': 'true' }, ...[...new Set(c.days)].reverse().map((d) =>
        h('i', { style: `--at: ${place(d, from, today)}`, title: dayLabel(d, today) }))),
      h('small', {}, `Senast ${inText(c.days[0], today)}`)),
    h('p', {}, c.days.map((d) => inText(d, today)).join(', ')),
    c.recipe ? h('a', { href: `#/recept/${c.recipe.id}` }, 'Visa receptet') : null));
  const list = h('ol', { class: 'timeline', role: 'list' }, ...counts.slice(0, 7).map(row));
  const more = counts.length > 7 && h('button', { class: 'btn ghost', type: 'button', onclick: () => {
    list.append(...counts.slice(7).map(row));
    (more as HTMLElement).remove();
  } }, `Visa alla ${counts.length}`);
  return h('div', {}, h('div', { class: 'axis', 'aria-hidden': 'true' }, h('span', {}, dayLabel(from, today).replace(/^\S+ (?=\d)/, '')), h('span', {}, 'Idag')), list, more);
}

function logView(): void {
  if (!meals) {
    page(h('h1', {}, 'Matlogg'), h('p', {}, 'Matloggen kunde inte hämtas.'),
      h('button', { class: 'btn', type: 'button', onclick: () => void refresh() }, 'Försök igen'));
    return;
  }
  const today = day();
  const when = h('input', { type: 'date', class: 'when', required: true, max: today, value: today, 'aria-label': 'Dag' });
  const what = h('input', { type: 'text', required: true, maxlength: 200, list: 'dishes', autocomplete: 'off', placeholder: 'Något annat, t.ex. pizza', 'aria-label': 'Vad åt ni?' });
  const save = h('button', { class: 'btn primary' }, 'Logga');
  const names = [...new Set([...recipes.map((r) => r.title), ...dishCounts(meals, recipes).map((c) => c.label)])].sort((a, b) => a.localeCompare(b, 'sv'));
  const whenChips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Dag' });
  const quick = h('div', { class: 'chips quick', role: 'group', 'aria-label': 'Logga med ett tryck' });
  const log = (btn: HTMLButtonElement, title: string): void => {
    if (!when.reportValidity()) return;
    const on = when.value;
    void run(btn, 'Loggar…', async () => {
      const saved = await addMeal({ day: on, title, recipe_id: findRecipe(title, recipes)?.id ?? null }, household);
      meals = [...meals ?? [], saved];
      if (btn === save) what.value = '';
      if (!form.isConnected) return; // användaren har gått vidare under tiden
      draw();
      toast(`${title} är loggad ${inText(on, today)}`);
    });
  };
  const choose = (d: string): void => { when.value = d; drawForm(); };
  const drawForm = (): void => {
    const yesterday = addDays(today, -1);
    const other = ![today, yesterday].includes(when.value);
    whenChips.replaceChildren(
      ...[today, yesterday].map((d) => h('button', { class: 'btn chip', type: 'button', 'aria-pressed': String(when.value === d), onclick: () => choose(d) }, dayLabel(d, today))),
      h('label', { class: other ? 'btn chip other on' : 'btn chip other' }, other && when.value ? dayLabel(when.value, today) : 'Annan dag', when));
    quick.replaceChildren(...picks(recent(meals ?? [], 90, today), recipes, favorites, when.value === today ? todaysChoice() : undefined, when.value).map((title) => {
      const btn = h('button', { class: 'btn', type: 'button', 'aria-label': `Logga ${title}`, onclick: () => log(btn, title) }, title);
      return btn;
    }));
  };
  when.addEventListener('change', () => { if (when.value) drawForm(); });
  when.addEventListener('click', () => { try { when.showPicker(); } catch { /* äldre webbläsare öppnar den själva */ } });
  const form = h('form', { class: 'importer meal-form', onsubmit: (e: Event) => {
    e.preventDefault();
    if (what.value.trim()) log(save, what.value.trim());
  } }, h('h2', {}, 'Vad åt ni?'), whenChips, quick, h('div', { class: 'inline' }, what, save),
    h('datalist', { id: 'dishes' }, ...names.map((n) => h('option', { value: n }))));
  let diaryMax = DIARY_STEP;
  const diary = h('div', { class: 'diary' });
  const stats = h('section', { class: 'stats' });

  const remove = (m: Meal): void => {
    if (!confirm(`Ta bort "${m.title}" från loggen?`)) return;
    deleteMeal(m.id).then(() => {
      meals = (meals ?? []).filter((x) => x.id !== m.id);
      draw();
    }).catch((e) => { console.error(e); toast(errMsg(e)); });
  };
  const draw = (): void => {
    const all = meals ?? [];
    const newest = byMonth(all).flatMap((x) => x.meals);
    diary.replaceChildren(...byMonth(newest.slice(0, diaryMax).reverse()).map((month) => h('section', {}, h('h2', { class: 'month' }, month.label),
      h('ul', { role: 'list' }, ...month.meals.map((m) => {
        const r = mealRecipe(m, recipes);
        const title = r?.title ?? m.title;
        return h('li', {}, h('span', { class: 'date', 'aria-hidden': 'true' }, String(Number(m.day.slice(8)))), poster(r),
          h('div', { class: 'entry' }, r ? h('a', { href: `#/recept/${r.id}` }, title) : h('span', {}, title),
            h('small', {}, h('span', { 'aria-hidden': 'true' }, m.day >= addDays(today, -1) ? dayLabel(m.day, today) : weekday(m.day)), h('span', { class: 'sr' }, dayLabel(m.day, today)))),
          h('button', { class: 'btn ghost step', type: 'button', 'aria-label': `Ta bort ${title}, ${dayLabel(m.day, today)}`, onclick: () => remove(m) }, '×'));
      })))),
      ...(all.length > diaryMax ? [h('button', { class: 'btn', type: 'button', onclick: () => { diaryMax += DIARY_STEP; draw(); } }, 'Visa fler')] : []),
      ...(all.length ? [] : [h('p', { class: 'muted' }, 'Inget är loggat än. Tryck på en rätt ovanför för att börja.')]));

    const latest = newest.slice(0, 4);
    const part = recent(all, logPeriod, today);
    const dishes = dishCounts(part, recipes);
    const from = logPeriod ? addDays(today, 1 - logPeriod) : part.reduce((min, m) => (m.day < min ? m.day : min), today);
    const eatenIds = new Set(dishes.map((c) => c.recipe?.id));
    const waiting = recipes.filter((r) => !eatenIds.has(r.id)).sort((a, b) => a.title.localeCompare(b.title, 'sv')).slice(0, 5);
    stats.replaceChildren(
      ...(latest.length ? [h('h2', {}, 'Senast ätet'), h('ul', { class: 'latest', role: 'list' }, ...latest.map((m) => {
        const r = mealRecipe(m, recipes);
        const body = [poster(r), h('strong', {}, r?.title ?? m.title), h('small', {}, dayLabel(m.day, today).replace(/^\S+ (?=\d)/, ''))];
        return h('li', {}, r ? h('a', { href: `#/recept/${r.id}` }, ...body) : h('div', {}, ...body));
      }))] : []),
      h('h2', {}, 'Det ni äter mest'),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Period' }, ...PERIODS.map(([n, label]) =>
        h('button', { class: 'btn chip', type: 'button', 'aria-pressed': String(n === logPeriod), onclick: () => { logPeriod = n; draw(); } }, label))),
      ...(part.length ? [
        timeline(dishes, from, today), bars('Vanligaste taggarna', tagCounts(part, recipes).slice(0, 5)),
        waiting.length ? h('section', {}, h('h3', {}, logPeriod ? 'Inte ätit på ett tag' : 'Aldrig loggade'),
          h('div', { class: 'chips' }, ...waiting.map((r) => h('a', { class: 'btn chip', href: `#/recept/${r.id}` }, r.title)))) : null,
      ].filter((x) => x !== null) : [h('p', { class: 'muted' }, 'Inget är loggat under perioden än.')]));
    drawForm();
  };
  const body = h('div', { class: 'log-body' }, h('div', { class: 'log-main' }, form, diary), stats);
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Visa' });
  const showTab = (id: string): void => {
    logTab = body.dataset.tab = id;
    for (const t of tabs.children) t.setAttribute('aria-pressed', String((t as HTMLElement).dataset.tab === id));
  };
  tabs.append(...[['dagbok', 'Dagbok'], ['statistik', 'Statistik']].map(([id, label]) => h('button', { type: 'button', 'data-tab': id, onclick: () => showTab(id) }, label)));
  showTab(logTab);
  page(h('h1', {}, 'Matlogg'), tabs, body);
  draw();
}

const LEAF = 'M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19l8-8';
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
      const spice = tag === 'ul' && isSpice(item);
      const text = h('span', {}, name, spice && h('span', { class: 'leaf', title: 'Krydda' }, icon(LEAF)));
      cur.append(tag === 'ul' ? h('li', { class: spice && 'spice' }, h('span', { class: 'amount' }, amount), ' ', text) : h('li', {}, text));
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
    h('div', { class: r.time || r.servings ? 'facts' : 'facts bare' },
      r.time ? h('div', {}, h('span', { class: 'fact-label' }, 'Tid'), h('strong', {}, r.time)) : null,
      r.servings ? h('strong', {}, scaleServings(r.servings, 1)) : null,
      favoriteButton(r, 'labelled')))),
    h('div', { class: 'cols' },
      h('section', { class: 'ingredients' }, h('h2', {}, 'Ingredienser'), r.ingredients.length ? picker : null, ingredients),
      h('section', { class: 'method' }, h('h2', {}, 'Gör så här'), hint, ...sections(r.steps, 'ol'))),
    r.notes ? h('section', { class: 'notes' }, h('h2', {}, 'Anteckningar'), h('p', { class: 'pre' }, r.notes)) : null,
    src ? h('p', {}, h('a', { href: src, target: '_blank', rel: 'noopener noreferrer' }, `Från ${new URL(src).hostname.replace(/^www\./, '')}`)) : null,
    h('div', { class: 'actions' }, logButton(r), h('a', { class: 'btn', href: `#/redigera/${r.id}` }, 'Redigera'), del)));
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
  const colors = h('div', { class: 'themes' });
  const designs = h('div', { class: 'themes' });
  const draw = (): void => {
    const dark = isDark(currentChoice().mode);
    const options = (designed: boolean): HTMLElement[] => Object.entries(THEMES).filter(([, t]) => !!t.designed === designed).map(([id, t]) => {
      const c = t[dark ? 'dark' : 'light'];
      const input = h('input', { type: 'radio', name: 'theme', checked: id === currentChoice().theme,
        onchange: () => chooseTheme({ ...currentChoice(), theme: id }) });
      const swatch = h('span', { class: 'swatch', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
      swatch.style.background = c.bg;
      [c.accent, c.soft, c.text].forEach((color, i) => { (swatch.children[i] as HTMLElement).style.background = color; });
      return h('label', { class: 'theme' }, input, swatch, h('span', {}, t.name));
    });
    colors.replaceChildren(...options(false));
    designs.replaceChildren(...options(true));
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
    h('fieldset', {}, h('legend', {}, 'Teman med egen stil'), designs),
    h('fieldset', {}, h('legend', {}, 'Färgteman'), colors),
    h('fieldset', {}, h('legend', {}, 'Ljust eller mörkt'), h('div', { class: 'modes' }, ...modes)),
    h('fieldset', {}, h('legend', {}, 'Bilder på recepten'), h('div', { class: 'modes' }, ...images)));
}

function settingsView(): void {
  page(h('h1', {}, 'Inställningar'), themePicker(), household && householdSection(household), versionSection(), !LOCAL_MODE && logoutButton());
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
  answer = null;
  if (view === 'nytt') editView(null);
  else if (view === 'installningar') settingsView();
  else if (view === 'idag') todayView();
  else if (view === 'logg') logView();
  else if (view === 'recept' && recipe) recipeView(recipe);
  else if (view === 'redigera' && recipe) editView(recipe);
  else if (view) location.replace('#/');
  else listView();
}

/** Ett fel i loggen får inte hindra att recepten visas. */
const tryMeals = (): Promise<Meal[] | null> => loadMeals().catch((e) => { console.error(e); return null; });

async function refresh(): Promise<void> {
  const user = userId;
  try {
    const hh = LOCAL_MODE ? null : await getHousehold();
    const [all, favs, log] = LOCAL_MODE || hh ? await Promise.all([loadRecipes(), loadFavorites(), tryMeals()]) : [[], new Set<string>(), []];
    if (user !== userId) return; // utloggad eller bytt konto under hämtningen
    household = hh;
    recipes = all;
    favorites = favs;
    meals = log;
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
cleanAddress();
void checkVersion();
// Appen kan ligga öppen länge på telefonen: kontrollera igen när man kommer tillbaka
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - checked > 60_000) void checkVersion(); });
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// Hämta den andres ändringar när appen öppnas igen, men stör aldrig någon som skriver
document.addEventListener('visibilitychange', () => {
  const editing = (): boolean => /^#\/(nytt|redigera|installningar)/.test(location.hash) || !!app.querySelector<HTMLInputElement>('.meal-form input[type=text]')?.value;
  if (document.hidden || LOCAL_MODE || !household || editing()) return;
  void Promise.all([loadRecipes(), loadFavorites(), tryMeals()]).then(([all, favs, log]) => {
    if (!household || editing()) return;
    const same = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((x) => b.has(x));
    if (JSON.stringify(all) === JSON.stringify(recipes) && same(favs, favorites) && JSON.stringify(log) === JSON.stringify(meals)) return;
    recipes = all;
    favorites = favs;
    meals = log ?? meals;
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
    meals = [];
    query = '';
    filter = { favorites: false, quick: false, tags: [] };
    todayFilter = { favorites: false, quick: false, tags: [] };
    passed = [];
    luck = new Map();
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
