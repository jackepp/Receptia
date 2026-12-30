import { expect, test } from 'vitest';
import { isSpice } from './spices';

test.each([
  'salt', 'Salt och peppar', '1 tsk salt', '2 krm nymalen svartpeppar', 'salt & peppar efter smak', '1 msk tacokrydda', '1 påse tacokrydda',
  '2 tsk paprikapulver', '1 tsk rökt paprika', '1 tsk spiskummin', '1/2 tsk mald ingefära', '1 kruka basilika', '0,5 dl hackad dill', '2 lagerblad',
  '1 tsk torkad oregano', 'Flingsalt', '1 krm chiliflakes', '1 nypa saffran', 'salt, peppar', 'Tacokrydda', '1 kanelstång', '1 tsk kanel (malen)',
])('krydda: %s', (line) => expect(isSpice(line)).toBe(true));

test.each([
  '600 g laxfilé', '1 paprika', '2 röda paprikor', '1 röd chili', '2 vitlöksklyftor', '1 gul lök', '30 g färsk ingefära', '500 g nötfärs', 'Tacofärs',
  '1 burk saltgurka', '50 g osaltat smör', '2 tsk bakpulver', '1 tsk vaniljsocker', '100 g pepparrot', '1 msk pepparrot', '200 g kryddost', 'Dillchips',
  '1 påse salta jordnötter', 'olivolja, salt och peppar', 'kyckling med timjan', '1 purjolök', '2 dl vatten', 'Till såsen:', '', '3 msk olja',
])('inte krydda: %s', (line) => expect(isSpice(line)).toBe(false));
