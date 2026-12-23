// node check.mjs (after build.mjs): what has to stay true while Sensui is refined. Exits with 1 when something does not.
import { icon } from './icon.mjs';
import { colours as c } from './shapes.mjs';
import { openPage } from './open-page.mjs';
const { browser, page, bad } = await openPage();
const svg = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">${icon(c.ink, c.accent)}</svg>`)}`;
const r = await page.evaluate(async (svg) => {
  const { stage, logo } = sensui, pose = logo.pose, T = logo.T, N = 1024;
  const pixels = async (src, w, h) => { const i = new Image(); i.src = src; await i.decode(); const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(i, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  // 1. Closed, seen as the icon's own square, it is the icon; and it is so again after opening.
  stage.paint('Colour'); stage.size(N, N, 1); logo.pose = (t, m) => ({ ...pose(t, m), high: 100, wide: 100 });
  stage.draw(0); const first = await pixels(stage.canvas.toDataURL(), N, N); stage.draw(T); stage.draw(0); const again = await pixels(stage.canvas.toDataURL(), N, N); logo.pose = pose;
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
await browser.close();
const light = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const least = Math.min(contrast(c.ink, '#ffffff'), contrast(c.accent, '#ffffff'), contrast(c.night, '#14151a'), contrast(c.nightAccent, '#14151a'));
const say = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); if (!ok) process.exitCode = 1; };
say(r.differs < 1, `closed, it is the icon: ${r.differs.toFixed(2)} % of the inked pixels differ (smooth edges; the limit is 1)`);
say(r.changed === 0, `after opening and closing, ${r.changed} pixels have changed`);
say(!r.outside.length, `nothing leaves the frame${r.outside.length ? `, except ${r.outside.join(', ')}` : ', wide or narrow'}`);
say(r.slowest[0] > 15, `the letters never stand still: their slowest 0.1 s between 0.7 and 1.7 s is ${r.slowest[0].toFixed(0)} % of the height a second, at ${r.slowest[1].toFixed(2)} s (at least 15)`);
say(r.end.every(([, v]) => v > 5), `all letters rock at the end: from 2.45 s they move ${r.end.map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')} % of the height (each at least 5)`);
say(r.ball < 260, `the ball's way is ${r.ball.toFixed(0)} % of the height (at most 260; the author found 311 too long)`);
say(least >= 3, `every colour has a contrast of at least 3 on its background: the least is ${least.toFixed(1)}`);
say(!bad.length, bad.length ? bad.join('\n') : 'no errors, no network requests');
