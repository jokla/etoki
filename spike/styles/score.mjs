/**
 * Spike: three numbers about a picture's first impression, for the part above the captions.
 *   node score.mjs a.png b.png ...
 * colour: Hasler & Suesstrunk's colourfulness (2003), what the CHI 2015 infographic study found to matter most;
 * span: how much of the stage the drawing reaches across; filled: how much of it is not background.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
const rows = [];
for (const file of process.argv.slice(2)) {
  const r = await page.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const w = 640, h = 360, H = 306;
    const c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(img, 0, 0, w, h);
    const d = c.getImageData(0, 0, w, H).data; const n = w * H;
    const count = new Map(); let s = [0, 0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { const rg = d[i] - d[i + 1], yb = (d[i] + d[i + 1]) / 2 - d[i + 2]; s[0] += rg; s[1] += yb; s[2] += rg * rg; s[3] += yb * yb; const k = (d[i] >> 3 << 10) | (d[i + 1] >> 3 << 5) | (d[i + 2] >> 3); count.set(k, (count.get(k) ?? 0) + 1); }
    const [mr, my] = [s[0] / n, s[1] / n];
    const colour = Math.sqrt(s[2] / n - mr * mr + s[3] / n - my * my) + 0.3 * Math.hypot(mr, my);
    const bg = [...count].sort((a, b) => b[1] - a[1])[0][0]; const b = [bg >> 10 << 3, (bg >> 5 & 31) << 3, (bg & 31) << 3];
    let x0 = w, x1 = 0, y0 = H, y1 = 0, f = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (Math.max(Math.abs(d[i] - b[0]), Math.abs(d[i + 1] - b[1]), Math.abs(d[i + 2] - b[2])) > 30) { f++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
    return { colour: Math.round(colour), 'span %': Math.round(Math.max(0, (x1 - x0) * (y1 - y0)) / n * 100), 'filled %': Math.round(f / n * 100) };
  }, `data:image/png;base64,${readFileSync(file).toString('base64')}`);
  rows.push({ picture: basename(file, '.png'), ...r });
}
console.table(rows);
await browser.close();
