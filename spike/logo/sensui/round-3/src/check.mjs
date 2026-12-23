// node check.mjs (after build.mjs): what has to stay true while the movement is refined. Exits with 1 when something
// does not. The checks and their limits are those of ../../src/check.mjs, with new ones for the K, the poses and the page.
import { icon } from '../../src/icon.mjs';
import { colours as c, row } from '../../../../../logo/src/shapes.mjs';
import { openPage } from './open-page.mjs';
import { cover } from './cover.mjs';
import { refined as m, PARTS } from '../../../../../logo/src/movement.mjs';
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) process.exitCode = 1; };

// ---- the poses, without a page ----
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

// ---- the page ----
const { browser, page, bad } = await openPage();
const svg = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">${icon(c.ink, c.accent)}</svg>`)}`;
const r = await page.evaluate(async (svg) => {
  const { m: logo, stage } = movement.views.find((v) => v.m.id === 'refined'), pose = logo.pose, T = logo.T, N = 1024;
  const pixels = async (src, w, h) => { const i = new Image(); i.src = src; await i.decode(); const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(i, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  // 1. Closed, seen as the icon's own square, it is the icon; and it is so again after opening and closing.
  stage.paint('Colour'); stage.size(N, N, 1); logo.pose = (t, p) => ({ ...pose(t, p), high: 100, wide: 100 });
  stage.draw(0); const first = await pixels(stage.canvas.toDataURL(), N, N); for (const t of [1, T, 2]) stage.draw(t); stage.draw(0); const again = await pixels(stage.canvas.toDataURL(), N, N); logo.pose = pose;
  const flat = await pixels(svg, N, N); let ink = 0, differs = 0, changed = 0;
  for (let i = 0; i < flat.length; i += 4) { const d = (a, b) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[i + k]))); if (flat[i] + flat[i + 1] + flat[i + 2] < 740) ink++; if (d(flat, first) > 24) differs++; if (d(first, again) > 0) changed++; }
  // 2. Nothing touches the edge of the frame, wide or narrow.
  const outside = [];
  for (const [w, h] of [[440, 200], [270, 200]]) { stage.size(w, h, 1);
    for (let t = 0; t <= T; t += .05) { stage.draw(t); const d = await pixels(stage.canvas.toDataURL(), w, h); let n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x += y === 0 || y === h - 1 ? 1 : w - 1) { const i = (y * w + x) * 4; if (d[i] + d[i + 1] + d[i + 2] < 600) n++; } if (n > 1) outside.push(`${w}x${h} at ${t.toFixed(2)} s`); } }
  // 3. How the letters and the ball move on the screen, in % of the frame's height.
  stage.size(440, 200, 1); const dt = .02, frames = [], { E, T: Tee, O, K, i, ball } = stage.made, pieces = { E, T: Tee, O, K, i };
  for (let t = 0; t <= T + 1e-9; t += dt) { stage.draw(t); stage.scene.updateMatrixWorld(true); const px = 100 / (stage.cam.top - stage.cam.bottom), f = { ball: [[ball.matrixWorld.elements[12] * px, ball.matrixWorld.elements[13] * px]] };
    for (const k in pieces) { const g = pieces[k].children[0].geometry; g.computeBoundingBox(); const b = g.boundingBox; f[k] = [[b.min.x, b.min.y], [b.max.x, b.max.y], [b.min.x, b.max.y], [b.max.x, b.min.y]].map(([x, y]) => { const v = b.min.clone().set(x, y, 0).applyMatrix4(pieces[k].matrixWorld); return [v.x * px, v.y * px]; }); }
    frames.push(f); }
  const step = (k, n) => frames[n][k].reduce((s, q, j) => s + Math.hypot(q[0] - frames[n - 1][k][j][0], q[1] - frames[n - 1][k][j][1]), 0) / frames[n][k].length;
  const way = (k, a, b) => { let s = 0; for (let n = Math.max(1, Math.round(a / dt)); n < Math.min(frames.length, Math.round(b / dt)); n++) s += step(k, n); return s; };
  let slowest = [Infinity, 0]; for (let t = .7; t < 1.7; t += dt) { const v = Object.keys(pieces).reduce((s, k) => s + way(k, t, t + .1), 0) / 5 / .1; if (v < slowest[0]) slowest = [v, t]; }
  return { differs: 100 * differs / ink, changed, outside, ball: way('ball', 0, T + 1), slowest, end: Object.keys(pieces).map((k) => [k, way(k, 2.45, T + 1)]) };
}, svg);
say(r.differs < 1, `closed, it is the icon: ${r.differs.toFixed(2)} % of the inked pixels differ (smooth edges; the limit is 1)`);
say(r.changed === 0, `after opening and closing, ${r.changed} pixels have changed`);
say(!r.outside.length, `nothing leaves the frame${r.outside.length ? `, except ${r.outside.join(', ')}` : ', wide or narrow'}`);
say(r.slowest[0] > 15, `the letters never stand still: their slowest 0.1 s between 0.7 and 1.7 s is ${r.slowest[0].toFixed(0)} % of the height a second, at ${r.slowest[1].toFixed(2)} s (at least 15)`);
say(r.end.every(([, v]) => v > 5), `all letters rock at the end: from 2.45 s they move ${r.end.map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')} % of the height (each at least 5)`);
say(r.ball < 260, `the ball's way is ${r.ball.toFixed(0)} % of the height (at most 260; the author found 311 too long)`);

// ---- the K, and when all letters are free, for both movements ----
const seen = (await page.evaluate(cover, .02)).map((v) => {
  const forming = v.at.filter((x) => x.t >= v.called - 1e-9), worst = ['E', 'T', 'O'].map((k) => forming.reduce((a, x) => (x.by[k] > a[1] ? [k, x.by[k], x.t] : a), [k, 0, 0]));
  const late = v.at.filter((x) => Math.max(...Object.values(x.hidden)) > 10).at(-1).t + .02, over = forming.filter((x) => Math.max(...Object.values(x.by)) > 1);
  return { ...v, worst, late, over, tell: `${worst.map(([k, p, t]) => `${k} ${p.toFixed(0)}${p > .5 ? ` (at ${t.toFixed(2)} s)` : ''}`).join(', ')} %` };
}), [was, now] = ['first', 'refined'].map((id) => seen.find((v) => v.id === id));
say(now.worst.every(([, p]) => p <= 1), `while the word forms, the K covers at most ${now.tell} of what else could be seen of each (at most 1). In the first movement: ${was.tell}, for ${(was.over.length * .02).toFixed(2)} s`);
say(now.late <= was.late, `from ${now.late.toFixed(2)} s on, every letter has at least 90 % of itself uncovered; in the first movement from ${was.late.toFixed(2)} s`);

// ---- the buttons ----
const read = async () => parseFloat(await page.locator('output').textContent()), set = (v) => page.locator('#moment').fill(String(v));
await set(1.5); await page.waitForTimeout(100); const slid = await read();
await page.click('#back'); await page.waitForTimeout(400); await page.click('#back'); const backwards = await read();
await page.click('#play'); await page.waitForFunction(() => parseFloat(document.querySelector('output').textContent) > 1.2, null, { timeout: 8000 }); await page.click('#play');
await page.locator('label', { hasText: 'Refined' }).click(); const shown = await page.locator('canvas:visible').count();
await page.setViewportSize({ width: 375, height: 740 }); await page.locator('label', { hasText: 'Side by side' }).click(); await page.waitForTimeout(100);
const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
say(slid === 1.5 && backwards < 1.5 && shown === 1 && fits, 'the slider, playing forwards and backwards and one movement alone work, and the page fits a phone 375 wide');
await browser.close();

const light = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const least = Math.min(contrast(c.ink, '#ffffff'), contrast(c.accent, '#ffffff'), contrast(c.night, '#14151a'), contrast(c.nightAccent, '#14151a'));
say(least >= 3, `every colour has a contrast of at least 3 on its background: the least is ${least.toFixed(1)}`);
say(!bad.length, bad.length ? bad.join('\n') : 'no errors, no network requests');
