export interface Palette { bg: string; surface: string; text: string; muted: string; line: string; accent: string; onAccent: string; soft: string }
/** `designed`: temat har även egen layout i designs.css. */
export interface Theme { name: string; designed?: true; light: Palette; dark: Palette }
export type Mode = 'auto' | 'light' | 'dark';
export interface ThemeChoice { theme: string; mode: Mode; images: boolean }

const p = (bg: string, surface: string, text: string, muted: string, line: string, accent: string, onAccent: string, soft: string): Palette =>
  ({ bg, surface, text, muted, line, accent, onAccent, soft });

export const THEMES: Record<string, Theme> = {
  kanel: { name: 'Kanel',
    light: p('#faf7f2', '#ffffff', '#2a2521', '#6a6158', '#e2dad0', '#a8401f', '#ffffff', '#f0e8dd'),
    dark: p('#1d1b18', '#282521', '#f1ebe3', '#b0a598', '#433d36', '#f0906b', '#2a1209', '#35302a') },
  basilika: { name: 'Basilika',
    light: p('#f3f8f1', '#ffffff', '#1c2a1f', '#54655a', '#d2dfd0', '#2a6b3c', '#ffffff', '#e0ecdd'),
    dark: p('#141c16', '#1e2920', '#e6f0e7', '#a0b3a4', '#35453a', '#84cf94', '#0b2412', '#2a372d') },
  blabar: { name: 'Blåbär',
    light: p('#f4f5fc', '#ffffff', '#20233a', '#5b5f7c', '#d7daee', '#4447a8', '#ffffff', '#e5e7f7'),
    dark: p('#161827', '#212439', '#e8e9f7', '#a7abcb', '#3a3e5c', '#a9b0ff', '#15183d', '#2d314b') },
  citron: { name: 'Citron',
    light: p('#fffbe6', '#ffffff', '#2b2711', '#675f38', '#e9dfa9', '#f4c81f', '#2b2300', '#fbf0b8'),
    dark: p('#1c1a10', '#292617', '#f5f0d8', '#b8b089', '#47412a', '#f6d23f', '#2b2300', '#363220') },
  hallon: { name: 'Hallon',
    light: p('#fdf4f6', '#ffffff', '#331a23', '#775560', '#efd5dc', '#b3204f', '#ffffff', '#f9e3e9'),
    dark: p('#21151a', '#2f1f26', '#f8e8ed', '#c3a2ae', '#4e3540', '#ff8fae', '#3b0a1c', '#3d2932') },
  sallad: { name: 'Sallad',
    light: p('#f1ecde', '#faf7ee', '#1d433b', '#50645b', '#d3ccb8', '#d5ee9f', '#1d433b', '#e8e2d0'),
    dark: p('#12241f', '#1b322b', '#eef2e2', '#a9bbae', '#355148', '#d5ee9f', '#12302a', '#274239') },
  enbar: { name: 'Enbär',
    light: p('#f3f6f8', '#ffffff', '#1b232b', '#53616d', '#d3dce3', '#0b7a3b', '#ffffff', '#e4eaef'),
    dark: p('#14181c', '#1e252c', '#dbe6ef', '#9aabba', '#303b46', '#00d950', '#06210f', '#2a343e') },
  mynta: { name: 'Mynta', designed: true,
    light: p('#ffffff', '#f9f9f9', '#213547', '#5a6169', '#e4e4e4', '#42b883', '#1b2b3a', '#f1f1f1'),
    dark: p('#1a1a1a', '#242424', '#e3e3e3', '#a8a8a8', '#383838', '#42b883', '#1b2b3a', '#2f2f2f') },
  fikon: { name: 'Fikon', designed: true,
    light: p('#fbf6fc', '#ffffff', '#2a1533', '#6b5674', '#e8daec', '#8b2fc9', '#ffffff', '#f2e7f6'),
    dark: p('#150d1b', '#21152a', '#f3eaf7', '#b7a3c1', '#3b2947', '#e58cf5', '#2b0a36', '#2d1d39') },
  tomat: { name: 'Tomat', designed: true,
    light: p('#ffffff', '#ffffff', '#161616', '#5c5c5c', '#d8d8d8', '#c8281e', '#ffffff', '#f4f4f2'),
    dark: p('#131313', '#1c1c1c', '#f1f1ef', '#a9a9a6', '#3a3a3a', '#ff6b5c', '#2a0500', '#272727') },
  pasta: { name: 'Pasta', designed: true,
    light: p('#ffd84d', '#fffdf3', '#1a1a1a', '#5a4a12', '#1a1a1a', '#ff6a45', '#1a1a1a', '#ffe88f'),
    dark: p('#17150f', '#23201a', '#fff6d8', '#c2b68e', '#8a7f5a', '#ffd84d', '#1a1a1a', '#332e22') },
  lakrits: { name: 'Lakrits',
    light: p('#f5f5f5', '#ffffff', '#1b1b1b', '#5f5f5f', '#d9d9d9', '#222222', '#ffffff', '#e8e8e8'),
    dark: p('#0e0e0e', '#1b1b1b', '#f2f2f2', '#a6a6a6', '#363636', '#f2f2f2', '#111111', '#292929') },
};
export const MODES: Record<Mode, string> = { auto: 'Som enheten', light: 'Ljust', dark: 'Mörkt' };
export const DEFAULT_CHOICE: ThemeChoice = { theme: 'kanel', mode: 'auto', images: true };

/** Okända eller trasiga värden blir standardtemat. */
export function parseChoice(v: unknown): ThemeChoice {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return {
    theme: typeof o.theme === 'string' && Object.hasOwn(THEMES, o.theme) ? o.theme : DEFAULT_CHOICE.theme,
    mode: typeof o.mode === 'string' && Object.hasOwn(MODES, o.mode) ? (o.mode as Mode) : DEFAULT_CHOICE.mode,
    images: o.images !== false,
  };
}

const KEY = 'receptia-theme';
let choice = DEFAULT_CHOICE;
export const currentChoice = (): ThemeChoice => choice;

export function isDark(mode: Mode): boolean {
  return mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
}

export function applyTheme(next: ThemeChoice): void {
  choice = next;
  const dark = isDark(next.mode);
  const c = THEMES[next.theme][dark ? 'dark' : 'light'];
  document.documentElement.classList.toggle('no-images', !next.images);
  document.documentElement.dataset.theme = next.theme;
  document.documentElement.dataset.mode = dark ? 'dark' : 'light';
  document.documentElement.classList.toggle('designed', !!THEMES[next.theme].designed);
  const root = document.documentElement.style;
  root.colorScheme = dark ? 'dark' : 'light';
  for (const [k, v] of Object.entries(c)) root.setProperty(k === 'onAccent' ? '--on-accent' : `--${k}`, v);
  root.setProperty('--danger', dark ? '#ff9d92' : '#b3261e');
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', c.bg));
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* temat gäller ändå tills sidan stängs */ }
}

/** Senast använda tema på enheten, så att sidan inte blinkar till innan kontots val har hämtats. */
export function initTheme(): void {
  let saved: unknown = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch { /* standardtemat */ }
  applyTheme(parseChoice(saved));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(choice));
}
