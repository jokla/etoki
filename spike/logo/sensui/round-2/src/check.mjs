// node check.mjs: what can be measured of the drawings. Exits with 1 when something does not hold.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { drawings, views } from './all.mjs';
import { pairs, paper } from './colours.mjs';
import { iconSvg, smallSvg, wordSvg } from './draw.mjs';
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) process.exitCode = 1; };

const light = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
for (const p of pairs) {
  const c = ['light', 'dark'].flatMap((on) => p[on].map((colour) => contrast(colour, paper[on])));
  say(c.every((v) => v >= 3), `${p.name}: contrast ${c.slice(0, 2).map((v) => v.toFixed(1)).join(' and ')} on white, ${c.slice(2).map((v) => v.toFixed(1)).join(' and ')} on dark (letters and ball, at least 3)`);
}

const browser = await chromium.launch(), page = await browser.newPage(), asks = [];
page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) asks.push(r.url()); }); page.on('pageerror', (e) => asks.push(e.message));
await page.goto(new URL('../drawings.html', import.meta.url).href); await page.waitForTimeout(300);
say(!asks.length, asks.length ? asks.join('\n') : 'the page has no errors and asks the network for nothing');

for (const d of drawings) {
  const letters = (s) => [...s.matchAll(/data-letter="(\w)"[^>]* d="([^"]+)"/g)].map((m) => m[1] + m[2]).join('\n');
  const a = iconSvg(d, '#000', '#000'), b = wordSvg(d, '#000', '#000');
  say(letters(a) === letters(b) && letters(a).split('\n').length === 5, `${d.name}: icon and word are made of the same five outlines`);
  const file = (kind) => readFileSync(new URL(`../svg/${d.name.toLowerCase()}-${kind}-mono.svg`, import.meta.url), 'utf8').trim();
  say(file('icon') === a && file('word') === b && file('16px') === smallSvg(d, '#000', '#000'), `${d.name}: the SVG files are those of its outlines`);
}
// Closed: the light areas inside the picture. There must be one, the whole porthole, and no slits between the letters.
// Open: how dark each letter looks, as the darkest place of the word when blurred by a quarter of its height.
const looks = await page.evaluate(async (list) => {
  const read = async (svg, w, h, blur = 0) => { const i = new Image(); i.src = `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', `<svg width="${w}" height="${h}"`))}`; await i.decode(); const g = new OffscreenCanvas(w, h).getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); if (blur) g.filter = `blur(${blur}px)`; g.drawImage(i, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  return Promise.all(list.map(async ({ icon, word }) => {
    const N = 1000, holes = (d) => { const seen = new Uint8Array(N * N), areas = [];
    for (let s = 0; s < N * N; s++) { if (seen[s] || d[s * 4] < 40) continue; const todo = [s]; let n = 0; seen[s] = 1;
      while (todo.length) { const i = todo.pop(), x = i % N; n++; for (const j of [x && i - 1, x < N - 1 && i + 1, i - N, i + N]) if (j > 0 && j < N * N && !seen[j] && d[j * 4] >= 40) { seen[j] = 1; todo.push(j); } }
      areas.push(n); }
      return areas; };
    const d = await read(icon, N, N), areas = holes(d), alone = holes(await read(icon.replace(/<path data-letter="[^O]"[^>]*>/g, ''), N, N)); let edge = 0;
    for (let i = 0; i < N * N; i++) { const x = i % N, y = (i - x) / N; if ((!x || !y || x === N - 1 || y === N - 1) && d[i * 4] < 250) edge++; }
    const [bx, by, bw, bh] = word.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number), k = 8, w = Math.round(bw * k), h = Math.round(bh * k), e = await read(word, w, h, 9 * k);
    const box = document.createElement('div'); box.innerHTML = word; document.body.append(box); const svg = box.firstChild; svg.setAttribute('width', w); svg.setAttribute('height', h); svg.style.maxWidth = 'none'; const o = svg.getBoundingClientRect();
    const paths = [...svg.querySelectorAll('path')], dark = paths.map((p) => { const r = p.getBoundingClientRect(); let m = 255; for (let y = Math.round(r.top - o.top); y < r.bottom - o.top; y++) for (let x = Math.round(r.left - o.left); x < r.right - o.left; x++) m = Math.min(m, e[(y * w + x) * 4]); return [p.getAttribute('d'), +(1 - m / 255).toFixed(2)]; });
    box.remove(); return { edge, areas, alone, dark };
  }));
}, views.map((v) => ({ icon: v.icon('#000', '#000'), word: v.word('#000', '#000') })));
await browser.close();
looks.forEach(({ edge, areas, alone, dark }, i) => {
  const { name, letters } = views[i];
  if (!letters) return console.log(`      ${name}, to compare: O ${dark.at(-1)[1]}, the others ${dark.slice(0, -1).map((x) => x[1]).join(', ')}`);
  const of = Object.fromEntries(dark.map(([d, v]) => [Object.keys(letters).find((k) => letters[k] === d), v]));
  say(!edge && areas.length === 2 && Math.abs(areas[1] - alone[1]) < 30, `${name}: closed, it is inside its square, and its porthole is the only hole, with no letter in it`);
  say(of.O <= Math.max(of.T, of.K, of.E), `${name}: the O is no darker than its neighbours: E ${of.E}, T ${of.T}, O ${of.O}, K ${of.K}`);
});
