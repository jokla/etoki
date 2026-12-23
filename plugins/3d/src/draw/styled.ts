/**
 * Draws an Assembly in the project's Style. One shader for all Styles: each is only numbers and
 * colours for it (src/drawing.ts).
 *
 *   1  what the light sees     depth from the light, for shadows
 *   2  what the camera sees    per pixel: which Part, which way it faces, how far, how lit
 *   3  the drawing             colour, hatching, dots, wash and lines, from 2 alone
 *
 * What is only partly there, such as a fading Part or glass, is not made see-through: the picture is
 * drawn without it and with it, and the two are mixed. So a Part half gone is a drawing, not a mist.
 */
import {
  AddEquation,
  Box3,
  type BufferGeometry,
  CustomBlending,
  DataTexture,
  DepthTexture,
  DoubleSide,
  EdgesGeometry,
  FloatType,
  GLSL3,
  GreaterDepth,
  Group,
  HalfFloatType,
  LineSegments,
  Matrix4,
  Mesh,
  NearestFilter,
  NoColorSpace,
  OneFactor,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Sphere,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  type CanvasTexture,
  type IUniform,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { depthsOf } from '../camera.ts';
import type { AssemblyState } from '../state.ts';
import type { Seen } from './canvas.ts';
import { valueOf } from './materials.ts';
import type { Built, Way } from './painter.ts';
import { setPose, spaceOf } from './scene.ts';
import { screen, type Screen } from './screens.ts';
import { DRAWING, FULL, PLACED, SEEN } from './styled-shaders.ts';
import { warmStates, WARM } from './warm.ts';

/** Pixels along a side of what the light sees. */
const SHADOW = 2048;
/** Up to this many pixels, edges are looked at twice as finely as they are drawn, unless it has to be quick. */
const FINE_UP_TO = 3e6;
/** How far around an Assembly its drawing reaches: the glow of glass and strayed lines. In pixels of a frame 1080 high. */
const ROOM = 60;
/** How much of a Part is left under xray, and how many different amounts of being there are told apart. */
const XRAY = 0.14;
const MOST_LAYERS = 4;
/** Ids in the buffers: nothing, the floor, then the Parts. */
const [GROUND, FIRST] = [1, 2];

export function openStyled(canvas: HTMLCanvasElement): Way {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true });
  renderer.autoClear = false;
  return { renderer, build: (glb, first) => build(renderer, glb, first) };
}

/** A piece that the light and the camera see, and how much of it hides what is behind. */
interface Piece {
  part: string;
  mesh: Mesh;
  solid: number;
  /** Its edges, for those out of sight. */
  wire?: LineSegments;
}

async function build(renderer: WebGLRenderer, glb: ArrayBuffer, first: AssemblyState): Promise<Built> {
  const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');
  const { drawing: how } = first.styling!;
  // Here, because the renderer forgets it when the browser takes WebGL away.
  renderer.setClearColor(0x000000, 0);
  const nodes = [...file.scene.children];
  const pictures = first.screens !== undefined;
  const defines = pictures ? { PICTURES: '' } : {};

  const scene = new Scene();
  const edges = new Scene();
  const parts = new Map<string, Group>();
  const boxes = new Map<string, Box3>();
  const screens = new Map<string, Screen>();
  const pieces: Piece[] = [];

  const light = { lightMatrix: { value: new Matrix4() }, lightFrom: { value: new Vector3() }, shadowMap: { value: null as DepthTexture | null }, soft: { value: how.floor.soft }, away: { value: 1 }, skip: { value: 0 } };
  const seen = (id: number, shade: number, picture?: CanvasTexture) =>
    new ShaderMaterial({ glslVersion: GLSL3, side: DoubleSide, defines: { ...defines, ...(picture !== undefined ? { PICTURE: '' } : {}) }, uniforms: { ...light, id: { value: id }, shade: { value: shade }, picture: { value: picture ?? null } }, vertexShader: SEEN.vertex, fragmentShader: SEEN.fragment });
  const depthOnly = new ShaderMaterial({ side: DoubleSide, vertexShader: PLACED, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
  // Only where something is in front of it.
  const dashes = new ShaderMaterial({ depthFunc: GreaterDepth, depthWrite: false, vertexShader: PLACED, fragmentShader: 'void main() { if (mod(gl_FragCoord.x + gl_FragCoord.y, 14.0) > 8.0) discard; gl_FragColor = vec4(1.0); }' });

  nodes.forEach((node, i) => {
    const { name } = node;
    // The node's own place undoes the compression, so a Part gets a group around it to move by.
    const part = new Group();
    part.add(node);
    boxes.set(name, new Box3().setFromObject(part, true));
    const lines = new Group();
    const own: Mesh[] = [];
    part.traverse((o) => {
      if (o instanceof Mesh) own.push(o);
    });
    for (const mesh of own) {
      const { lightness, solid } = valueOf(mesh);
      mesh.material = seen(FIRST + i, lightness);
      const piece: Piece = { part: name, mesh, solid };
      if (how.hidden > 0) {
        mesh.updateWorldMatrix(true, false);
        piece.wire = new LineSegments(new EdgesGeometry(mesh.geometry as BufferGeometry, 28), dashes);
        piece.wire.applyMatrix4(mesh.matrixWorld);
        lines.add(piece.wire);
      }
      pieces.push(piece);
    }
    const face = first.screens?.[name];
    if (face !== undefined) {
      const shown = screen(face, (picture) => {
        // Its colours go through as they are: the drawing is in what the screen shows, too.
        picture.colorSpace = NoColorSpace;
        return seen(FIRST + i, 0, picture);
      });
      part.add(shown.mesh);
      screens.set(name, shown);
    }
    parts.set(name, part);
    scene.add(part);
    edges.add(lines);
    // Moved together.
    part.userData['lines'] = lines;
  });
  const floor = new Mesh(new PlaneGeometry(2, 2), seen(GROUND, 0));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const shadow = new WebGLRenderTarget(SHADOW, SHADOW, { depthTexture: new DepthTexture(SHADOW, SHADOW), minFilter: NearestFilter, magFilter: NearestFilter });
  light.shadowMap.value = shadow.depthTexture;
  const sun = new OrthographicCamera();
  // Half floats count to 2048 without a gap.
  const buffer = new WebGLRenderTarget(4, 4, { count: pictures ? 3 : 2, type: nodes.length + FIRST > 2000 ? FloatType : HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
  for (const texture of buffer.textures.slice(1)) texture.type = UnsignedByteType;
  const hidden = new WebGLRenderTarget(4, 4);
  // Four numbers four times for each id: its colours in light, as it is and in shade, and where its middle is seen.
  const table = new DataTexture(new Float32Array((nodes.length + FIRST) * 16), 4, nodes.length + FIRST, RGBAFormat, FloatType);
  table.minFilter = table.magFilter = NearestFilter;

  const uniforms: Record<string, IUniform> = {
    seen: { value: buffer.textures[0] },
    lit: { value: buffer.textures[1] },
    shown: { value: buffer.textures[2] ?? null },
    hiddenLines: { value: hidden.texture },
    table: { value: table },
    origin: { value: new Vector2() },
    whole: { value: new Vector2() },
    px: { value: 1 },
    fine: { value: 2 },
    arrive: { value: 1 },
    share: { value: 1 },
    paper: { value: raw(first.styling!.paper) },
    accent: { value: raw(first.accent) },
    ink: { value: raw(how.ink) },
    dotInk: { value: raw(how.dotInk) },
    floorColour: { value: raw(how.floor.colour) },
    floorShare: { value: how.floor.share },
    floorHard: { value: how.floor.hard },
    floorPlain: { value: how.floor.plain },
    line: { value: new Vector2(...how.line) },
    offset: { value: new Vector2(...how.offset) },
    hiddenShare: { value: how.hidden },
    own: { value: how.material },
    ...Object.fromEntries((['steps', 'contrast', 'fill', 'wobble', 'twice', 'lineTone', 'hatch', 'dots', 'wash', 'glass', 'drop', 'grain'] as const).map((key) => [key, { value: how[key] }])),
  };
  const drawing = new ShaderMaterial({ glslVersion: GLSL3, defines, uniforms, vertexShader: FULL, fragmentShader: DRAWING, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor });
  const page = new Scene();
  page.add(Object.assign(new Mesh(new PlaneGeometry(2, 2), drawing), { frustumCulled: false }));
  const flat = new OrthographicCamera();
  const camera = new PerspectiveCamera();
  const set = (values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) uniforms[name]!.value = value;
  };

  function aim(state: AssemblyState, { whole, x, y, width, height }: Seen): void {
    const { position, target, fov } = state.camera;
    const { near, far, reach, skip } = depthsOf(state.camera);
    camera.position.set(...position);
    camera.lookAt(...target);
    Object.assign(camera, { fov, near, far, aspect: whole.width / whole.height });
    camera.setViewOffset(whole.width, whole.height, x - whole.x, y - whole.y, width, height);
    camera.updateMatrixWorld();
    light.away.value = reach;
    light.skip.value = skip;
  }

  /** The light comes from the same side of the picture as in everything drawn flat: it stands still, and the product turns. */
  function shine(around: Box3): void {
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const front = new Vector3(-right.z, 0, right.x);
    const [across, up, towards] = how.light;
    const from = light.lightFrom.value.copy(right).multiplyScalar(across).addScaledVector(front, towards).setY(up).normalize();
    const { center, radius } = around.getBoundingSphere(new Sphere());
    sun.position.copy(center).addScaledVector(from, radius * 2);
    sun.lookAt(center);
    const reach = radius * 1.02;
    Object.assign(sun, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.01, far: radius * 4 });
    sun.updateProjectionMatrix();
    sun.updateMatrixWorld();
    light.lightMatrix.value.makeTranslation(0.5, 0.5, 0.5).scale(new Vector3(0.5, 0.5, 0.5)).multiply(sun.projectionMatrix).multiply(sun.matrixWorldInverse);
    floor.position.set(center.x, around.min.y - 0.002, center.z);
    floor.scale.setScalar(radius * 6);
  }

  /** What the drawing has to know of each Part. Hatching and dots are fastened to where its middle is seen, so they go with it. */
  function describe(state: AssemblyState, width: number, height: number): void {
    const data = table.image.data as Float32Array;
    [...parts].forEach(([name, part], i) => {
      const { look } = state.parts[name]!;
      const [r, g, b, covers] = look.tint;
      const [inLight, own, inShade] = state.styling!.colours[name]!.map((colour) => raw(colour).multiplyScalar(1 - covers).add(new Vector3(r, g, b)));
      const middle = boxes.get(name)!.getCenter(new Vector3()).applyMatrix4(part.matrix);
      const near = Math.max(0.01, (camera.position.distanceTo(middle) - light.skip.value) / light.away.value);
      middle.project(camera);
      data.set([...inLight!, look.highlight, ...own!, 1 / near, ...inShade!, 0, (middle.x * 0.5 + 0.5) * width, (middle.y * 0.5 + 0.5) * height, 0, 0], (FIRST + i) * 16);
    });
    table.needsUpdate = true;
  }

  /** Where in the picture the Assembly and its shadow are, with room around them for lines and light; undefined where they may be all over it. From the lower left. */
  function placeOf(around: Box3, width: number, height: number, px: number): Vector4 | undefined {
    const from = light.lightFrom.value;
    const [low, high] = [new Vector2(Infinity, Infinity), new Vector2(-Infinity, -Infinity)];
    const toCamera = camera.matrixWorldInverse;
    for (let i = 0; i < 8; i++) {
      const corner = new Vector3(i & 1 ? around.max.x : around.min.x, i & 2 ? around.max.y : around.min.y, i & 4 ? around.max.z : around.min.z);
      const cast = corner.clone().addScaledVector(from, (floor.position.y - corner.y) / from.y);
      for (const point of how.floor.share > 0 ? [corner, cast] : [corner]) {
        // Beside or behind the camera, a corner says nothing of where in the picture its edges are.
        if (point.clone().applyMatrix4(toCamera).z > -camera.near) return undefined;
        const { x, y } = point.project(camera);
        low.min(new Vector2(x, y));
        high.max(new Vector2(x, y));
      }
    }
    const room = ROOM * px;
    const [left, bottom] = [Math.max(0, Math.floor((low.x * 0.5 + 0.5) * width - room)), Math.max(0, Math.floor((low.y * 0.5 + 0.5) * height - room))];
    const [right, top] = [Math.min(width, Math.ceil((high.x * 0.5 + 0.5) * width + room)), Math.min(height, Math.ceil((high.y * 0.5 + 0.5) * height + room))];
    return new Vector4(left, bottom, Math.max(0, right - left), Math.max(0, top - bottom));
  }

  /** Draw into this from now on, with nothing in it: not even outside where will be drawn, as lines look a little past that. */
  const into = (target: WebGLRenderTarget | null) => {
    const within = target?.scissorTest ?? false;
    if (target !== null) target.scissorTest = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    if (target === null || !within) return;
    target.scissorTest = true;
    renderer.setRenderTarget(target);
  };
  /** Draw what is there at least this much, and add this share of it to the picture. */
  function draw(shares: ReadonlyMap<Piece, number>, least: number, share: number, place: Vector4 | undefined): void {
    for (const [{ mesh, wire }, there] of shares) {
      mesh.visible = there >= least;
      if (wire !== undefined) wire.visible = mesh.visible;
    }
    floor.visible = false;
    scene.overrideMaterial = depthOnly;
    into(shadow);
    renderer.render(scene, sun);
    if (how.hidden > 0) {
      into(hidden);
      depthOnly.colorWrite = false;
      renderer.render(scene, camera);
      depthOnly.colorWrite = true;
      renderer.render(edges, camera);
    }
    scene.overrideMaterial = null;
    // From below, the floor would hide everything.
    floor.visible = how.floor.share > 0 && camera.position.y > floor.position.y;
    into(buffer);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    set({ share });
    if (place !== undefined) {
      // In pixels as they are, whatever the renderer takes for one.
      renderer.setScissor(place);
      renderer.setScissorTest(true);
    }
    renderer.render(page, flat);
    renderer.setScissorTest(false);
  }

  const built: Built = {
    boxes,
    screens,
    render(state, area, scale, quick) {
      const { whole, x, y, width, height } = area;
      renderer.setScissorTest(false);
      const fine = quick || width * height > FINE_UP_TO ? 1 : 2;
      buffer.setSize(width * fine, height * fine);
      hidden.setSize(width, height);

      const shares = new Map<Piece, number>();
      for (const [name, part] of parts) {
        const { look, pose, clear } = state.parts[name]!;
        setPose(part, pose);
        setPose(part.userData['lines'] as Group, pose);
        const there = look.opacity * clear * (1 - (1 - XRAY) * look.xray);
        for (const piece of pieces) if (piece.part === name) shares.set(piece, there * piece.solid);
      }
      const around = spaceOf(state, boxes, [...parts.keys()].filter((name) => state.parts[name]!.look.opacity > 0));
      into(null);
      const levels = layersOf([...shares.values()]);
      if (levels.length === 0) return;

      aim(state, area);
      shine(around);
      describe(state, width, height);
      const { since } = state.styling!;
      set({ origin: new Vector2(x - whole.x, whole.height - (y - whole.y) - height), whole: new Vector2(whole.width, whole.height), px: scale, fine, arrive: how.arrive > 0 ? Math.min(1, since / how.arrive) : 1 });
      // The shares of all drawings together are as much as the most solid piece is there.
      const place = placeOf(around, width, height, scale);
      for (const target of [buffer, hidden]) {
        const by = target === buffer ? fine : 1;
        target.scissorTest = place !== undefined;
        if (place !== undefined) target.scissor.copy(place).multiplyScalar(by);
      }
      levels.forEach((level, i) => draw(shares, level.least, level.share - (levels[i + 1]?.share ?? 0), place));
    },
  };
  for (const state of warmStates(first)) built.render(state, WARM, 1, true);
  return built;
}

/**
 * The different amounts to which pieces are there, the most first: each is drawn with all that are
 * there at least as much. Every one costs a drawing, so those closest to each other are taken together.
 */
export function layersOf(shares: readonly number[]): { share: number; least: number }[] {
  const layers = [...new Set(shares.map((share) => (share > 0.995 ? 1 : Math.round(share * 1000) / 1000)))].filter((share) => share > 0.004).sort((a, b) => b - a).map((share) => ({ share, least: share - 0.001 }));
  while (layers.length > MOST_LAYERS) {
    const gaps = layers.slice(1).map((layer, i) => layers[i]!.share - layer.share);
    const i = gaps.indexOf(Math.min(...gaps));
    const [a, b] = [layers[i]!, layers[i + 1]!];
    layers.splice(i, 2, { share: a.share === 1 ? 1 : (a.share + b.share) / 2, least: b.least });
  }
  return layers;
}

/** A colour as it is written, for a picture that is drawn in the colours of the screen. */
const raw = (hex: string) => new Vector3(...[1, 3, 5].map((at) => parseInt((hex.length === 4 ? hex.replace(/[^#]/g, '$&$&') : hex).slice(at, at + 2), 16) / 255));
