// Ritar public/icon.png (en tallrik) utan extra beroenden: node scripts/make-icon.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const N = 512, bg = [184, 74, 42], fg = [255, 248, 238], raw = Buffer.alloc(N * (N * 3 + 1));
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const d = Math.hypot(x - 255.5, y - 255.5);
  const cover = (r) => Math.max(0, Math.min(1, r - d + 0.5));
  const a = cover(170) - cover(122) + cover(108);
  for (let c = 0; c < 3; c++) raw[y * (N * 3 + 1) + 1 + x * 3 + c] = Math.round(bg[c] + (fg[c] - bg[c]) * a);
}
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 2;
writeFileSync('public/icon.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
