/**
 * How an Assembly is lit. Each setup is a room of soft lamps, made here in code, that surfaces
 * mirror and are lit by, and a key light that comes from one side and casts shadows. The room is
 * never seen itself: behind the Assembly is the theme's background.
 */
import { BackSide, BoxGeometry, Color, CubeCamera, DirectionalLight, HalfFloatType, LinearMipmapLinearFilter, Mesh, NeutralToneMapping, PCFShadowMap, PMREMGenerator, Scene, ShaderMaterial, Sphere, SphereGeometry, Vector3, Vector4, WebGLCubeRenderTarget, type Box3, type WebGLRenderer } from 'three';
import { LIGHTS, type Light, type LightName } from '../light.ts';
import type { Vec3 } from '../model.ts';

/** A rectangular lamp far away. Sizes are half its width and height as seen from 1 away; `soft` is how wide its edge is. */
interface Lamp {
  at: Vec3;
  size: [number, number];
  soft: number;
  colour: string;
  power: number;
}

interface Setup {
  /** What is all around, from above to below. */
  room: { top: number; middle: number; bottom: number };
  lamps: Lamp[];
  key: { from: Vec3; colour: string; power: number };
  /** How dark the shadow on the floor is: where things touch it, and around them. */
  shadow: { near: number; wide: number };
}

const SETUPS: Record<LightName, Setup> = {
  /** Product photo: a large lamp above, a long one at each side, and darkness between them for edges to stand out. The light comes from the left, and little from the front, so that a light-coloured product shows its shape and is not one white patch. */
  studio: {
    room: { top: 0.32, middle: 0.13, bottom: 0.14 },
    lamps: [
      { at: [0.1, 1, 0.25], size: [0.85, 0.6], soft: 0.12, colour: '#ffffff', power: 1.35 },
      { at: [-1, 0.35, 0.45], size: [0.32, 0.9], soft: 0.08, colour: '#f7faff', power: 2.4 },
      { at: [1, 0.3, 0.15], size: [0.22, 0.9], soft: 0.06, colour: '#fffaf2', power: 1.5 },
      { at: [0.2, 0.25, -1], size: [1.1, 0.25], soft: 0.15, colour: '#ffffff', power: 1.6 },
      // Low in front and faint, so that flat faces towards the viewer are not blank.
      { at: [0.2, -0.3, 1], size: [0.9, 0.3], soft: 0.45, colour: '#ffffff', power: 0.3 },
    ],
    key: { from: [-1.1, 1.6, 0.8], colour: '#fff6e8', power: 1.7 },
    shadow: { near: 0.42, wide: 0.3 },
  },
  /** An overcast day: the same light from every side, so faces differ little, metal mirrors no lamps and shadows are faint. */
  soft: {
    room: { top: 1, middle: 1, bottom: 0.95 },
    lamps: [],
    key: { from: [-0.3, 2, 0.6], colour: '#fff6ea', power: 0.03 },
    shadow: { near: 0.12, wide: 0.08 },
  },
  /** A dark room: a cool and a warm lamp from behind draw the outlines, and things that shine by themselves stand out. */
  dark: {
    room: { top: 0.09, middle: 0.06, bottom: 0.05 },
    lamps: [
      { at: [-1, 0.45, -0.25], size: [0.2, 1], soft: 0.1, colour: '#a9c8ff', power: 5 },
      { at: [1, 0.35, -0.35], size: [0.16, 1], soft: 0.1, colour: '#ffcf9e', power: 3.6 },
      { at: [-0.1, 1, -0.35], size: [0.9, 0.16], soft: 0.12, colour: '#dfe9ff', power: 2.2 },
      { at: [0.3, 0.35, 1], size: [0.5, 0.5], soft: 0.4, colour: '#c4d4f2', power: 0.35 },
    ],
    key: { from: [-1.1, 1.9, -0.3], colour: '#b9d0ff', power: 0.9 },
    shadow: { near: 0.6, wide: 0.4 },
  },
};

/** The most lamps all setups have together. */
const LAMPS = LIGHTS.flatMap((name) => SETUPS[name].lamps.map((lamp) => ({ name, lamp })));

/** The light at one moment. */
export interface Lit {
  /** From the Assembly towards the key light. */
  from: Vector3;
  shadow: { near: number; wide: number };
}

export interface Lights {
  /** `around` is the box around all Parts where they are, over which the key light's shadows reach. */
  show(light: Light, around: Box3): Lit;
  dispose(): void;
}

/** Bright light keeps its colour instead of turning white, so products look the colour they are. The background is not affected. */
export function prepareRenderer(renderer: WebGLRenderer): void {
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
}

/** The lights of a scene. */
export function light(renderer: WebGLRenderer, scene: Scene): Lights {
  const generator = new PMREMGenerator(renderer);
  const room = makeRoom();
  const key = new DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 2.5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.004;
  scene.add(key, key.target);

  // Making a room ready to be mirrored is slow, so each is made once, when first needed. Between setups they are only added up.
  const rooms = new Map<LightName, WebGLCubeRenderTarget>();
  const roomOf = (name: LightName) => {
    let target = rooms.get(name);
    if (target === undefined) {
      room.set(name);
      rooms.set(name, (target = generator.fromScene(room.scene, 0, 0.1, 10) as WebGLCubeRenderTarget));
    }
    return target;
  };
  const between = blender(renderer);
  const environment = (light: Light) => {
    const lit = LIGHTS.filter((name) => light[name] > 0);
    return lit.length === 1 ? roomOf(lit[0]!) : between.blend(lit.map((name) => ({ room: roomOf(name), share: light[name] })));
  };

  const sum = (light: Light, of: (setup: Setup) => number) => LIGHTS.reduce((total, name) => total + light[name] * of(SETUPS[name]), 0);
  return {
    show(light, around) {
      scene.environment = environment(light).texture;
      const from = new Vector3(...([0, 1, 2] as const).map((i) => sum(light, ({ key }) => key.from[i] / Math.hypot(...key.from)))).normalize();
      const { center, radius } = around.getBoundingSphere(new Sphere());
      key.target.position.copy(center);
      key.position.copy(from).multiplyScalar(radius + 0.1).add(center);
      Object.assign(key.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.05, far: 2 * radius + 0.2 });
      key.shadow.camera.updateProjectionMatrix();
      key.intensity = sum(light, (setup) => setup.key.power);
      const channel = (c: 'r' | 'g' | 'b') => sum(light, (setup) => new Color(setup.key.colour)[c] * setup.key.power) / key.intensity;
      key.color.setRGB(channel('r'), channel('g'), channel('b'));
      return { from, shadow: { near: sum(light, (s) => s.shadow.near), wide: sum(light, (s) => s.shadow.wide) } };
    },
    dispose() {
      generator.dispose();
      for (const target of rooms.values()) target.dispose();
      between.dispose();
    },
  };
}

/** Adds up rooms that are ready to be mirrored: light adds up, so this is what the setups give together. */
function blender(renderer: WebGLRenderer): { blend(parts: readonly { room: WebGLCubeRenderTarget; share: number }[]): WebGLCubeRenderTarget; dispose(): void } {
  const material = new ShaderMaterial({
    side: BackSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: { rooms: { value: [] }, share: { value: [] }, level: { value: 0 } },
    vertexShader: 'varying vec3 direction;\nvoid main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 direction;
      uniform samplerCube rooms[${LIGHTS.length}];
      uniform float share[${LIGHTS.length}];
      uniform float level;
      void main() {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        ${LIGHTS.map((_, i) => `if (share[${i}] > 0.0) gl_FragColor.rgb += share[${i}] * textureLod(rooms[${i}], direction, level).rgb;`).join('\n        ')}
      }`,
  });
  const scene = new Scene();
  scene.add(new Mesh(new BoxGeometry(5, 5, 5), material));
  let target: WebGLCubeRenderTarget | undefined;
  return {
    blend(parts) {
      const { width, texture } = parts[0]!.room;
      if (target === undefined) {
        target = new WebGLCubeRenderTarget(width, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: false, depthBuffer: false });
        // As the generator makes them: a level for each roughness.
        target.texture.mipmaps = texture.mipmaps.map((level) => ({ ...level })) as typeof texture.mipmaps;
        target.texture.isPMREMTexture = true;
      }
      const { rooms, share, level } = material.uniforms as Record<string, { value: any }>;
      rooms!.value = LIGHTS.map((_, i) => parts[i]?.room.texture ?? null);
      share!.value = LIGHTS.map((_, i) => parts[i]?.share ?? 0);
      const camera = new CubeCamera(1, 10, target);
      texture.mipmaps.forEach((_, i) => {
        level!.value = i;
        camera.activeMipmapLevel = i;
        target!.viewport.set(0, 0, width >> i, width >> i);
        camera.update(renderer, scene);
      });
      target.viewport.set(0, 0, width, width);
      return target;
    },
    dispose: () => target?.dispose(),
  };
}

/** The room as a sphere around the origin, whose shader works out the light from each direction. */
function makeRoom(): { scene: Scene; set(setup: LightName): void } {
  const directions = LAMPS.map(({ lamp }) => new Vector3(...lamp.at).normalize());
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      room: { value: new Vector3() },
      at: { value: directions },
      // Which way each lamp's width goes; its height is at right angles to that.
      along: { value: directions.map((at) => (Math.abs(at.y) > 0.8 ? new Vector3(0, 0, 1).cross(at) : new Vector3(0, 1, 0).cross(at)).normalize()) },
      shape: { value: LAMPS.map(({ lamp }) => new Vector4(...lamp.size, lamp.soft, 0)) },
      colour: { value: LAMPS.map(() => new Vector3()) },
    },
    vertexShader: 'varying vec3 direction;\nvoid main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 room;
      uniform vec3 at[${LAMPS.length}];
      uniform vec3 along[${LAMPS.length}];
      uniform vec4 shape[${LAMPS.length}];
      uniform vec3 colour[${LAMPS.length}];
      void main() {
        vec3 d = normalize(direction);
        vec3 light = vec3(d.y > 0.0 ? mix(room.y, room.x, smoothstep(0.0, 0.9, d.y)) : mix(room.y, room.z, smoothstep(0.0, 0.6, -d.y)));
        for (int i = 0; i < ${LAMPS.length}; i++) {
          float ahead = dot(d, at[i]);
          if (ahead <= 0.0) continue;
          vec2 p = vec2(dot(d, along[i]), dot(d, cross(at[i], along[i]))) / ahead;
          vec2 edge = 1.0 - smoothstep(shape[i].xy - shape[i].z, shape[i].xy + shape[i].z, abs(p));
          light += colour[i] * edge.x * edge.y;
        }
        gl_FragColor = vec4(light, 1.0);
      }`,
  });
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(5, 64, 32), material));
  return {
    scene,
    set(setup) {
      const { room, colour } = material.uniforms as unknown as { room: { value: Vector3 }; colour: { value: Vector3[] } };
      const { top, middle, bottom } = SETUPS[setup].room;
      room.value.set(top, middle, bottom);
      LAMPS.forEach(({ name, lamp }, i) => {
        const { r, g, b } = new Color(lamp.colour);
        colour.value[i]!.set(r, g, b).multiplyScalar(name === setup ? lamp.power : 0);
      });
    },
  };
}
