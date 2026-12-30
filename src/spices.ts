import { splitAmount } from './scale';

// Hellre missa en krydda än att märka något annat: hela namnet måste kännas igen, inte bara en del av det.
const SPICE = new RegExp(`^(?:${[
  '(?:flingsalt|havssalt|örtsalt|bordssalt|vitlökssalt|sellerisalt|salt)',
  '(?:[a-zåäöéè]*peppar(?:korn|blandning)?)',
  '(?:[a-zåäöéè]+(?:krydda|kryddor|kryddmix|kryddblandning)|krydd(?:or|mix|blandning)|örtkryddor|örter)',
  '(?:(?:paprika|chili|chipotle|lök|vitlöks?|ingefärs|ingefära|kanel|koriander|spiskummin|kardemumma|vanilj|saffrans?|senaps|curry)pulver)',
  '(?:chili|chipotle)(?:flakes|flingor)',
  'kummin|spiskummin|kanel(?:stång|stänger)?|kardemumma(?:kärnor|kapslar)?|muskot(?:nöt)?|(?:krydd)?nejlik(?:a|or)|saffran|gurkmeja|curry|garam masala',
  'stjärnanis|anis|fänkålsfrön|korianderfrön|senapsfrön|bockhornsklöver|sumak|sumac|zaatar|za\'atar|ras el hanout|piment|pul biber|sambal oelek|chipotle',
  'basilika|oregano|timjan|rosmarin|salvia|mejram|dragon|dill|persilja|bladpersilja|gräslök|koriander|mynta|citronmeliss|körvel|libbsticka|lagerblad|herbes de provence',
].join('|')})$`);
/** Kan vara både grönsak och krydda. Räknas som krydda bara med mått som tsk, eller om den är mald. */
const EITHER = /^(?:paprika|chili|ingefära|vitlök|lök)$/;
const DRY = /(?:^|\s)(?:torkad|mald|malen|malet|rökt)(?=\s)/;
const SMALL = /(?:krm|kryddmått|tsk|tesked(?:ar)?)$/;

const LEAD = /^(?:(?:en|ett|lite|några|någon|rikligt med|cirka|ca|efter smak|nypor?|nypa|kruk(?:a|or)|knippen?|kvist(?:ar)?|påsar?|påse|burk(?:ar)?|näv(?:e|ar)|blad|st|krm|kryddmått|tsk|msk|dl|g|färsk(?:a|t)?|torkad(?:e)?|torkat|mald(?:a)?|malen|malet|nymalen|nymald|nymalet|nymalda|grovmalen|grovmald|finmalen|hel(?:a|t)?|stött(?:a)?|krossad(?:e)?|hackad(?:e)?|finhackad(?:e)?|grovhackad(?:e)?|riven|strimlad|rökt|stark|mild|söt|grov(?:t)?|fin(?:t)?|svart|vit|grön|rosa)\s+)+/;
const TRAIL = /\s+(?:efter smak|till servering|till garnering|att garnera med|att smaka av med|blad|korn|pulver)$/;

/** Känner igen kryddor och örter, t.ex. "2 krm nymalen svartpeppar" eller "salt och peppar". */
export function isSpice(line: string): boolean {
  const [amount, rest] = splitAmount(line.trim());
  const name = rest.toLocaleLowerCase('sv').replace(/\([^)]*\)/g, ' ').split(',')[0].replace(/[.*]+$/, '').replace(/\s+/g, ' ').trim();
  const parts = name.split(/\s+(?:och|eller|samt)\s+|\s*[&+/]\s*/).filter(Boolean);
  return parts.length > 0 && parts.every((part) => {
    const core = part.replace(LEAD, '').replace(TRAIL, '');
    if (SPICE.test(part) || SPICE.test(core)) return true;
    return EITHER.test(core) && (SMALL.test(amount.trim().toLowerCase()) || DRY.test(part) || /\spulver$/.test(part));
  });
}
