/** Etoki's own 3D Plugin, as it is in this repo: what the first fade and the first xray of a Part cost, after it has compiled all it knows of. */
import { WebGLRenderer } from 'three';
import { prepareRenderer } from '../../../plugins/3d/src/draw/lighting.ts';
import { buildScene } from '../../../plugins/3d/src/draw/scene.ts';

/** `warm`: draw one small frame of each way a Part can look before the first real one, as a remedy. */
export async function fades(from: string | ArrayBuffer, width: number, height: number, warm: boolean) {
  const renderer = new WebGLRenderer({ antialias: true });
  prepareRenderer(renderer);
  renderer.setSize(width, height, false);
  const { scene, camera, boxes, show } = await buildScene(renderer, typeof from === 'string' ? await (await fetch(from)).arrayBuffer() : from);
  const all = [...boxes.values()].reduce((a, b) => a.clone().union(b));
  const [middle, size] = [all.getCenter(all.min.clone()).toArray(), all.max.distanceTo(all.min)];
  const names = [...boxes.keys()];
  const state = (looks: (i: number) => object) => ({
    file: '', background: '#ffffff', accent: '#2a7fff', light: { studio: 1, soft: 0, dark: 0 },
    camera: { position: [middle[0]! + size, middle[1]! + size * 0.6, middle[2]! + size], target: middle, fov: 35 },
    parts: Object.fromEntries(names.map((name, i) => [name, { position: [0, 0, 0], clear: 1, look: { opacity: 1, highlight: 0, xray: 0, tint: [0, 0, 0, 0], ...looks(i) } }])),
  }) as unknown as Parameters<typeof show>[0];
  const gl = renderer.getContext();
  const frame = (looks: (i: number) => object) => { const start = performance.now(); show(state(looks)); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - start; };
  camera.aspect = width / height; camera.setViewOffset(width, height, 0, 0, width, height);
  await renderer.compileAsync(scene, camera);
  let warming = 0;
  if (warm) {
    const start = performance.now();
    renderer.setSize(64, 36, false);
    for (const looks of [{}, { opacity: 0.5 }, { xray: 0.5 }]) frame(() => looks);
    renderer.setSize(width, height, false);
    warming = performance.now() - start;
  }
  const programs = () => renderer.info.programs!.length;
  const steps: Record<string, [number, number]> = {};
  const step = (name: string, looks: (i: number) => object) => { steps[name] = [frame(looks), programs()]; };
  const compiled = programs();
  step('first frame', () => ({}));
  step('second frame', () => ({}));
  step('highlight', () => ({ highlight: 1 }));
  step('first fade, all Parts', () => ({ opacity: 0.5 }));
  step('fade again', () => ({ opacity: 0.4 }));
  step('back to solid', () => ({}));
  step('second fade, all Parts', () => ({ opacity: 0.5 }));
  step('back again', () => ({}));
  step('first xray', () => ({ xray: 0.5 }));
  step('xray again', () => ({ xray: 0.6 }));
  return { parts: names.length, compiled, warming, steps };
}
Object.assign(window, { bench: { fades } });
