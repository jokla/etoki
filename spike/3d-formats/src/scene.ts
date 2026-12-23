/** The same three.js scene for both renderers: esbuild makes this once with `three` and once with `three` meaning `three/webgpu`. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

declare const WEBGPU: boolean;
export type Which = 'WebGLRenderer' | 'WebGPURenderer' | 'WebGPURenderer on WebGL2';
type AnyRenderer = THREE.WebGLRenderer & { backend?: { device?: GPUDevice; gl?: WebGL2RenderingContext }; init?(): Promise<void> };

export interface Stand { renderer: AnyRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>[]; finish(): Promise<void>; draw(turn?: number): void }

export async function stand(which: Which, objects: THREE.Object3D, width: number, height: number, shadow = true): Promise<Stand> {
  const canvas = document.createElement('canvas');
  const options = { canvas, antialias: true, preserveDrawingBuffer: true };
  const renderer = (WEBGPU ? new (THREE as unknown as { WebGPURenderer: new (o: object) => AnyRenderer }).WebGPURenderer({ ...options, forceWebGL: which === 'WebGPURenderer on WebGL2' }) : new THREE.WebGLRenderer(options)) as AnyRenderer;
  await renderer.init?.();
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = shadow;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eef0f2');
  scene.add(objects);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const box = new THREE.Box3().setFromObject(objects);
  const middle = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();
  const camera = new THREE.PerspectiveCamera(35, width / height, size / 100, size * 10);
  const light = new THREE.DirectionalLight('#fff', 2);
  light.position.copy(middle).add(new THREE.Vector3(0.4, 1, 0.6).multiplyScalar(size));
  light.target.position.copy(middle);
  light.castShadow = shadow;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.0005;
  Object.assign(light.shadow.camera, { left: -size / 2, right: size / 2, top: size / 2, bottom: -size / 2, near: size / 10, far: size * 3 });
  scene.add(light, light.target);
  const meshes: Stand['meshes'] = [];
  objects.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = shadow; meshes.push(o as Stand['meshes'][number]); } });
  const pixel = new Uint8Array(4);
  return {
    renderer, scene, camera, meshes,
    async finish() {
      const device = renderer.backend?.device;
      if (device !== undefined) return void (await device.queue.onSubmittedWorkDone());
      const gl = renderer.backend?.gl ?? (renderer.getContext() as WebGL2RenderingContext);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    },
    draw(turn = 0) {
      camera.position.set(Math.sin(turn + 0.6), 0.55, Math.cos(turn + 0.6)).multiplyScalar(size * 1.35).add(middle);
      camera.lookAt(middle);
      renderer.render(scene, camera);
    },
  };
}

export async function load(from: string | ArrayBuffer): Promise<THREE.Object3D> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await (typeof from === 'string' ? loader.loadAsync(from) : loader.parseAsync(from, ''));
  // A material for each piece, as Etoki's Plugin does.
  scene.traverse((o) => { if (o instanceof THREE.Mesh) o.material = (o.material as THREE.Material).clone(); });
  return scene;
}

/** Milliseconds per frame, over as many frames as fit in about `budget` ms; the graphics card has finished them all. */
export async function perFrame(draw: (i: number) => void, finish: () => Promise<void> | void, budget = 800): Promise<number> {
  draw(0); await finish();
  let count = 2;
  for (;;) {
    const start = performance.now();
    for (let i = 0; i < count; i++) draw(i);
    await finish();
    const took = performance.now() - start;
    if (took > budget / 3 || count > 4000) return took / count;
    count = Math.max(count + 1, Math.ceil((count * budget) / 2 / Math.max(took, 1)));
  }
}

/**
 * The same, waiting for the card after every frame. The chips of phones draw in tiles and may leave out a frame that the next one covers,
 * which makes `perFrame` too kind to them. This way each frame is drawn; the wait itself is in the figure. The median.
 */
export async function eachFrame(draw: (i: number) => void, finish: () => Promise<void> | void, budget = 2000): Promise<number> {
  draw(0); await finish();
  const all: number[] = [];
  const begin = performance.now();
  for (let i = 1; all.length < 5 || (performance.now() - begin < budget && all.length < 200); i++) {
    const start = performance.now();
    draw(i); await finish();
    all.push(performance.now() - start);
  }
  return all.sort((a, b) => a - b)[all.length >> 1]!;
}

export async function pixels(canvas: HTMLCanvasElement): Promise<string> {
  const ctx = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
