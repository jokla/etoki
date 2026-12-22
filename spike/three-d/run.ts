/**
 * Spike: can an exploding 3D Assembly and imported Footage go into Etoki's videos, repeatably?
 *
 *   npm run spike:three-d -- look        # stills on the GPU, to judge the look
 *   npm run spike:three-d -- film [gpu]  # the 9 s film, software-rendered unless "gpu"
 *   npm run spike:three-d -- repeat      # same pixels in two browsers, in a different order?
 *   npm run spike:three-d -- glass       # what refracting lenses cost in software
 *   npm run spike:three-d -- footage     # does decoding an H.264 file hit the exact frame, repeatably?
 */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { OcctKernel } from 'occt-wasm';
import { chromium } from 'playwright';
import { cameraStep } from './camera.ts';
import type { SpikePage } from './page.ts';

const out = join(process.cwd(), 'out/spike/three-d');
mkdirSync(out, { recursive: true });
const file = (name: string) => join(out, name);
const GPU = ['--enable-gpu', '--use-angle=gl-egl', '--ignore-gpu-blocklist'];
const [mode = 'look', option] = process.argv.slice(2);

if (!existsSync(file('camera.glb'))) {
  const step = await cameraStep();
  writeFileSync(file('camera.step'), step);
  const kernel = await OcctKernel.init();
  const doc = kernel.importXCAFFromSTEP(step.toString('latin1'));
  writeFileSync(file('camera.glb'), doc.exportGLTF({ linearDeflection: 0.03, angularDeflection: 0.2 }));
}

const BITS = 8;
if (mode === 'footage') {
  // B-frames and a long keyframe interval: the awkward case for seeking.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=1280x720:r=30:d=6', '-vf', `geq=lum='16+219*mod(floor(N/pow(2,floor(X*${BITS}/W))),2)':cb=128:cr=128`, '-c:v', 'libx264', '-bf', '3', '-g', '90', '-pix_fmt', 'yuv420p', file('footage.mp4')]);
}

const bundle = await build({ entryPoints: [join(process.cwd(), 'spike/three-d/page.ts')], bundle: true, minify: true, format: 'iife', write: false, target: 'es2022' });
const script = bundle.outputFiles[0]!.text;
const server = createServer((req, res) => {
  if (req.url === '/camera.glb' || req.url === '/footage.mp4') return void res.end(readFileSync(file(req.url.slice(1))));
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<!doctype html><meta charset="utf-8"><script>${script.replace(/<\/script/gi, '<\\/script')}</script>`);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

async function open(args: string[]) {
  const browser = await chromium.launch({ args });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
  await page.goto(url);
  return { page, close: () => browser.close() };
}
const shuffled = (list: number[]) => list.map((v, i) => [(i * 7919) % 104729, v] as const).sort((a, b) => (a[0] % 97) - (b[0] % 97)).map(([, v]) => v);

if (mode === 'look') {
  const { page, close } = await open(GPU);
  const { frames, triangles } = await page.evaluate(() => window.etoki3d.frames([0.5, 2.6, 4.2, 6.3], true));
  frames.forEach((f) => writeFileSync(file(`still-${f.t}.png`), Buffer.from(f.png!, 'base64')));
  console.log(`${Math.round(triangles)} triangles; page code ${Math.round(script.length / 1024)} KB; GLB ${Math.round(readFileSync(file('camera.glb')).length / 1024)} KB`);
  await close();
} else if (mode === 'film') {
  const { page, close } = await open(option === 'gpu' ? GPU : []);
  const result = await page.evaluate(() => window.etoki3d.film(30));
  const name = `camera-${option === 'gpu' ? 'gpu' : 'software'}.mp4`;
  writeFileSync(file(name), Buffer.from(result.mp4, 'base64'));
  console.log(`${name}: ${result.msPerFrame.toFixed(1)} ms per frame, everything included`);
  await close();
} else if (mode === 'repeat') {
  const times = Array.from({ length: 24 }, (_, i) => (i * 11) / 30);
  const run = async (order: number[]) => { const { page, close } = await open([]); const r = await page.evaluate((t) => window.etoki3d.frames(t, false), order); await close(); return new Map(r.frames.map((f) => [f.t, f.hash])); };
  const [a, b] = await Promise.all([run(times), run(shuffled(times))]);
  console.log(`software frames identical in two browsers, second one out of order: ${times.filter((t) => a.get(t) === b.get(t)).length}/${times.length}`);
} else if (mode === 'glass') {
  for (const glass of [true, false]) {
    const { page, close } = await open([]);
    const r = await page.evaluate((g) => window.etoki3d.frames([0, 0.5, 1, 2, 3, 4, 4.2, 5, 6, 6.5, 7.5, 8.5], false, g), glass);
    const ms = r.frames.slice(1).map((f) => f.ms); // the first frame compiles the shaders
    console.log(`${glass ? 'refracting' : 'plain see-through'} lenses: ${(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(0)} ms per frame, hashing included`);
    await close();
  }
} else if (mode === 'footage') {
  // Just after each frame's start, so rounding cannot pick the frame before.
  const times = Array.from({ length: 60 }, (_, i) => (i * 3) / 30 + 0.001);
  const run = async (order: number[], args: string[]) => { const { page, close } = await open(args); const r = await page.evaluate(([t, b]) => window.etoki3d.footage(t, b), [order, BITS] as const); await close(); return r; };
  const [a, b] = await Promise.all([run(times, []), run(shuffled(times), [])]);
  const second = new Map(b.map((f) => [f.t, f.hash]));
  console.log(`exact frame: ${a.filter((f, i) => f.frame === i * 3).length}/60 in order, ${b.filter((f) => f.frame === Math.floor(f.t * 30)).length}/60 out of order`);
  console.log(`same pixels in both browsers: ${a.filter((f) => second.get(f.t) === f.hash).length}/60; ${(a.reduce((s, f) => s + f.ms, 0) / 60).toFixed(1)} ms per frame in order, hashing included`);
}
server.close();
