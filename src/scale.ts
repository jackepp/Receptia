// Räknar om mängder i fritext, t.ex. "1 1/2 dl mjölk" eller "ca 2-3 msk olja".

const VULGAR: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 };
const V = `[${Object.keys(VULGAR).join('')}]`;
const NUM = `(?:\\d+\\s*${V}|${V}|\\d+\\s+\\d+[/⁄]\\d+|\\d+[/⁄]\\d+|\\d{1,3}(?:[ \\u00a0]\\d{3})+|\\d+(?:[.,]\\d+)?)`;
// Procent, grader och sammansatta ord ("3-kornsmjöl") är inte mängder
const QTY = `(${NUM})(?:(\\s*[-–]\\s*)(${NUM}))?(?!\\d|[.,/⁄]\\d|\\s*[%°:]|-[a-zåäö])`;
const EXACT = 'kg|hg|gram|g|mg|liter|l|cl|ml';
const UNIT = `(?:${EXACT}|dl|matskedar|matsked|msk|teskedar|tesked|tsk|krm|st)(?![a-zåäö])`;

const LEADING = new RegExp(`^((?:(?:ca|cirka|ungefär|drygt|knappt|minst|max)\\.?\\s*)?)${QTY}`, 'i');
const WITH_UNIT = new RegExp(`(^|[\\s,:])${QTY}(?=\\s*${UNIT})`, 'i');
const ADDED = new RegExp(`(\\+\\s*|\\soch\\s+)${QTY}(?=\\s*${UNIT})`, 'gi');
const IS_EXACT = new RegExp(`^\\s*(?:${EXACT})(?![a-zåäö])`, 'i');

export function parseNumber(s: string): number {
  const vulgar = new RegExp(V).exec(s)?.[0];
  if (vulgar) return Number(s.replace(vulgar, '').trim() || 0) + VULGAR[vulgar];
  const frac = /^(?:(\d+)\s+)?(\d+)[/⁄](\d+)$/.exec(s);
  if (frac) return Number(frac[1] ?? 0) + (Number(frac[3]) ? Number(frac[2]) / Number(frac[3]) : 0);
  return Number(s.replace(/\s/g, '').replace(',', '.'));
}

const decimal = (n: number, digits: number): string => String(Number(n.toFixed(digits))).replace('.', ',');

/** Vikt och volym i g, ml m.m. skrivs med decimaler, köksmått och antal hellre som bråk (1½ dl). */
export function formatAmount(n: number, exact: boolean): string {
  if (exact) return decimal(n, n >= 20 ? 0 : n >= 10 ? 1 : 2);
  const whole = Math.floor(n + 1e-9);
  const options: [number, string][] = [[whole, String(whole)], [whole + 1, String(whole + 1)],
    ...Object.entries(VULGAR).filter(([s]) => s !== '⅛' || whole === 0).map(([s, v]): [number, string] => [whole + v, `${whole || ''}${s}`])];
  const [value, text] = options.reduce((a, b) => (Math.abs(b[0] - n) < Math.abs(a[0] - n) ? b : a));
  return value > 0 && Math.abs(value - n) <= n * 0.05 ? text : decimal(n, n < 1 ? 2 : 1);
}

export function scaleIngredient(line: string, factor: number): string {
  if (factor === 1) return line;
  // Innehåll i parentes är oftast en förpackningsstorlek, "(400 g)", och lämnas orört
  const cut = line.indexOf('(') < 0 ? line.length : line.indexOf('(');
  const text = line.slice(0, cut);
  const scale = (all: string, before: string, a: string, dash: string | undefined, b: string | undefined, offset: number, full: string): string => {
    const exact = IS_EXACT.test(full.slice(offset + all.length));
    const f = (s: string): string => formatAmount(parseNumber(s) * factor, exact);
    return before + f(a) + (b ? dash + f(b) : '');
  };
  const first = LEADING.test(text) ? LEADING : WITH_UNIT;
  const hit = first.exec(text);
  if (!hit) return line;
  const end = hit.index + hit[0].length;
  // "2 dl + 1 msk": även tillägget räknas om, men inte "2 burkar à 400 g"
  const rest = text.slice(end).replace(ADDED, scale);
  return text.slice(0, end).replace(hit[0], () => scale(hit[0], hit[1], hit[2], hit[3], hit[4], hit.index, text)) + rest + line.slice(cut);
}

const SERVINGS = new RegExp(`(${NUM})(?:(\\s*[-–]\\s*)(${NUM}))?`);

/** Antalet som receptet är skrivet för. "4-6 portioner" ger 4, text utan siffra ger null. */
export function baseServings(servings: string): number | null {
  const m = SERVINGS.exec(servings);
  const n = m ? parseNumber(m[1]) : 0;
  return n > 0 ? n : null;
}

export function scaleServings(servings: string, factor: number): string {
  const text = /^[\d\s.,–-]+$/.test(servings) ? `${servings.trim()} portioner` : servings;
  if (factor === 1) return text;
  return text.replace(SERVINGS, (_all, a: string, dash?: string, b?: string) => {
    const f = (s: string): string => formatAmount(parseNumber(s) * factor, false);
    return f(a) + (b ? dash + decimal(parseNumber(b) * factor, 0) : '');
  }).replace(/^(\D*1 )portioner/i, '$1portion');
}

const AMOUNT = new RegExp(`${LEADING.source}(?:\\s*${UNIT})?(?=\\s)`, 'i');

/** Delar "500 g nötfärs" i mängd och namn, så att de kan stå i var sin kolumn. */
export function splitAmount(line: string): [amount: string, name: string] {
  const amount = AMOUNT.exec(line)?.[0] ?? '';
  const name = line.slice(amount.length).trim();
  // "4 x 150 g lax" och "1 dl + 1 msk socker" läses bäst i ett stycke
  return /^(?:[x×+à]\s|[-–])/i.test(name) ? ['', line] : [amount, name];
}
