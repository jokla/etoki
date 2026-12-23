/** The three.js scene of an Assembly: built once from its GLB, then set to any state. */
import { Box3, Color, Group, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { depthsOf } from '../camera.ts';
import type { Box3 as Space, Face } from '../model.ts';
import type { PartPose } from '../pose.ts';
import type { AssemblyState } from '../state.ts';
import { floor, type Caster } from './floor.ts';
import { light } from './lighting.ts';
import { dress, type Dressed } from './look.ts';
import { setMaterial, shadeOf } from './materials.ts';
import { screen, type Screen } from './screens.ts';
import { throwShadow } from './shadow.ts';

export interface AssemblyScene {
  scene: Scene;
  camera: PerspectiveCamera;
  /** The Parts by name. Each stands at the origin while the Assembly is closed; its matrix is the Part's pose. */
  parts: ReadonlyMap<string, Group>;
  /** The box around each Part while the Assembly is closed. */
  boxes: ReadonlyMap<string, Box3>;
  /** The faces that pictures are drawn on, by Part. */
  screens: ReadonlyMap<string, Screen>;
  /** Make the scene show a state, whichever it showed before. */
  show(state: AssemblyState): void;
}

/** `faces` are those of Parts that pictures are drawn on (`AssemblyState.screens`). `bare`: nothing behind the Assembly but its shadow, for what is under the picture to show. */
export async function buildScene(renderer: WebGLRenderer, glb: ArrayBuffer, faces: Readonly<Record<string, Face>> = {}, bare = false): Promise<AssemblyScene> {
  const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');
  const scene = new Scene();
  const parts = new Map<string, Group>();
  const looks = new Map<string, Dressed>();
  const boxes = new Map<string, Box3>();
  const screens = new Map<string, Screen>();
  const casters: Caster[] = [];
  /** Set how strong the shadow of each piece is, given its Part's look. */
  const shadows: ((state: AssemblyState) => void)[] = [];
  for (const node of [...file.scene.children]) {
    // The node's own place undoes the compression, so a Part gets a group around it to move by.
    const part = new Group();
    part.add(node);
    const pieces: Mesh[] = [];
    part.traverse((o) => {
      if (o instanceof Mesh) pieces.push(o);
    });
    const name = node.name;
    // By its vertices: a repeated Part may be turned, and the turned box of its geometry would be too large.
    const box = new Box3().setFromObject(part, true);
    for (const piece of pieces) {
      setMaterial(piece, box);
      const takes = shadeOf(piece);
      piece.receiveShadow = takes > 0;
      if (takes === 0) continue;
      const caster = { mesh: piece, shade: 0 };
      casters.push(caster);
      // What is clear throws a faint shadow on the floor, and none on other Parts.
      const onParts = takes === 1 ? throwShadow(piece) : undefined;
      shadows.push(({ parts }) => {
        const { look, clear } = parts[name]!;
        const [opacity, xray] = [look.opacity * clear, look.xray];
        caster.shade = takes * opacity * (1 - 0.7 * xray);
        onParts?.(opacity * (1 - xray));
      });
    }
    const face = faces[name];
    if (face !== undefined) {
      // A piece of the Part, so that it fades and xrays with it; it throws no shadow, as the face under it does.
      const shown = screen(face);
      part.add(shown.mesh);
      pieces.push(shown.mesh);
      screens.set(name, shown);
    }
    parts.set(name, part);
    looks.set(name, dress(part, pieces));
    boxes.set(name, box);
    scene.add(part);
  }
  const lights = light(renderer, scene);
  const ground = floor(renderer, scene, casters, bare);

  const camera = new PerspectiveCamera();
  // Behind the Assembly but in the 3D scene, so that glass can refract it.
  const background = new Color();
  if (!bare) scene.background = background;
  return {
    scene,
    camera,
    parts,
    boxes,
    screens,
    show(state) {
      background.set(state.background);
      const { position, target, fov } = state.camera;
      const { near, far } = depthsOf(state.camera);
      camera.position.set(...position);
      camera.lookAt(...target);
      camera.fov = fov;
      camera.near = near;
      camera.far = far;

      for (const [name, part] of parts) setPose(part, state.parts[name]!.pose);
      // See-through Parts are drawn over what is behind them. By their nearest corner, so that one around another comes after it.
      const forward = camera.getWorldDirection(new Vector3());
      const depth = new Map([...boxes].map(([name, box]) => [name, nearest(box, forward, parts.get(name)!.matrix)]));
      [...parts.keys()]
        .sort((a, b) => depth.get(b)! - depth.get(a)!)
        .forEach((name, order) => {
          const { look, clear } = state.parts[name]!;
          looks.get(name)!.show({ ...look, opacity: look.opacity * clear }, state.accent, order);
        });

      const around = spaceOf(state, boxes, [...boxes.keys()]);
      for (const set of shadows) set(state);
      ground.show(around, lights.show(state.light, around), background);
    },
  };
}

/** The box around some of the Parts where a state has them, or, while a Movement plays, the calmer one that the state gives. */
export function spaceOf(state: AssemblyState, boxes: ReadonlyMap<string, Box3>, names: readonly string[]): Box3 {
  if (state.around !== undefined) return toBox3(state.around);
  const around = new Box3();
  for (const name of names) {
    const { pose, box } = state.parts[name]!;
    around.union(box !== undefined ? toBox3(box) : boxes.get(name)!.clone().applyMatrix4(new Matrix4().fromArray(pose)));
  }
  return around;
}

const toBox3 = ({ min, max }: Space) => new Box3(new Vector3(...min), new Vector3(...max));

/** Put a Part's group where its pose says. */
export function setPose(part: Group, pose: PartPose): void {
  part.matrixAutoUpdate = false;
  part.matrix.fromArray(pose);
  part.matrixWorldNeedsUpdate = true;
}

/** How far along `forward` the first corner of a Part's box is, with the Part placed by `matrix`. */
function nearest({ min, max }: Box3, forward: Vector3, matrix: Matrix4): number {
  const [x, y, z, place] = [new Vector3(), new Vector3(), new Vector3(), new Vector3().setFromMatrixPosition(matrix)];
  matrix.extractBasis(x, y, z);
  // As seen from the Part itself.
  const direction = new Vector3(forward.dot(x), forward.dot(y), forward.dot(z));
  return Math.min(min.x * direction.x, max.x * direction.x) + Math.min(min.y * direction.y, max.y * direction.y) + Math.min(min.z * direction.z, max.z * direction.z) + forward.dot(place);
}
