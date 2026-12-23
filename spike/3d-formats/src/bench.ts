/** What the spike measures, in the page. `run.mjs` calls these; `phone.ts` uses the same pieces. */
import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DEFAULTS, flat, recipe, type Params } from './part.ts';
import { load, perFrame, pixels, stand, type Which } from './scene.ts';
import { GpuMesher, Marcher, meshOnCpu } from './sdf.ts';
import { openManifold, openReplicad } from './solids.ts';

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;
const timed = async <T>(run: () => T | Promise<T>): Promise<[T, number]> => { const start = performance.now(); const result = await run(); return [result, performance.now() - start]; };
const change = (i: number): Params => ({ ...DEFAULTS, width: 100 + (i % 10), wall: 2.5 + (i % 5) * 0.2, vent: 1.6 + (i % 4) * 0.15 });

/** One Assembly with one renderer: until the first frame, each frame after it, and whether the pixels repeat. */
async function renderer(which: Which, url: string, width: number, height: number) {
  const s = await stand(which, await load(url), width, height);
  const [, first] = await timed(async () => { s.draw(0); await s.finish(); });
  const cpu: number[] = [];
  const frame = await perFrame((i) => { const start = performance.now(); s.draw(i * 0.05); cpu.push(performance.now() - start); }, s.finish);
  s.draw(0.3);
  const hash = await pixels(s.renderer.domElement);
  s.draw(0.3);
  return { first, frame, cpu: median(cpu), hash, png: s.renderer.domElement.toDataURL('image/jpeg', 0.9) };
}

/** What changing a look costs, in the frame that shows it. */
async function edits(which: Which, url: string, size: number) {
  const s = await stand(which, await load(url), 1920, 1080);
  s.draw(); await s.finish();
  const frame = async (edit: () => void) => (await timed(async () => { edit(); s.draw(); await s.finish(); }))[1];
  const several = async (edit: (i: number) => void) => { const all: number[] = []; for (let i = 0; i < 15; i++) all.push(await frame(() => edit(i))); return median(all); };
  const texture = (hue: number) => {
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d')!;
    for (let i = 0; i < 64; i++) { c.fillStyle = `hsl(${hue + i} 60% ${30 + (i % 8) * 5}%)`; c.fillRect((i % 8) * size / 8, Math.floor(i / 8) * size / 8, size / 8, size / 8); }
    return new THREE.CanvasTexture(c.canvas);
  };
  const plain = await several(() => {});
  const colour = await several((i) => s.meshes.forEach((m) => { m.material.color.setHSL(i / 15, 0.6, 0.5); m.material.roughness = i / 15; m.material.metalness = (i % 2); }));
  // CAD has no texture coordinates; give it some, so that a texture has something to do.
  for (const m of s.meshes) if (m.geometry.getAttribute('uv') === undefined) { const p = m.geometry.getAttribute('position'); m.geometry.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: p.count * 2 }, (_, i) => (i % 2 ? p.getY(i >> 1) : p.getX(i >> 1)) * 5), 2)); }
  const [a, b] = [texture(0), texture(180)];
  const firstTexture = await frame(() => s.meshes.forEach((m) => { m.material.map = a; m.material.needsUpdate = true; }));
  const newTexture = await frame(() => s.meshes.forEach((m) => { m.material.map = b; }));
  const swap = await several((i) => s.meshes.forEach((m) => { m.material.map = i % 2 ? a : b; }));
  // Another kind of material: a new shader. Then between ready ones, as KHR_materials_variants does.
  const kinds = [{ clearcoat: 1 }, { sheen: 1 }, { anisotropy: 0.7 }, { iridescence: 1 }].map((more) => new THREE.MeshPhysicalMaterial({ color: '#888', ...more }));
  const newKind: number[] = [];
  for (const kind of kinds) newKind.push(await frame(() => s.meshes.forEach((m) => { m.material = kind; })));
  const variant = await several((i) => s.meshes.forEach((m) => { m.material = kinds[i % 4]!; }));
  // The same, compiled beforehand while the old look stays on screen.
  const late = new THREE.MeshPhysicalMaterial({ clearcoat: 1, sheen: 1, iridescence: 1 });
  const olds = s.meshes.map((m) => m.material);
  const [, warm] = await timed(async () => { s.meshes.forEach((m) => { m.material = late; }); const ready = s.renderer.compileAsync(s.scene, s.camera); s.meshes.forEach((m, i) => { m.material = olds[i]!; }); await ready; });
  const programs = () => s.renderer.info.programs?.length;
  const before = programs();
  const warmed = await frame(() => s.meshes.forEach((m) => { m.material = late; }));
  return { pieces: s.meshes.length, plain, colour, firstTexture, newTexture, swap, newKind: Math.max(...newKind), variant, warm, warmed, programs: [before, programs()] };
}

const object = (geometry: THREE.BufferGeometry, material: THREE.Material = new THREE.MeshPhysicalMaterial({ color: '#0f5fa8', roughness: 0.4 })) => { const mesh = new THREE.Mesh(geometry, material); mesh.rotation.x = -Math.PI / 2; const g = new THREE.Group(); g.add(mesh); return g; };
const geometryOf = ({ positions, indices }: { positions: Float32Array; indices: Uint32Array }) => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3)).setIndex(new THREE.BufferAttribute(indices, 1)); g.computeVertexNormals(); return g; };
async function picture(geometry: THREE.BufferGeometry) { const s = await stand('WebGLRenderer', object(geometry), 960, 540); s.draw(-0.2); const png = s.renderer.domElement.toDataURL('image/jpeg', 0.92); s.renderer.dispose(); return png; }

/** Changing the sizes of the parametric Part: until ready, each rebuild, and how the result looks. */
async function part(how: 'manifold' | 'replicad' | 'cpu' | 'gpu', longest = 128) {
  const rebuilds: number[] = [];
  let ready: number;
  let make: (p: Params) => { positions: Float32Array; indices: Uint32Array };
  let geometry: THREE.BufferGeometry;
  if (how === 'gpu') {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error('no WebGPU');
    const device = await adapter.requestDevice();
    let failed = '';
    device.addEventListener('uncapturederror', (e) => { failed = e.error.message; });
    const mesher = new GpuMesher(device, recipe(DEFAULTS), longest);
    ready = await mesher.compile(recipe(DEFAULTS));
    mesher.run(recipe(DEFAULTS)); await device.queue.onSubmittedWorkDone();
    // Ten at a time: waiting for one costs more than one takes.
    for (let i = 0; i < 9; i++) rebuilds.push((await timed(async () => { for (let k = 0; k < 10; k++) mesher.run(recipe(change(i + k))); await device.queue.onSubmittedWorkDone(); }))[1] / 10);
    mesher.run(recipe(DEFAULTS));
    geometry = geometryOf(await mesher.read());
    if (failed !== '') throw new Error(failed);
  } else {
    [make, ready] = await timed(async () => { if (how === 'cpu') return (p: Params) => meshOnCpu(recipe(p), longest); const open = await (how === 'manifold' ? openManifold : openReplicad)(); open(DEFAULTS); return open; });
    for (let i = 0; i < 9; i++) rebuilds.push((await timed(() => make(change(i))))[1]);
    geometry = geometryOf(make(DEFAULTS));
  }
  // Solids have sharp edges: a corner of its own for each face there.
  if (how === 'manifold' || how === 'replicad') { const { toCreasedNormals } = await import('three/examples/jsm/utils/BufferGeometryUtils.js'); geometry = toCreasedNormals(geometry, 0.5); }
  const triangles = (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
  return { ready, rebuild: median(rebuilds), worst: Math.max(...rebuilds), triangles, png: await picture(geometry) };
}

/** Drawing the parametric Part: ray-marched from its recipe, against the mesh of it with a shadow map. */
async function march(width: number, height: number, columns: number, rows: number, shadow: boolean) {
  const p = { ...DEFAULTS, columns, rows };
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const marcher = new Marcher(canvas);
  const r = recipe(p);
  const compile = marcher.compile(r, shadow);
  const eye = (i: number) => [Math.sin(0.5 + i * 0.02) * 150, -Math.cos(0.5 + i * 0.02) * 150, 110];
  const sdf = await perFrame((i) => marcher.draw(r, eye(i)), () => marcher.finish());
  marcher.draw(r, eye(3));
  const hash = await pixels(canvas);
  marcher.draw(r, eye(3));
  const png = canvas.toDataURL('image/jpeg', 0.92);
  const make = await openManifold();
  const s = await stand('WebGLRenderer', object(geometryOf(make(p))), width, height, shadow);
  const mesh = await perFrame((i) => s.draw(i * 0.02), s.finish);
  return { solids: flat(r).length, compile, sdf, mesh, hash, png };
}

/** Until a compressed file is geometry, without the network. */
async function decode(url: string) {
  const bytes = await (await fetch(url)).arrayBuffer();
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco);
  const once = async () => (await timed(() => loader.parseAsync(bytes.slice(0), '')))[1];
  const first = await once();
  const more: number[] = [];
  for (let i = 0; i < 7; i++) more.push(await once());
  return { first, again: median(more) };
}
/** Until gzip in base64, as it could stand in the Presentation, is bytes again; and base64 alone, as it stands there now. */
async function unpack(base64: string, zipped: boolean) {
  const times: number[] = [];
  for (let i = 0; i < 7; i++) times.push((await timed(async () => { const blob = await (await fetch(`data:application/octet-stream;base64,${base64}`)).blob(); return zipped ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : blob.arrayBuffer(); }))[1]);
  return median(times);
}
function device() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return { webgl2: gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'none', webgpu: 'gpu' in navigator };
}
async function adapter() { const a = await navigator.gpu?.requestAdapter(); return a ? `${a.info.vendor} ${a.info.architecture} ${a.info.description}`.trim() : 'none'; }

export const bench = { renderer, edits, part, march, decode, unpack, device, adapter };
Object.assign(window, { bench });
