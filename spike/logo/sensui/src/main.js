// The page: Sensui on a stage with a slider, the colours to try, and the icon at real sizes.
import { Stage, looks } from './engine.js';
import { icon } from './icon.mjs';
import { sensui } from './sensui.js';

const SHUT = 1.1, OPEN = 1.8, { T, colours: c } = sensui, CLOSE = T * .82, TOTAL = SHUT + T + OPEN + CLOSE; // closing is a little quicker
const $ = (q) => document.querySelector(q), canvas = $('canvas'), play = $('button'), range = $('#moment'), out = $('output');
const stage = new Stage(canvas, sensui);
let at = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, dirty = true, from = null, last = performance.now();

/** From a moment of the whole loop to a moment of the opening, and what to call it. */
const where = (x) => x < SHUT ? [0, 'Closed'] : (x -= SHUT) < T ? [x, 'Opening'] : (x -= T) < OPEN ? [T, 'Open'] : [Math.max(0, T * (1 - (x - OPEN) / CLOSE)), 'Closing'];
const draw = () => { const [t, name] = where(at); stage.draw(t); range.value = at; out.textContent = name.endsWith('ing') ? `${name} ${t.toFixed(2)} s` : name; };
const run = (on) => { playing = on; play.textContent = on ? 'Pause' : 'Play'; };
range.max = TOTAL; run(playing);
play.onclick = () => run(!playing);
range.oninput = () => { run(false); at = Math.min(+range.value, TOTAL - .001); dirty = true; };
// Drag to look round it; let go and it faces you again.
canvas.onpointerdown = (e) => { from = [e.clientX - stage.drag[0] * 2.5, e.clientY - stage.drag[1] * 2.5]; canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = (e) => { if (from) { stage.drag = [(e.clientX - from[0]) / 2.5, Math.max(-80, Math.min(80, (e.clientY - from[1]) / 2.5))]; dirty = true; } };
canvas.onpointerup = canvas.onpointercancel = () => { from = null; };

const svg = (px, a, b) => `<svg width="${px}" height="${px}" viewBox="0 0 100 100" aria-hidden="true">${icon(a, b)}</svg>`;
$('.sizes').innerHTML = `<div class="on-light">${[96, 32, 16].map((px) => svg(px, c.ink, c.accent)).join('')}${[32, 16].map((px) => svg(px, '#000', '#000')).join('')}</div><div class="on-dark">${[96, 32, 16].map((px) => svg(px, c.night, c.nightAccent)).join('')}${[32, 16].map((px) => svg(px, '#fff', '#fff')).join('')}</div>`;
const paint = (look) => {
  const l = looks[look], dark = !['Colour', 'One colour'].includes(look), st = document.documentElement.style;
  for (const [k, v] of Object.entries({ bg: l.bg, fg: dark ? '#f4f6fa' : '#16171d', dim: dark ? '#c3c9d6' : '#5c606b', rule: dark ? '#ffffff2e' : '#16171d22', grid: l.grid ? '#ffffff1c' : 'transparent' })) st.setProperty(`--${k}`, v);
  stage.paint(look); dirty = true;
};
$('#looks').insertAdjacentHTML('beforeend', Object.keys(looks).map((k, i) => `<label><input type="radio" name="look" value="${k}"${i ? '' : ' checked'}><span>${k}</span></label>`).join(''));
$('#looks').onchange = (e) => paint(e.target.value);
paint('Colour');
new ResizeObserver(() => { const r = canvas.getBoundingClientRect(); stage.size(r.width, r.height); draw(); }).observe(canvas);
requestAnimationFrame(function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!from && (stage.drag[0] || stage.drag[1])) { stage.drag = stage.drag.map((v) => (Math.abs(v) < .1 ? 0 : v * .86)); dirty = true; }
  if (playing) { at = (at + dt) % TOTAL; dirty = true; }
  if (dirty) { dirty = false; draw(); }
  requestAnimationFrame(tick);
});
window.sensui = { stage, logo: sensui, pause: () => run(false) }; // for check.mjs and sheet.mjs
