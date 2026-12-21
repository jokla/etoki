/** The three.js scene of an Assembly: built once from its GLB, then set to any state. */
import { Color, Group, Mesh, PerspectiveCamera, Scene, type Material, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { AssemblyState } from '../state.ts';
import { light } from './lighting.ts';
import { pieceMaterial } from './materials.ts';

export interface AssemblyScene {
  scene: Scene;
  camera: PerspectiveCamera;
  /** The Parts by name. Each stands at the origin while the Assembly is closed; moving it moves the Part. */
  parts: ReadonlyMap<string, Group>;
  /** Make the scene show a state, whichever it showed before. */
  show(state: AssemblyState): void;
}

export async function buildScene(renderer: WebGLRenderer, glb: ArrayBuffer): Promise<AssemblyScene> {
  const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');
  const scene = new Scene();
  const parts = new Map<string, Group>();
  for (const node of [...file.scene.children]) {
    // The node's own place undoes the compression, so a Part gets a group around it to move by.
    const part = new Group();
    part.add(node);
    part.traverse((o) => {
      if (o instanceof Mesh) o.material = pieceMaterial(o.material as Material);
    });
    // `name` has some characters replaced; this is the name as written.
    parts.set(node.userData['name'] as string, part);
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
    show(state) {
      background.set(state.background);
      const { position, target, fov } = state.camera;
      const distance = Math.hypot(...position.map((p, i) => p - target[i]!));
      camera.position.set(...position);
      camera.lookAt(...target);
      camera.fov = fov;
      camera.near = distance / 100;
      camera.far = distance * 100;
    },
  };
}
