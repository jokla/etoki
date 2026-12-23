/** The measurements that need a real phone, in one page: `node phone.mjs` makes it. */
import * as THREE from 'three';
import { DEFAULTS, recipe } from './part.ts';
import { fades } from './plugin.ts';
import { eachFrame, load, perFrame, stand } from './scene.ts';
import { GpuMesher, Marcher, meshOnCpu } from './sdf.ts';
import { openManifold } from './solids.ts';

declare const DATA: Record<'camera' | 'arm' | 'manifold', string>;
const bytes = (name: keyof typeof DATA) => Uint8Array.from(atob((document.getElementById(name) as HTMLScriptElement).textContent!), (c) => c.charCodeAt(0)).buffer;
const [W, H] = [1280, 720];
const now = () => performance.now();
const median = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1]!;
const again = async (run: (i: number) => unknown) => { const all: number[] = []; for (let i = 0; i < 5; i++) { const t = now(); await run(i); all.push(now() - t); } return median(all); };
const change = (i: number) => recipe({ ...DEFAULTS, width: 100 + i });

const results: Record<string, unknown> = { version: 2 };
async function mesh(name: 'camera' | 'arm') {
  const s = await stand('WebGLRenderer', await load(bytes(name)), W, H);
  const draw = (i: number) => s.draw(i * 0.05);
  const ms = await eachFrame(draw, s.finish);
  results[`${name} many at once`] = Number((await perFrame(draw, s.finish)).toFixed(2));
  s.renderer.dispose(); s.renderer.forceContextLoss();
  return ms;
}
async function march(columns: number, rows: number) {
  const marcher = new Marcher(Object.assign(document.createElement('canvas'), { width: W, height: H }));
  const r = recipe({ ...DEFAULTS, columns, rows });
  const compile = marcher.compile(r, false);
  const draw = (i: number) => marcher.draw(r, [Math.sin(i * 0.02) * 150, -Math.cos(i * 0.02) * 150, 110]);
  const ms = await eachFrame(draw, () => marcher.finish());
  results[`march ${columns * rows} many at once`] = Number((await perFrame(draw, () => marcher.finish())).toFixed(2));
  results[`march ${columns * rows} compile`] = Math.round(compile);
  marcher.gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { ms, compile };
}
async function compute() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('no WebGPU here');
  const device = await adapter.requestDevice();
  const mesher = new GpuMesher(device, recipe(DEFAULTS), 128);
  await mesher.compile(recipe(DEFAULTS));
  mesher.run(recipe(DEFAULTS)); await device.queue.onSubmittedWorkDone();
  const ms = await again(async (i) => { for (let k = 0; k < 5; k++) mesher.run(change(i + k)); await device.queue.onSubmittedWorkDone(); });
  device.destroy();
  return ms / 5;
}
let fade: Promise<{ warming: number; steps: Record<string, [number, number]> }> | undefined;
const faded = async (warm: boolean) => { const made = await fades(bytes('camera'), W, H, warm); results[warm ? 'steps prepared' : 'steps'] = Object.fromEntries(Object.entries(made.steps).map(([name, [ms]]) => [name, Math.round(ms)])); results[warm ? 'preparing' : 'not prepared'] = Math.round(made.warming); return made; };

/** What is measured, why, and in which words. Below `good` it is smooth; above `bad` it is not usable. */
const TESTS: { id: string; name: string; good: number; bad: number; run(): Promise<number> }[] = [
  { id: 'camera', name: 'Mesh, camera (31 thousand triangles): one frame', good: 16, bad: 33, run: () => mesh('camera') },
  { id: 'arm', name: 'Mesh, robot arm (530 thousand triangles): one frame', good: 16, bad: 33, run: () => mesh('arm') },
  { id: 'march11', name: 'Ray-marched shape, 11 solids: one frame', good: 16, bad: 33, run: async () => (await march(1, 1)).ms },
  { id: 'march50', name: 'Ray-marched shape, 50 solids: one frame', good: 16, bad: 33, run: async () => (await march(8, 5)).ms },
  { id: 'fade', name: "Etoki's first fade: how long the picture freezes", good: 50, bad: 150, run: async () => (await (fade = faded(false))).steps['first fade, all Parts']![0] },
  { id: 'xray', name: "Etoki's first xray: how long the picture freezes", good: 50, bad: 150, run: async () => (await fade!).steps['first xray']![0] },
  { id: 'warmed', name: 'The first fade again, with shaders prepared', good: 50, bad: 150, run: async () => (await faded(true)).steps['first fade, all Parts']![0] },
  { id: 'manifold', name: 'New size of a part, exact (Manifold)', good: 33, bad: 200, run: async () => { const make = await openManifold(bytes('manifold')); make(DEFAULTS); return again((i) => make({ ...DEFAULTS, width: 100 + i })); } },
  { id: 'cpu', name: 'New size of a part, 64-cell grid on the processor', good: 33, bad: 200, run: async () => { meshOnCpu(recipe(DEFAULTS), 64); return again((i) => meshOnCpu(change(i), 64)); } },
  { id: 'compute', name: 'New size of a part, 128-cell grid with WebGPU', good: 33, bad: 200, run: compute },
];

const $ = (id: string) => document.getElementById(id)!;
const rows = new Map(TESTS.map((t) => {
  const row = document.createElement('li');
  row.innerHTML = '<span></span><b>–</b><i><u></u></i>';
  row.querySelector('span')!.textContent = t.name;
  $('tests').append(row);
  return [t.id, row];
}));
const status = (text: string) => { $('status').textContent = text; };
const rest = () => new Promise((r) => setTimeout(r, 150));

async function all() {
  ($('run') as HTMLButtonElement).disabled = true;
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  Object.assign(results, { when: new Date().toString(), browser: navigator.userAgent, card: gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'no WebGL2', webgpu: 'gpu' in navigator, pixelRatio: devicePixelRatio });
  for (const [i, t] of TESTS.entries()) {
    status(`Measuring ${i + 1} of ${TESTS.length}`);
    await rest();
    const row = rows.get(t.id)!;
    const figure = row.querySelector('b')!;
    try {
      const ms = await t.run();
      results[t.id] = Number(ms.toFixed(2));
      figure.textContent = `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
      row.className = ms <= t.good ? 'good' : ms <= t.bad ? 'fair' : 'bad';
      row.querySelector('u')!.style.width = `${Math.min(100, Math.max(2, (100 * Math.log1p(ms)) / Math.log1p(2000)))}%`;
    } catch (error) { results[t.id] = String((error as Error).message); figure.textContent = (error as Error).message.slice(0, 60); row.className = 'none'; }
  }
  $('out').textContent = JSON.stringify(results, null, 1);
  status('Done. Copy the results and send them to Claude.');
  $('after').hidden = false;
  ($('run') as HTMLButtonElement).disabled = false;
}
/** The arm turning on screen for three minutes: whether the phone gets slower as it warms up. */
async function heat() {
  ($('heat') as HTMLButtonElement).disabled = true;
  const s = await stand('WebGLRenderer', await load(bytes('arm')), W, H);
  $('stage').replaceChildren(s.renderer.domElement);
  const rates: number[] = [];
  const start = now();
  let [from, frames] = [start, 0];
  await new Promise<void>((done) => { const tick = () => {
    s.draw((now() - start) / 3000); frames++;
    if (now() - from >= 10_000) { rates.push(Math.round((frames * 1000) / (now() - from))); from = now(); frames = 0; status(`Frames a second, every ten seconds: ${rates.join(', ')}`); }
    if (now() - start > 181_000) done(); else requestAnimationFrame(tick);
  }; tick(); });
  results.heat = rates;
  $('out').textContent = JSON.stringify(results, null, 1);
  $('after').hidden = false;
  s.renderer.dispose();
  ($('heat') as HTMLButtonElement).disabled = false;
}
const failed = (error: unknown) => status(`Stopped: ${(error as Error).message}`);
$('run').onclick = () => void all().catch(failed);
$('heat').onclick = () => void heat().catch(failed);
$('copy').onclick = () => void navigator.clipboard.writeText($('out').textContent!).then(() => status('Copied.'), () => { getSelection()!.selectAllChildren($('out')); status('Selected: copy it by hand.'); });
status(`Ready. three.js ${THREE.REVISION}.`);
