/** The three.js scene of an Assembly: built once from its GLB, then set to any state. */
import { Box3, Color, Group, Mesh, PerspectiveCamera, Scene, Vector3, type Material, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { AssemblyState } from '../state.ts';
import { light } from './lighting.ts';
import { dress, type Dressed } from './look.ts';
import { pieceMaterial } from './materials.ts';

export interface AssemblyScene {
  scene: Scene;
  camera: PerspectiveCamera;
  /** The Parts by name. Each stands at the origin while the Assembly is closed; moving it moves the Part. */
  parts: ReadonlyMap<string, Group>;
  /** The box around each Part while the Assembly is closed. */
  boxes: ReadonlyMap<string, Box3>;
  /** Make the scene show a state, whichever it showed before. */
  show(state: AssemblyState): void;
}

export async function buildScene(renderer: WebGLRenderer, glb: ArrayBuffer): Promise<AssemblyScene> {
  const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');
  const scene = new Scene();
  const parts = new Map<string, Group>();
  const looks = new Map<string, Dressed>();
  const boxes = new Map<string, Box3>();
  for (const node of [...file.scene.children]) {
    // The node's own place undoes the compression, so a Part gets a group around it to move by.
    const part = new Group();
    part.add(node);
    const pieces: Mesh[] = [];
    part.traverse((o) => {
      if (o instanceof Mesh) pieces.push(o);
    });
    for (const piece of pieces) piece.material = pieceMaterial(piece.material as Material);
    const name = node.name;
    parts.set(name, part);
    looks.set(name, dress(part, pieces));
    // By its vertices: a repeated Part may be turned, and the turned box of its geometry would be too large.
    boxes.set(name, new Box3().setFromObject(part, true));
    scene.add(part);
  }
  light(renderer, scene);

  const camera = new PerspectiveCamera();
  // Behind the Assembly but in the 3D scene, so that glass can refract it.
  const background = new Color();
  scene.background = background;
  return {
    scene,
    camera,
    parts,
    boxes,
    show(state) {
      background.set(state.background);
      const { position, target, fov } = state.camera;
      const distance = Math.hypot(...position.map((p, i) => p - target[i]!));
      camera.position.set(...position);
      camera.lookAt(...target);
      camera.fov = fov;
      camera.near = distance / 100;
      camera.far = distance * 100;

      for (const [name, part] of parts) part.position.set(...state.parts[name]!.position);
      // See-through Parts are drawn over what is behind them. By their nearest corner, so that one around another comes after it.
      const forward = camera.getWorldDirection(new Vector3());
      const depth = new Map([...boxes].map(([name, box]) => [name, nearest(box, forward) + forward.dot(parts.get(name)!.position)]));
      [...parts.keys()]
        .sort((a, b) => depth.get(b)! - depth.get(a)!)
        .forEach((name, order) => {
          const { look, clear } = state.parts[name]!;
          looks.get(name)!.show({ ...look, opacity: look.opacity * clear }, state.accent, order);
        });
    },
  };
}

/** How far along `direction` the first corner of a box is. */
function nearest({ min, max }: Box3, direction: Vector3): number {
  return Math.min(min.x * direction.x, max.x * direction.x) + Math.min(min.y * direction.y, max.y * direction.y) + Math.min(min.z * direction.z, max.z * direction.z);
}
