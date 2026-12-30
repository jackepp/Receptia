// En del sajter skickar mellanrubriker ("Köttfärssås") som vanliga rader. Här känns de igen
// och får ett kolon på slutet, vilket är så appen markerar rubriker.

const DIGIT = /[\d½¼¾⅓⅔⅛]/;
const looksLikeTitle = (s: string): boolean =>
  /^\p{Lu}/u.test(s) && !DIGIT.test(s) && !/[.,;!?()]/.test(s) && s.length <= 40 && s.split(/\s+/).length <= 5;
const isHeading = (s: string): boolean => s.endsWith(':');
const COMMON = /^(till|för|topping|servering|garnering|tillbehör|sås|deg|fyllning|glasyr|dressing|marinad|smet|botten|kräm|sallad)(\s|$)/i;

/** En rubrik måste följas av något som inte självt ser ut som en rubrik. */
const leads = (items: string[], i: number): boolean =>
  i + 1 < items.length && !isHeading(items[i + 1]) && !looksLikeTitle(items[i + 1]);

export function markHeadings<T extends { ingredients: string[]; steps: string[] }>(recipe: T): T {
  const { ingredients, steps } = recipe;
  // Bara om stegen annars är hela meningar går en rad utan punkt att tolka som rubrik
  const sentences = steps.filter((s) => /[.!?)]$/.test(s)).length;
  const stepTitle = steps.map((s, i) => looksLikeTitle(s) && !isHeading(s) && leads(steps, i) && sentences * 2 > steps.length);
  const titles = new Set(steps.filter((s, i) => stepTitle[i] || isHeading(s)).map((s) => s.replace(/:$/, '').toLocaleLowerCase('sv')));
  // Skriver sajten "salt" med liten bokstav är stor bokstav ett tecken på rubrik. Annars krävs mer.
  const lowercaseStyle = ingredients.some((s) => !DIGIT.test(s) && /^\p{Ll}/u.test(s));
  const ingredientTitle = ingredients.map((s, i) => looksLikeTitle(s) && !isHeading(s) && leads(ingredients, i)
    && (lowercaseStyle || titles.has(s.toLocaleLowerCase('sv')) || COMMON.test(s)));
  return {
    ...recipe,
    ingredients: ingredients.map((s, i) => (ingredientTitle[i] ? `${s}:` : s)),
    steps: steps.map((s, i) => (stepTitle[i] ? `${s}:` : s)),
  };
}
