/** Runs in the render page: draws the exploding Assembly at any time `t`, with SVG labels on top. */
import { BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, MP4, Output } from 'mediabunny';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const W = 1920;
const H = 1080;
export const SECONDS = 9;

type Ctx = CanvasRenderingContext2D;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const ramp = (t: number, from: number, to: number) => ease((t - from) / (to - from));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** How far each Part travels along the optical axis, in mm. */
const EXPLODE: Record<string, number> = { 'lens-ring': 82, 'lens-1': 72, 'spacer-1': 65, 'lens-2': 60, 'spacer-2': 53, 'lens-3': 47, barrel: 24, 'housing-front': 4, 'ir-filter': -13, sensor: -22, board: -33, gasket: -42, 'housing-back': -50, screw: -64 };
const LABELS: [part: string, text: string, side: 1 | -1][] = [['lens-ring', 'Retaining ring', 1], ['lens-2', 'Lens stack', -1], ['barrel', 'Barrel', 1], ['housing-front', 'Front housing', -1], ['sensor', 'Image sensor', 1], ['board', 'Circuit board', -1], ['housing-back', 'Back cover', 1]];
const partOf = (name: string) => name.split('/')[0]!.replace(/^screw-\d+$/, 'screw');

function material(name: string): THREE.MeshPhysicalMaterial {
  const m = (color: string, metalness: number, roughness: number, extra: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...extra });
  if (/^lens-\d/.test(name)) return m('#dcecff', 0, 0.03, { transmission: 1, thickness: 3, ior: 1.52, clearcoat: 1, iridescence: 0.5, iridescenceIOR: 1.35 });
  if (name === 'ir-filter') return m('#ff8fb0', 0, 0.05, { transparent: true, opacity: 0.55, clearcoat: 1 });
  if (name === 'lens-ring') return m('#d9a441', 1, 0.24);
  if (name === 'barrel') return m('#c3c8cf', 1, 0.3);
  if (name.startsWith('spacer')) return m('#3b3f46', 0.9, 0.45);
  if (name.startsWith('housing')) return m('#2a3038', 0.25, 0.42, { clearcoat: 0.25, clearcoatRoughness: 0.4 });
  if (name === 'gasket') return m('#e4572e', 0, 0.75);
  if (name === 'board/pcb') return m('#12693f', 0.05, 0.42, { clearcoat: 0.6, clearcoatRoughness: 0.25 });
  if (name.startsWith('board/cap')) return m('#c8a06a', 0.2, 0.4);
  if (name === 'board/connector') return m('#ece7d8', 0, 0.5);
  if (name === 'sensor/die') return m('#4d6fc4', 0.75, 0.16, { iridescence: 1, iridescenceIOR: 1.8 });
  if (name.startsWith('screw')) return m('#d5d9df', 1, 0.22);
  return m('#22262c', 0.1, 0.5);
}

interface View { draw(t: number, ctx: Ctx): Promise<void>; triangles: number }

async function openView(glb: ArrayBuffer, glass: boolean): Promise<View> {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;

  const model = (await new GLTFLoader().parseAsync(glb, '')).scene;
  const box = new THREE.Box3().setFromObject(model);
  const unit = box.getSize(new THREE.Vector3()).length() / 64.5; // scene units per CAD millimetre
  model.scale.setScalar(1 / unit);
  model.rotation.y = Math.PI / 2; // optical axis to the right
  scene.add(model);
  model.updateMatrixWorld(true);

  const meshes: { mesh: THREE.Mesh; part: string; home: THREE.Vector3; axis: THREE.Vector3; base: THREE.MeshPhysicalMaterial; colour: THREE.Color; opacity: number; casts: boolean }[] = [];
  let triangles = 0;
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.parent?.userData['name'] ?? o.userData['name'] ?? o.name) as string;
    const mat = material(name);
    if (!glass && mat.transmission > 0) { mat.transmission = 0; mat.transparent = true; mat.opacity = 0.35; }
    o.material = mat;
    o.castShadow = !/^(lens-\d|ir-)/.test(name);
    o.receiveShadow = o.castShadow;
    const geometry = o.geometry as THREE.BufferGeometry;
    triangles += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
    const inverse = o.parent!.matrixWorld.clone().invert();
    const axis = new THREE.Vector3(1, 0, 0).applyMatrix4(inverse).sub(new THREE.Vector3().applyMatrix4(inverse));
    meshes.push({ mesh: o, part: partOf(name), home: o.position.clone(), axis, base: mat, colour: mat.color.clone(), opacity: mat.opacity, casts: o.castShadow });
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -30;
  floor.receiveShadow = true;
  scene.add(floor);
  const key = new THREE.DirectionalLight('#ffffff', 2.6);
  key.position.set(60, 130, 90);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 6;
  key.shadow.normalBias = 0.12;
  Object.assign(key.shadow.camera, { left: -120, right: 120, top: 80, bottom: -80, near: 10, far: 360 });
  scene.add(key);
  const accent = new THREE.PointLight('#5b8cff', 0, 0, 1.2);
  accent.position.set(-20, 30, 50);
  scene.add(accent);
  const camera = new THREE.PerspectiveCamera(28, W / H, 1, 2000);

  // The backdrop belongs to the 3D scene, not the 2D canvas behind it: glass refracts it.
  const backdropCanvas = document.createElement('canvas');
  backdropCanvas.width = 512;
  backdropCanvas.height = 288;
  const backdrop = backdropCanvas.getContext('2d', { willReadFrequently: true })!;
  const backdropTexture = new THREE.CanvasTexture(backdropCanvas);
  backdropTexture.colorSpace = THREE.SRGBColorSpace;
  scene.background = backdropTexture;

  const highlight = new THREE.Color('#ffb020');
  return {
    triangles,
    async draw(t, ctx) {
      const zoom = ramp(t, 4.6, 5.7) - ramp(t, 6.9, 7.7);
      const night = ramp(t, 4.8, 5.8) - ramp(t, 6.9, 7.7);
      const centres = new Map<string, THREE.Box3>();
      for (const m of meshes) {
        const distance = EXPLODE[m.part] ?? 0;
        const delay = (1 - Math.abs(distance) / 82) * 1.1; // the outermost Parts leave first and return last
        const open = ramp(t, 1 + delay, 2.8 + delay) - ramp(t, 7.2 + (1.1 - delay) * 0.5, 8.2 + (1.1 - delay) * 0.5);
        m.mesh.position.copy(m.home).addScaledVector(m.axis, distance * open);
        const other = m.part !== 'sensor';
        m.base.color.copy(m.colour).lerp(highlight, other ? 0 : zoom * 0.25);
        m.base.emissive.set(other ? '#000000' : '#ffb020');
        m.base.emissiveIntensity = other ? 0 : zoom * 0.25;
        // Looking at one Part fades the Parts between it and the camera.
        if (distance > EXPLODE['sensor']! && zoom > 0) {
          m.mesh.visible = zoom < 0.999;
          m.base.transparent = true;
          m.base.opacity = m.opacity * (1 - zoom);
          m.mesh.castShadow = false;
        } else if (distance > EXPLODE['sensor']!) {
          m.mesh.visible = true;
          m.base.transparent = m.opacity < 1;
          m.base.opacity = m.opacity;
          m.mesh.castShadow = m.casts;
        }
        m.mesh.updateMatrixWorld(true);
        const b = centres.get(m.part) ?? new THREE.Box3();
        centres.set(m.part, b.union(new THREE.Box3().setFromObject(m.mesh)));
      }
      const open = ramp(t, 1, 3.9) - ramp(t, 7.2, 8.8);
      const sensor = centres.get('sensor')!.getCenter(new THREE.Vector3());
      const angle = mix(0.95, 0.2, open) + (t - 4) * 0.035 + zoom * 0.72;
      const distance = mix(mix(165, 335, open), 105, zoom);
      const target = new THREE.Vector3(mix(8, 17, open), mix(0, -2, open), 0).lerp(sensor, zoom);
      camera.position.set(target.x + Math.sin(angle) * distance, target.y + distance * mix(0.34, 0.26, open), target.z + Math.cos(angle) * distance);
      camera.lookAt(target);
      key.intensity = mix(2.6, 1.3, night);
      scene.environmentIntensity = mix(0.75, 0.4, night);
      accent.intensity = night * 260;
      renderer.toneMappingExposure = 1;
      const g = backdrop.createRadialGradient(256, 130, 26, 256, 130, 333);
      const shade = (a: number[], b: number[]) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i]!, night))).join(',')})`;
      g.addColorStop(0, shade([255, 255, 255], [38, 46, 66]));
      g.addColorStop(1, shade([214, 220, 229], [10, 12, 20]));
      backdrop.fillStyle = g;
      backdrop.fillRect(0, 0, 512, 288);
      backdropTexture.needsUpdate = true;
      renderer.render(scene, camera);


      ctx.drawImage(canvas, 0, 0);

      // Labels: SVG that follows the projected Parts, rasterised over the pixels as Etoki does today.
      const seen = ramp(t, 3.6, 4) - ramp(t, 4.5, 4.8);
      if (seen > 0) {
        const marks = LABELS.map(([part, text, side]) => {
          const b = centres.get(part)!;
          const c = b.getCenter(new THREE.Vector3());
          const p = new THREE.Vector3(c.x, side > 0 ? b.max.y : b.min.y, c.z).project(camera);
          const x = ((p.x + 1) / 2) * W;
          const y = ((1 - p.y) / 2) * H;
          const end = side > 0 ? 215 : 850;
          return `<path d="M${x.toFixed(2)} ${y.toFixed(2)}V${end}" stroke="#5b6575" stroke-width="2"/><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="5" fill="#2f6bff"/><text x="${x.toFixed(2)}" y="${side > 0 ? end - 14 : end + 36}" text-anchor="middle">${text}</text>`;
        });
        await drawSvg(ctx, `<g opacity="${seen.toFixed(4)}" font-family="sans-serif" font-size="28" fill="#1d2430">${marks.join('')}</g>`);
      }
    },
  };
}

async function drawSvg(ctx: Ctx, body: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`], { type: 'image/svg+xml' }));
  const img = new Image(W, H);
  img.src = url;
  await img.decode();
  ctx.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
}

function surface(): Ctx {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return canvas.getContext('2d')!;
}
const hash = async (data: BufferSource) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
const pixels = (ctx: Ctx, w = W, h = H) => hash(ctx.getImageData(0, 0, w, h).data);
const base64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const glb = async () => (await fetch('/camera.glb')).arrayBuffer();

/** Pixel hash (and optionally a PNG) of the frame at each time, drawn in the order given. */
async function frames(times: number[], png: boolean, glass = true) {
  const view = await openView(await glb(), glass);
  const ctx = surface();
  const out: { t: number; hash: string; png?: string; ms: number }[] = [];
  for (const t of times) {
    const started = performance.now();
    await view.draw(t, ctx);
    const h = await pixels(ctx);
    out.push({ t, hash: h, ms: performance.now() - started, ...(png ? { png: ctx.canvas.toDataURL().split(',')[1]! } : {}) });
  }
  return { frames: out, triangles: view.triangles };
}

/** The whole film as an MP4. */
async function film(fps: number) {
  const started = performance.now();
  const view = await openView(await glb(), true);
  const ctx = surface();
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(ctx.canvas, { codec: 'avc', fullCodecString: 'avc1.42e02a', bitrate: 12_000_000, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: fps });
  output.setMetadataTags({ creationTime: new Date('2000-01-01T00:00:00Z') });
  await output.start();
  const count = SECONDS * fps;
  for (let i = 0; i < count; i++) {
    await view.draw(i / fps, ctx);
    await source.add(i / fps, 1 / fps);
  }
  await output.finalize();
  return { mp4: base64(new Uint8Array(output.target.buffer!)), msPerFrame: (performance.now() - started) / count };
}

/**
 * Footage: decode the frames of /footage.mp4 on screen at `times`, in the order given. The test
 * clip writes its frame number in binary as black and white columns, so the number is read back.
 */
async function footage(times: number[], bits: number) {
  const input = new Input({ formats: [MP4], source: new BlobSource(await (await fetch('/footage.mp4')).blob()) });
  const track = (await input.getPrimaryVideoTrack())!;
  const sink = new CanvasSink(track);
  const out: { t: number; frame: number; hash: string; ms: number }[] = [];
  for (const t of times) {
    const started = performance.now();
    const { canvas } = (await sink.getCanvas(t))!;
    const ctx = canvas.getContext('2d') as Ctx;
    const row = ctx.getImageData(0, canvas.height / 2, canvas.width, 1).data;
    let frame = 0;
    for (let b = 0; b < bits; b++) if (row[4 * Math.floor(((b + 0.5) * canvas.width) / bits)]! > 127) frame += 2 ** b;
    out.push({ t, frame, hash: await pixels(ctx, canvas.width, canvas.height), ms: performance.now() - started });
  }
  return out;
}

const api = { frames, film, footage };
export type SpikePage = typeof api;
declare global {
  interface Window { etoki3d: SpikePage }
}
window.etoki3d = api;
