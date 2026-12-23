/**
 * Spike: draws an Assembly in a style. One shader for every style; a style is only numbers and
 * colours for it (`Solid` in ../materials.ts).
 *
 *   1  what the light sees        depth from the light, for shadows
 *   2  what the camera sees       per pixel: which Part, which way it faces, how far, how lit
 *   3  the drawing                colour, hatching, dots, wash and lines, from 2 alone
 *
 * Parts that are fading are drawn by drawing twice, without and with them, and mixing the two:
 * so also a half gone Part is a drawing, not a mist.
 */
import type { Box, OpenFile, Painter } from 'etoki';
import { BufferGeometry, Color, DataTexture, DepthTexture, DoubleSide, EdgesGeometry, FloatType, GLSL3, GreaterDepth, HalfFloatType, LineSegments, Matrix4, Mesh, NearestFilter, OrthographicCamera, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, Box3, Group, Sphere, type MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { moved } from '../../../plugins/3d/src/box.ts';
import { Hand } from '../../../plugins/3d/src/hand.ts';
import type { AssemblyState } from '../../../plugins/3d/src/state.ts';
import type { Solid } from '../materials.ts';
import { DRAWING, FULL, SEEN } from './shaders.ts';

/** How far a Part slid; what a Movement does besides is not in this spike. */
const placeOf = (pose: readonly number[]) => pose.slice(12, 15) as [number, number, number];

/** What the styled Component adds to an Assembly's state. */
export interface StyledState extends AssemblyState {
  solid: Required<Solid>;
  paper: string;
  /** By Part id: its tone in light, as it is, and in shade. */
  colours: Record<string, [string, string, string]>;
  /** Seconds since it appeared. */
  t: number;
}

const MOST = 64;
export async function openStyled(first: StyledState, openFile: OpenFile, changed: () => void): Promise<Painter<StyledState>> {
  const glb = await (await openFile(first.file)).arrayBuffer();
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true }); renderer.autoClear = false; renderer.setClearColor(0, 0);
  const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');
  const scene = new Scene(), edges = new Scene(), parts = new Map<string, Group>(), boxes = new Map<string, Box3>(), wires = new Map<string, Group>();

  const light = { matrix: { value: new Matrix4() }, from: { value: new Vector3() }, map: { value: null as unknown }, soft: { value: 1 } };
  const seen = (id: number, shade: number) => new ShaderMaterial({ glslVersion: GLSL3, side: DoubleSide, uniforms: { ...{ lightMatrix: light.matrix, lightFrom: light.from, shadowMap: light.map, soft: light.soft }, id: { value: id }, shade: { value: shade }, away: { value: 1 } }, vertexShader: SEEN.vertex, fragmentShader: SEEN.fragment });
  const depthOnly = new ShaderMaterial({ side: DoubleSide, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
  const wire = new ShaderMaterial({ depthFunc: GreaterDepth, depthWrite: false, vertexShader: depthOnly.vertexShader, fragmentShader: 'void main() { if (mod(gl_FragCoord.x + gl_FragCoord.y, 14.0) > 8.0) discard; gl_FragColor = vec4(1.0); }' });
  const materials: ShaderMaterial[] = [];
  [...file.scene.children].forEach((node, i) => {
    const part = new Group(); part.add(node); const w = new Group();
    const box = new Box3().setFromObject(part, true);
    part.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      // What a piece is made of still shows, as how light or dark its tone is.
      const { r, g, b } = (o.material as MeshStandardMaterial).color ?? new Color(0.5, 0.5, 0.5); const m = seen(i + 2, Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b)); o.material = m; materials.push(m);
      o.updateWorldMatrix(true, false); const line = new LineSegments(new EdgesGeometry(o.geometry as BufferGeometry, 28), wire); line.applyMatrix4(o.matrixWorld); w.add(line);
    });
    parts.set(node.name, part); boxes.set(node.name, box); wires.set(node.name, w); scene.add(part); edges.add(w);
  });
  const ground = new Mesh(new PlaneGeometry(2, 2), seen(1, 0)); ground.rotation.x = -Math.PI / 2; materials.push(ground.material); scene.add(ground);

  const shadow = new WebGLRenderTarget(2048, 2048, { depthTexture: new DepthTexture(2048, 2048), minFilter: NearestFilter, magFilter: NearestFilter }); light.map.value = shadow.depthTexture; const sun = new OrthographicCamera();
  // The furthest a buffer is drawn finer than the picture, for smooth edges.
  let fine = 2; const g = new WebGLRenderTarget(4, 4, { count: 2, type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter }); g.textures[1]!.type = UnsignedByteType;
  const hidden = new WebGLRenderTarget(4, 4);
  const table = new DataTexture(new Float32Array(MOST * 4 * 4), 4, MOST, RGBAFormat, FloatType); table.minFilter = table.magFilter = NearestFilter;
  const camera = new PerspectiveCamera();
  const drawing = new ShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, transparent: true, vertexShader: FULL, fragmentShader: DRAWING, uniforms: Object.fromEntries(['g0', 'g1', 'hiddenLines', 'table', 'origin', 'whole', 'px', 'fine', 'paper', 'ink', 'accent', 'ground', 'steps', 'contrast', 'own', 'fill', 'line', 'wobble', 'twice', 'lineTone', 'hatch', 'dots', 'dotInk', 'wash', 'glass', 'drop', 'grain', 'hiddenShare', 'groundShare', 'arrive', 'share', 'offset', 'flat_', 'plain_'].map((name) => [name, { value: null as any }])) });
  const page = new Scene(); page.add(Object.assign(new Mesh(new PlaneGeometry(2, 2), drawing), { frustumCulled: false })); const flat = new OrthographicCamera();

  let state = first, closed = false, hand = new Hand(), turned: StyledState | undefined;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }); canvas.addEventListener('webglcontextrestored', () => { if (!closed) changed(); });
  const colour = (hex: string) => { const c = new Color().setStyle(hex, ''); return new Vector3(c.r, c.g, c.b); };

  function render(at: StyledState, whole: Box, part: { x: number; y: number; width: number; height: number }, px: number): void {
    const { solid } = at; const { width, height } = part;
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    fine = width * height > 3e6 ? 1 : 2; g.setSize(width * fine, height * fine); hidden.setSize(width, height);
    const { position, target, fov } = at.camera; const eye = new Vector3(...position), look = new Vector3(...target); const distance = eye.distanceTo(look);
    camera.position.copy(eye); camera.lookAt(look); Object.assign(camera, { fov, near: distance / 60, far: distance * 60, aspect: whole.width / whole.height }); camera.setViewOffset(whole.width, whole.height, part.x - whole.x, part.y - whole.y, width, height); camera.updateMatrixWorld();

    const around = new Box3(); const share = new Map<string, number>();
    for (const [name, group] of parts) { const p = at.parts[name]!; group.position.set(...placeOf(p.pose)); wires.get(name)!.position.set(...placeOf(p.pose)); share.set(name, p.look.opacity * p.clear * (1 - 0.86 * p.look.xray)); if (p.look.opacity > 0) around.union(boxes.get(name)!.clone().translate(group.position)); }
    // The light comes from the upper left of the picture, as in everything that is drawn flat: it stands still and the product turns.
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize(), front = new Vector3(right.z, 0, -right.x).negate(); const [lx, ly, lz] = solid.light;
    light.from.value.copy(right).multiplyScalar(lx!).addScaledVector(new Vector3(0, 1, 0), ly!).addScaledVector(front, lz!).normalize(); light.soft.value = solid.soft;
    const { center, radius } = around.getBoundingSphere(new Sphere()); sun.position.copy(center).addScaledVector(light.from.value, radius * 2); sun.lookAt(center); const reach = radius * 1.02; Object.assign(sun, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.01, far: radius * 4 }); sun.updateProjectionMatrix(); sun.updateMatrixWorld();
    light.matrix.value.makeTranslation(0.5, 0.5, 0.5).scale(new Vector3(0.5, 0.5, 0.5)).multiply(sun.projectionMatrix).multiply(sun.matrixWorldInverse);
    ground.position.set(center.x, around.min.y - 0.002, center.z); ground.scale.setScalar(radius * 6);
    for (const m of materials) m.uniforms['away']!.value = distance;

    // What the drawing has to know of each Part. Hatching and dots are fastened to where a Part's middle is seen, so they go with it.
    const data = table.image.data as Float32Array; let i = 2;
    for (const [name, group] of parts) { const [hi, mid, lo] = at.colours[name]!.map(colour); const { look: l } = at.parts[name]!; const [r, gg, b, a] = l.tint; const tinted = (c: Vector3) => (a > 0 ? c.multiplyScalar(1 - a).add(new Vector3(r, gg, b)) : c); const middle = boxes.get(name)!.getCenter(new Vector3()).add(group.position); const near = eye.distanceTo(middle) / distance; middle.project(camera); data.set([...tinted(hi!), l.highlight, ...tinted(mid!), 1 / near, ...tinted(lo!), 0, (middle.x * 0.5 + 0.5) * width, (middle.y * 0.5 + 0.5) * height, 0, 0], i * 16); i++; }
    table.needsUpdate = true;
    const u = drawing.uniforms; const set = (values: Record<string, unknown>) => { for (const [k, v] of Object.entries(values)) u[k]!.value = v; };
    set({ g0: g.textures[0], g1: g.textures[1], hiddenLines: hidden.texture, table, origin: new Vector2(part.x - whole.x, whole.height - (part.y - whole.y) - height), whole: new Vector2(whole.width, whole.height), px, fine, paper: colour(at.paper), ink: colour(solid.ink), accent: colour(at.accent), ground: colour(solid.ground.colour), groundShare: solid.ground.share, flat_: solid.ground.hard ? 1 : 0, plain_: solid.ground.plain ? 1 : 0, steps: solid.steps, contrast: solid.contrast, own: solid.material, fill: solid.fill, line: new Vector2(...solid.line), wobble: solid.wobble, twice: solid.twice, lineTone: solid.lineTone, hatch: solid.hatch, dots: solid.dots, dotInk: colour(solid.dotInk), wash: solid.wash, glass: solid.glass, drop: solid.drop, grain: solid.grain, hiddenShare: solid.hidden, offset: new Vector2(...solid.offset), arrive: solid.arrive > 0 ? Math.min(1, at.t / solid.arrive) : 1 });

    const shares = [...share.values()]; const fading = Math.max(0, ...shares.filter((x) => x < 0.995)); const full = shares.some((x) => x >= 0.995);
    renderer.setRenderTarget(null); renderer.clear();
    const pass = (shown: (x: number) => boolean, strength: number, add: boolean) => {
      for (const [name, group] of parts) wires.get(name)!.visible = group.visible = shown(share.get(name)!);
      ground.visible = false; renderer.setRenderTarget(shadow); renderer.clear(); scene.overrideMaterial = depthOnly; renderer.render(scene, sun); scene.overrideMaterial = null;
      ground.visible = solid.ground.share > 0 && camera.position.y > ground.position.y; renderer.setRenderTarget(g); renderer.clear(); renderer.render(scene, camera);
      if (solid.hidden > 0) { ground.visible = false; renderer.setRenderTarget(hidden); renderer.clear(); depthOnly.colorWrite = false; scene.overrideMaterial = depthOnly; renderer.render(scene, camera); scene.overrideMaterial = null; depthOnly.colorWrite = true; renderer.render(edges, camera); }
      renderer.setRenderTarget(null); u['share']!.value = strength;
      // Two drawings mixed: the shares of both together are one.
      Object.assign(drawing, { blending: 5, blendEquation: 100, blendSrc: 201, blendDst: add ? 201 : 200 }); renderer.render(page, flat);
    };
    if (full && fading > 0) { pass((x) => x >= 0.995, 1 - fading, false); pass((x) => x > 0, fading, true); } else if (full || fading > 0) pass((x) => x > 0, full ? 1 : fading, false);
  }

  return {
    async ready(next) { state = next; if (renderer.getContext().isContextLost()) throw new Error('The browser stopped drawing 3D'); },
    draw(ctx, box) {
      const { a: sx, d: sy, e: dx, f: dy } = ctx.getTransform(); const whole = { x: box.x * sx + dx, y: box.y * sy + dy, width: box.width * sx, height: box.height * sy };
      const x = Math.max(0, Math.floor(whole.x)), y = Math.max(0, Math.floor(whole.y)); const width = Math.min(ctx.canvas.width, Math.ceil(whole.x + whole.width)) - x, height = Math.min(ctx.canvas.height, Math.ceil(whole.y + whole.height)) - y; if (width <= 0 || height <= 0) return;
      const there = [...boxes].flatMap(([name, { min, max }]) => (state.parts[name]!.look.opacity > 0 ? [moved({ min: min.toArray(), max: max.toArray() }, placeOf(state.parts[name]!.pose))] : []));
      const shown = { ...state, camera: hand.camera({ camera: state.camera, aspect: whole.width / whole.height, parts: there }) }; turned = shown.camera === state.camera ? undefined : shown;
      render(shown, whole, { x, y, width, height }, sy);
      ctx.save(); ctx.resetTransform(); ctx.drawImage(canvas, x, y); ctx.restore();
    },
    byHand: { holds: (x, y) => hand.holds(x, y), holdsAny: () => hand.holdsAny(), turn: (r, d) => hand.turn(r, d), zoom: (by) => hand.zoom(by), wayBack: () => hand.wayBack(), back: (share) => hand.release(share), shown: () => turned },
    rest() { hand = new Hand(); turned = undefined; },
    close() { closed = true; renderer.dispose(); renderer.forceContextLoss(); },
  };
}
