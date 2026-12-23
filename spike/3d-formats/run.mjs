/**
 * Spike: 3D formats and rendering, against what Etoki does today.
 *
 *   npm run spike -- <mode> [software|gpu|phone] [camera|arm]     results go to out/results-*.json
 *
 *   sizes      page code of each approach, and of the CAD kernels
 *   codecs     one Assembly in each compression: size, and time to decode
 *   renderers  three.js WebGLRenderer against WebGPURenderer
 *   edits      colour, texture and material changes, in the frame that shows them
 *   fades      Etoki's own Plugin: the first fade and xray of a Part
 *   parts      one parametric Part, rebuilt in five ways
 *   march      drawing that Part: ray-marched SDF against mesh
 *   voxels     how many sparse bricks (NanoVDB) an Assembly's surface needs
 *
 * Put the Assemblies to measure in out/assets as camera.glb and arm.glb: prepared files of Etoki's
 * 3D Plugin, from .etoki/prepared of examples/how-a-camera-sees and of the project in docs/research/real-cad.md.
 */
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const [mode, on = 'gpu', only] = process.argv.slice(2);
const ASSEMBLIES = ['camera', 'arm'].filter((name) => !only || only === name);
const out = new URL('./out/', import.meta.url).pathname;
mkdirSync(`${out}pictures`, { recursive: true });
const mod = (path) => new URL(`./node_modules/${path}`, import.meta.url).pathname;
const br = (bytes) => brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;
const save = (key, value) => {
  const file = `${out}results-${mode}-${on}${only ? `-${only}` : ''}.json`;
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  all[key] = value;
  writeFileSync(file, JSON.stringify(all, null, 2));
  console.log(key, JSON.stringify(value));
};
/** Pictures go to files, not into the results. */
const keep = (name, { png, ...rest }) => { if (png) writeFileSync(`${out}pictures/${name}.jpg`, Buffer.from(png.split(',')[1], 'base64')); return rest; };

/** `three` as `three/webgpu`, for the page that draws with WebGPURenderer. */
const webgpu = { name: 'webgpu', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: mod('three/build/three.webgpu.js') })); } };
const bundle = async (options, gpu = false) => (await build({ bundle: true, minify: true, format: 'esm', write: false, target: 'es2022', external: ['module', 'node:*', 'fs', 'path', 'url'], define: { WEBGPU: String(gpu) }, plugins: gpu ? [webgpu] : [], ...options })).outputFiles[0].contents;

const ARGS = {
  // As Etoki renders by default (src/render/renderer.ts), with WebGPU on the processor too.
  software: ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'],
  // WebGPU on the processor crashes with --disable-gpu; this way it runs.
  'software webgpu': ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'],
  get phone() { return this.gpu; },
  gpu: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--enable-unsafe-webgpu', '--disable-gpu-vsync'],
};

const files = new Map();
let server;
async function open(gpuPage = false, args = ARGS[gpuPage === true && on === 'software' ? 'software webgpu' : on]) {
  if (server === undefined) {
    for (const gpu of [false, true]) files.set(`/bench-${gpu}.js`, await bundle({ entryPoints: [new URL('src/bench.ts', import.meta.url).pathname] }, gpu));
    files.set('/bench-plugin.js', await bundle({ entryPoints: [new URL('src/plugin.ts', import.meta.url).pathname], nodePaths: [new URL('./node_modules', import.meta.url).pathname] }));
    files.set('/manifold.wasm', readFileSync(mod('manifold-3d/manifold.wasm')));
    files.set('/occ.wasm', readFileSync(mod('replicad-opencascadejs/dist/replicad_single.wasm')));
    for (const name of ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']) files.set(`/draco/${name}`, readFileSync(mod(`three/examples/jsm/libs/draco/gltf/${name}`)));
    for (const name of ['camera', 'arm']) files.set(`/${name}.glb`, readFileSync(`${out}assets/${name}.glb`));
    server = createServer((req, res) => {
      const file = files.get(req.url);
      if (file) return void res.writeHead(200, { 'content-type': req.url.endsWith('.js') ? 'text/javascript' : req.url.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' }).end(file);
      res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><meta charset="utf-8"><script type="module" src="/bench-${req.url === '/plugin' ? 'plugin' : req.url === '/gpu'}.js"></script>`);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  }
  const browser = await chromium.launch({ args: [...args, '--disable-gpu-shader-disk-cache'], env: { ...process.env, __GL_SHADER_DISK_CACHE: '0' } });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || process.env.VERBOSE) console.log('page:', m.text()); });
  // As in docs/research/real-cad.md: a processor four times slower. The graphics cannot be slowed.
  if (on === 'phone') await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(`http://127.0.0.1:${server.address().port}/${gpuPage === 'plugin' ? 'plugin' : gpuPage ? 'gpu' : ''}`);
  await page.waitForFunction(() => 'bench' in window);
  return { page, close: () => browser.close() };
}
/** Each measurement in a browser of its own, so that none warms the caches of another. */
async function run(gpuPage, name, ...given) {
  const { page, close } = await open(gpuPage);
  try { return await page.evaluate(([name, given]) => window.bench[name](...given), [name, given]); } catch (error) { return { error: String(error.message).split('\n')[0] }; } finally { await close(); }
}
const RENDERERS = [[false, 'WebGLRenderer'], [true, 'WebGPURenderer'], [true, 'WebGPURenderer on WebGL2']];

if (mode === 'device') {
  const { page, close } = await open();
  save(`device ${on}`, { cpu: cpus()[0].model, ...(await page.evaluate(async () => ({ ...window.bench.device(), adapter: await window.bench.adapter() }))) });
  await close();
}
if (mode === 'sizes') {
  const code = async (contents, gpu) => { const b = await bundle({ stdin: { contents, resolveDir: new URL('.', import.meta.url).pathname, loader: 'ts' } }, gpu); return { raw: b.length, gzip: gz(b), brotli: br(b) }; };
  const all = (path) => { const b = readFileSync(mod(path)); return { raw: b.length, gzip: gz(b), brotli: br(b) }; };
  const scene = 'import { stand, load } from "./src/scene.ts"; Object.assign(window, { stand, load });';
  save('sizes', {
    'three.js WebGLRenderer + GLTFLoader + meshopt': await code(scene, false),
    'three.js WebGPURenderer + GLTFLoader + meshopt': await code(scene, true),
    'SDF recipe + ray marcher + both meshers': await code('import * as s from "./src/sdf.ts"; Object.assign(window, s);', false),
    'manifold-3d.js': await code('import m from "manifold-3d"; window.m = m;', false),
    'manifold.wasm': all('manifold-3d/manifold.wasm'),
    'replicad.js': await code('import * as r from "replicad"; import o from "replicad-opencascadejs"; window.r = [r, o];', false),
    'replicad (OpenCascade) .wasm': all('replicad-opencascadejs/dist/replicad_single.wasm'),
    'Draco decoder .wasm': all('three/examples/jsm/libs/draco/gltf/draco_decoder.wasm'),
    'Draco decoder wrapper.js': all('three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js'),
    'meshopt decoder.js': all('three/examples/jsm/libs/meshopt_decoder.module.js'),
  });
}
if (mode === 'renderers') for (const url of ASSEMBLIES) for (const [gpuPage, which] of RENDERERS) {
  const key = `${url} ${which} ${on}`;
  const a = await run(gpuPage, 'renderer', which, `/${url}.glb`, 1920, 1080);
  const b = await run(gpuPage, 'renderer', which, `/${url}.glb`, 1920, 1080);
  save(`renderers ${key}`, { ...keep(key.replaceAll(' ', '-'), a), again: { first: b.first, frame: b.frame, cpu: b.cpu }, repeats: a.hash === b.hash });
}
if (mode === 'edits') for (const url of ASSEMBLIES) for (const [gpuPage, which] of RENDERERS) save(`edits ${url} ${which} ${on}`, await run(gpuPage, 'edits', which, `/${url}.glb`, 1024));
if (mode === 'fades') for (const url of ASSEMBLIES) for (const warm of [false, true]) save(`fades ${url} ${on}${warm ? ' warmed' : ''}`, await run('plugin', 'fades', `/${url}.glb`, 1280, 720, warm));
if (mode === 'parts') for (const [how, longest] of on === 'phone' ? [['manifold'], ['replicad'], ['cpu', 64]] : [['manifold'], ['replicad'], ['cpu', 64], ['cpu', 128], ['gpu', 64], ['gpu', 128], ['gpu', 256]]) save(`parts ${how}${longest ? ` ${longest}` : ''} ${on}`, keep(`part-${how}${longest ?? ''}`, await run(false, 'part', how, longest)));
// A quarter of the pixels in software, and no more solids than it can finish.
const [W, H] = on === 'software' ? [960, 540] : [1920, 1080];
if (mode === 'march') for (const [columns, rows] of on === 'software' ? [[1, 1], [8, 5]] : [[1, 1], [8, 5], [16, 10]]) for (const shadow of [false, true]) {
  const a = await run(false, 'march', W, H, columns, rows, shadow);
  const b = await run(false, 'march', W, H, columns, rows, shadow);
  save(`march ${a.solids ?? columns * rows} solids${shadow ? ' shadow' : ''} ${on}`, { ...keep(`march-${a.solids}${shadow ? '-shadow' : ''}`, a), repeats: a.hash === b.hash });
}
if (mode === 'codecs' || mode === 'voxels') {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const f = await import('@gltf-transform/functions');
  const { MeshoptDecoder, MeshoptEncoder } = await import('meshoptimizer');
  const draco3d = (await import('draco3dgltf')).default;
  await MeshoptDecoder.ready; await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder, 'draco3d.encoder': await draco3d.createEncoderModule(), 'draco3d.decoder': await draco3d.createDecoderModule() });
  for (const name of ASSEMBLIES) {
    const source = readFileSync(`${out}assets/${name}.glb`);
    /** Back to plain floats, as they were before Etoki compressed them. */
    const plain = async () => { const d = await io.readBinary(new Uint8Array(source)); for (const e of d.getRoot().listExtensionsUsed()) if (/meshopt|quantization/.test(e.extensionName)) e.dispose(); await d.transform(f.dequantize()); return d; };
    if (mode === 'voxels') {
      const d = await plain();
      const triangles = [];
      let [lo, hi] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
      for (const node of d.getRoot().listNodes()) for (const p of node.getMesh()?.listPrimitives() ?? []) {
        const m = node.getWorldMatrix(), a = p.getAttribute('POSITION'), index = p.getIndices();
        const points = Array.from({ length: a.getCount() }, (_, i) => { const [x, y, z] = a.getElement(i, []); const q = [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]); lo = lo.map((v, k) => Math.min(v, q[k])); hi = hi.map((v, k) => Math.max(v, q[k])); return q; });
        for (let i = 0; i < index.getCount(); i += 3) triangles.push([0, 1, 2].map((k) => points[index.getScalar(i + k)]));
      }
      const longest = Math.max(...hi.map((v, k) => v - lo[k]));
      for (const n of [256, 512, 1024, 2048]) {
        // Bricks of 8x8x8 cells within two cells of the surface, as a level set in NanoVDB has. Points on each triangle, half a cell apart.
        const cell = longest / n, bricks = new Set();
        for (const [a, b, c] of triangles) {
          const side = (p, q) => Math.hypot(...p.map((v, k) => v - q[k]));
          const steps = Math.max(1, Math.ceil(Math.max(side(a, b), side(b, c), side(c, a)) / cell * 2));
          for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
            const at = [0, 1, 2].map((k) => (a[k] + (b[k] - a[k]) * i / steps + (c[k] - a[k]) * j / steps - lo[k]) / cell);
            const from = at.map((v) => Math.floor((v - 2) / 8) + 1), to = at.map((v) => Math.floor((v + 2) / 8) + 1);
            for (let x = from[0]; x <= to[0]; x++) for (let y = from[1]; y <= to[1]; y++) for (let z = from[2]; z <= to[2]; z++) bricks.add((x * 1024 + y) * 1024 + z);
          }
        }
        // A NanoVDB leaf has a 96-byte head; 8 bits (Fp8) or 32 bits a cell.
        save(`voxels ${name} ${n}`, { bricks: bricks.size, cellShareOfLength: 1 / n, fp8MB: bricks.size * (512 + 96) / 1e6, floatMB: bricks.size * (2048 + 96) / 1e6 });
      }
      continue;
    }
    const opt = (level) => f.meshopt({ encoder: MeshoptEncoder, level, quantizationVolume: 'scene', quantizePosition: 16, quantizeNormal: level === 'high' ? 8 : 12, quantizeTexcoord: 16 });
    const variants = { 'plain floats': [], 'quantized only': [f.quantize({ quantizationVolume: 'scene', quantizePosition: 16, quantizeNormal: 12 })], 'meshopt medium (Etoki)': [opt('medium')], 'meshopt high, 8-bit normals': [opt('high')], 'Draco': [f.draco({ method: 'edgebreaker', quantizationVolume: 'scene', quantizePosition: 16, quantizeNormal: 12, encodeSpeed: 0, decodeSpeed: 5 })] };
    for (const [label, steps] of Object.entries(variants)) {
      const d = await plain();
      if (steps.length) await d.transform(...steps);
      const bytes = label.includes('Etoki') ? source : Buffer.from(await io.writeBinary(d));
      const { page, close } = await open();
      files.set('/one.glb', bytes);
      const zipped = gzipSync(bytes, { level: 9 });
      const times = await page.evaluate(() => window.bench.decode('/one.glb'));
      const plain64 = await page.evaluate((b) => window.bench.unpack(b, false), bytes.toString('base64'));
      const zip64 = await page.evaluate((b) => window.bench.unpack(b, true), zipped.toString('base64'));
      await close();
      save(`codecs ${name} ${label}`, { bytes: bytes.length, gzip: zipped.length, brotli: br(bytes), decode: times, htmlNow: bytes.toString('base64').length, htmlZipped: zipped.toString('base64').length, unpackNow: plain64, unpackZipped: zip64 });
    }
  }
}
server?.close();
process.exit(0);
