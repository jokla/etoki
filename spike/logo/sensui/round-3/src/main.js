// The page: the movements side by side or one alone, all at the same moment.
import { Stage, THREE, looks } from '../../src/engine.js';
import { all } from './stage.js';

const HOLD = .9, T = Math.max(...all.map((m) => m.T)); // how long it rests at either end before it plays again
const $ = (q) => document.querySelector(q), range = $('#moment'), out = $('output'), half = $('#half'), again = $('#again'), root = document.documentElement;
let at = 0, way = 1, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, rest = HOLD, dirty = true, last = performance.now();

$('.stages').innerHTML = all.map((m) => `<section data-id="${m.id}"><h2>${m.name}</h2><div class="stage"><canvas role="img" aria-label="${m.name}: the submarine opens into the word ETOKi"></canvas></div><div class="notes"><p>${m.note}</p></div></section>`).join('');
const views = all.map((m) => { const box = $(`[data-id="${m.id}"]`); return { m, box, stage: new Stage(box.querySelector('canvas'), m) }; });

const draw = () => { for (const v of views) if (!v.box.hidden) v.stage.draw(Math.min(at, v.m.T)); range.value = at; out.textContent = `${at.toFixed(2)} of ${T.toFixed(1)} s`; };
const label = () => { $('#play').textContent = playing && way > 0 ? 'Pause' : 'Play'; $('#back').textContent = playing && way < 0 ? 'Pause' : 'Backwards'; };
const run = (on, to = way) => { playing = on; way = to; rest = 0; label(); };
const press = (to) => () => { if (playing && way === to) return run(false); if (to > 0 ? at >= T : at <= 0) at = to > 0 ? 0 : T; run(true, to); dirty = true; };
$('#play').onclick = press(1); $('#back').onclick = press(-1);
range.max = T; range.oninput = () => { run(false); at = +range.value; dirty = true; };
label();

const radios = (id, list) => $(id).insertAdjacentHTML('beforeend', list.map(([v, text], i) => `<label><input type="radio" name="${id.slice(1)}" value="${v}"${i ? '' : ' checked'}><span>${text}</span></label>`).join(''));
radios('#which', [['all', 'Side by side'], ...all.map((m) => [m.id, m.name])]); radios('#looks', Object.keys(looks).map((k) => [k, k]));
const only = (id) => { for (const v of views) v.box.hidden = id !== 'all' && id !== v.m.id; $('.stages').classList.toggle('alone', id !== 'all'); root.style.setProperty('--n', id === 'all' ? all.length : 1); fit(); };
const paint = (look) => {
  const l = looks[look], dark = !['Colour', 'One colour'].includes(look);
  for (const [k, v] of Object.entries({ bg: l.bg, fg: dark ? '#f4f6fa' : '#16171d', dim: dark ? '#c3c9d6' : '#5c606b', rule: dark ? '#ffffff2e' : '#16171d22', grid: l.grid ? '#ffffff1c' : 'transparent' })) root.style.setProperty(`--${k}`, v);
  for (const v of views) v.stage.paint(look); dirty = true;
};
const fit = () => { for (const v of views) { const r = v.stage.canvas.getBoundingClientRect(); if (r.width) v.stage.size(r.width, r.height); } draw(); };
$('#which').onchange = (e) => only(e.target.value); $('#looks').onchange = (e) => paint(e.target.value);
paint('Colour'); only('all'); new ResizeObserver(fit).observe($('.stages'));

requestAnimationFrame(function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (playing) {
    if (rest > 0) { rest -= dt; if (rest <= 0 && (way > 0 ? at >= T : at <= 0)) { at = way > 0 ? 0 : T; rest = HOLD / 2; dirty = true; } }
    else {
      at = Math.min(T, Math.max(0, at + way * dt * (half.checked ? .5 : 1))); dirty = true;
      if (way > 0 ? at >= T : at <= 0) { if (again.checked) rest = HOLD; else run(false); }
    }
  }
  if (dirty) { dirty = false; draw(); }
  requestAnimationFrame(tick);
});
window.movement = { views, T, THREE, pause: () => run(false) }; // for check.mjs and sheet.mjs
