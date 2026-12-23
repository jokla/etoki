// node logo/src/check.mjs (after build.mjs and `npm run build`; under a minute): what has to stay true of the Assembly
// and of its movement. Exits with 1 when something does not.
import { readFileSync } from 'node:fs';
import { glb } from './glb.mjs';
import { files } from './svg.mjs';
import { colours, row } from './shapes.mjs';
import { PARTS, refined as m } from './movement.mjs';
import { blank, make } from './explainer.mjs';
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) process.exitCode = 1; };
const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url));

const made = [await glb(), await glb()].map((bytes) => Buffer.from(bytes));
say(made[0].equals(made[1]) && made[0].equals(file('sensui.glb')) && Object.entries(files).every(([name, svg]) => file(name).toString() === `${svg}\n`), 'the GLB and the SVG files are what the source makes, and it makes the same bytes twice');

// ---- the movement ----
say(m.T >= 2 && m.T <= 4, `it takes ${m.T} s (2 to 4)`);
{
  const at = Array.from({ length: Math.round(m.T * 60) + 1 }, (_, i) => m.pose(i / 60)), flat = at.flatMap((p) => PARTS.map((k) => [k, p[k]]));
  const again = at.map((_, i) => m.pose((at.length - 1 - i) / 60)).reverse();
  say(JSON.stringify(at) === JSON.stringify(again), 'the pose depends on the time alone: asked for backwards, it gives the same numbers');
  const least = Math.min(...flat.flatMap(([, p]) => p.size)), whole = flat.every(([k, p]) => [...p.place, ...p.turn, ...p.size].every(Number.isFinite) && Math.abs(Math.hypot(...p.turn) - 1) < 1e-9 && (k === 'ball' || p.size.every((s) => s === p.size[0])));
  say(least > .1 && whole, `every Part has a place, a turn and a size at 60 samples a second; only the ball stretches, and the least size is ${least.toFixed(2)}`);
  let most = [0, '']; for (let i = 1; i < at.length; i++) for (const k of PARTS) { const d = 360 / Math.PI * Math.acos(Math.min(1, Math.abs(at[i][k].turn.reduce((s, v, j) => s + v * at[i - 1][k].turn[j], 0)))), seen = k !== 'ball' || Math.max(...at[i][k].size.map((s) => Math.abs(s - 1))) > .05 && Math.max(...at[i - 1][k].size.map((s) => Math.abs(s - 1))) > .05; if (seen && d > most[0]) most = [d, k]; }
  say(most[0] < 45, `between two samples no Part is seen to turn more than ${most[0].toFixed(0)} degrees (${most[1]}; at most 45, so that a file can turn it the right way round)`);
  // The author saw the ball jump as it left: 16 units within one frame. No Part may change its speed that suddenly; the hardest that is meant is the hull as the ball hits it, 4.6.
  const jerk = PARTS.map((k) => { let worst = [0, 0]; for (let i = 2; i < at.length; i++) { const d = Math.hypot(...[0, 1, 2].map((c) => at[i][k].place[c] - 2 * at[i - 1][k].place[c] + at[i - 2][k].place[c])); if (d > worst[0]) worst = [d, i / 60]; } return [k, ...worst]; });
  say(jerk.every(([, d]) => d < 6), `no Part jumps: from one frame to the next its step changes by at most ${jerk.map(([k, d, when]) => `${k} ${d.toFixed(1)} (at ${when.toFixed(2)} s)`).join(', ')} units (less than 6)`);
  const end = m.pose(m.T), off = Math.max(...PARTS.flatMap((k) => [Math.abs(end[k].place[0] - row[k].x), Math.abs(end[k].place[1] - row[k].up), Math.abs(end[k].place[2]), 1 - Math.abs(end[k].turn[3]) * (k === 'ball' ? 0 : 1) - (k === 'ball' ? 1 : 0)]));
  say(off < 1e-6, 'open, every letter is straight and at its place in the word');
}

// ---- the Assembly ----
/** Every colour as it is, without light: the logo as the flat drawing that its SVG files are. */
const FLAT = `extends: plain\npaper: "#ffffff"\ntones: ["${colours.ink}", "#3c93b4", "#e39a2d", "${colours.accent}", "#8d6bc4"]\n3d: { range: [0, 0], line: [0, 0], floor: { share: 0 } }\n`;
const beats = [
  ['closed', '{logo view front 0s} Look.', 1], ['word', '{logo play open} Look.', 4], ['again', '{logo play open back} Look.', 4],
  ['turned', '{logo play open} {logo view word} Look.', 4], ['home', '{logo play open back} {logo view front} Look.', 4],
];
const SIZE = [1920, 1440], looks = { flat: 'styles/extra.yaml', 'in its own colours': 'styles/sensui.yaml', diorama: 'diorama' };
const out = Object.fromEntries(await Promise.all(Object.entries(looks).map(async ([look, style], i) => [look, await make(`check-${i}`, 'snapshot', { style, beats, size: SIZE, extra: FLAT })])));
const still = (look, id) => readFileSync(`${out[look]}/snapshots/${id}.png`);
say(Object.keys(looks).every((look) => still(look, 'closed').equals(still(look, 'again')) && still(look, 'closed').equals(still(look, 'home'))), 'after `play open` and `play open back` the picture is the same bytes as before, also when the camera went along');

const { browser, page } = await blank();
for (const look of ['flat', 'in its own colours']) for (const [id, name] of [['closed', 'icon'], ['word', 'word']]) {
  const off = await page.evaluate(async ([png, svg]) => {
    const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
    const drawn = await load(`data:image/png;base64,${png}`), W = drawn.width;
    const pixels = (h, paint) => { const g = new OffscreenCanvas(W, h).getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, W, h); paint(g); return g.getImageData(0, 0, W, h).data; };
    const inked = (p, i) => p[i] + p[i + 1] + p[i + 2] < 740;
    /** The box around what is drawn, down to the first empty row: the captions are below that. */
    const boxOf = (p, h) => { let x0 = W, x1 = 0, y0 = -1, y = 0; for (; y < h; y++) { let any = false; for (let x = 0; x < W; x++) if (inked(p, (y * W + x) * 4)) { any = true; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); } if (any && y0 < 0) y0 = y; if (!any && y0 >= 0) break; } return [x0, y0, x1, y]; };
    const a = pixels(drawn.height, (g) => g.drawImage(drawn, 0, 0)), box = boxOf(a, drawn.height), high = box[3] + 4;
    const [, , vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number), flat = await load(`data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', `<svg width="${vw * 10}" height="${vh * 10}" `))}`);
    const put = ([size, x, y]) => pixels(high, (g) => { g.imageSmoothingQuality = 'high'; g.drawImage(flat, x, y, vw * size, vh * size); });
    const compare = (at) => { const b = put(at); let ink = 0, differs = 0; for (let i = 0; i < b.length; i += 4) { if (inked(b, i)) ink++; if (Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[i + k]))) > 24) differs++; } return 100 * differs / ink; };
    // Where the camera puts it is Etoki's choice, so the drawing is laid over it where it fits best: by the boxes first, and then a little to each side.
    const first = boxOf(put([W / vw, 0, 0]), high), size = W / vw * (box[2] - box[0]) / (first[2] - first[0]);
    let at = [size, box[0] - first[0] * size * vw / W, box[1] - first[1] * size * vw / W], least = compare(at);
    for (const step of [1, .5, .25, .1]) for (let better = true; better; ) { better = false; for (const move of [[step / vw, -step / 2, 0], [0, step, 0], [0, 0, step]]) for (const way of [1, -1]) { const next = at.map((v, i) => v + way * move[i]), share = compare(next); if (share < least) [at, least, better] = [next, share, true]; } }
    return least;
  }, [still(look, id).toString('base64'), files[`${name}.svg`]]);
  const own = look !== 'flat';
  say(off < (own ? 5 : 1), `${id === 'closed' ? 'closed' : 'open'}, from the front, ${look}, it is ${name}.svg: ${off.toFixed(2)} % of the inked pixels differ (${own ? 'the ball is shaded; at most 5' : 'smooth edges; the limit is 1'})`);
}
await browser.close();
