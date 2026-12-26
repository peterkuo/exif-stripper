// Minimalist photo-frame + privacy slash icon for EXIF Stripper.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}
function distSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}
function distRoundRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.max(Math.abs(px - cx) - hw + r, 0);
  const dy = Math.max(Math.abs(py - cy) - hh + r, 0);
  return Math.hypot(dx, dy) - r;
}

const bg = [0x34, 0x57, 0x47];
const fg = [0xf5, 0xf3, 0xec];
const soft = [0xa8, 0xb9, 0xaf];

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const stroke = n * 0.052;
  for (let y = 0; y < n; y++) {
    const row = y * (n * 3 + 1);
    data[row] = 0;
    for (let x = 0; x < n; x++) {
      const px = (x + 0.5) / n;
      const py = (y + 0.5) / n;

      // Outer rounded photo frame
      const frameOuter = distRoundRect(px, py, 0.5, 0.5, 0.30, 0.24, 0.055);
      const frameLine = Math.abs(frameOuter) - 0.026;

      // Subtle mountain ridge inside frame
      const ridge1 = distSegment(px, py, 0.27, 0.64, 0.43, 0.47);
      const ridge2 = distSegment(px, py, 0.43, 0.47, 0.56, 0.60);
      const ridge3 = distSegment(px, py, 0.56, 0.60, 0.64, 0.52);
      const ridge4 = distSegment(px, py, 0.64, 0.52, 0.73, 0.64);
      const ridge = Math.min(ridge1, ridge2, ridge3, ridge4) - 0.021;

      // Sun dot
      const sun = Math.hypot(px - 0.63, py - 0.38) - 0.043;

      // Clean privacy diagonal cut (gap behind slash for crisp Muji separation)
      const slashDist = distSegment(px, py, 0.24, 0.76, 0.76, 0.24);
      const slashFg = slashDist - 0.032;
      const slashGap = slashDist - 0.068;

      const aa = 1.4 / n;
      const clamp01 = v => Math.max(0, Math.min(1, v));
      const cov = d => clamp01(0.5 - d / aa);

      let r = bg[0], g = bg[1], b = bg[2];
      const baseAlpha = cov(Math.min(frameLine, Math.min(ridge, sun)));
      const gapAlpha = cov(slashGap);
      const keepPhoto = baseAlpha * (1 - gapAlpha);
      const softMix = ridge < frameLine && ridge < sun ? 0.85 : 1;
      r = r * (1 - keepPhoto) + (fg[0] * softMix + soft[0] * (1 - softMix)) * keepPhoto;
      g = g * (1 - keepPhoto) + (fg[1] * softMix + soft[1] * (1 - softMix)) * keepPhoto;
      b = b * (1 - keepPhoto) + (fg[2] * softMix + soft[2] * (1 - softMix)) * keepPhoto;

      const slashAlpha = cov(slashFg);
      r = r * (1 - slashAlpha) + fg[0] * slashAlpha;
      g = g * (1 - slashAlpha) + fg[1] * slashAlpha;
      b = b * (1 - slashAlpha) + fg[2] * slashAlpha;

      void stroke;
      const off = row + 1 + x * 3;
      data[off] = Math.round(r);
      data[off + 1] = Math.round(g);
      data[off + 2] = Math.round(b);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
