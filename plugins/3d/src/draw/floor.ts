/**
 * The invisible floor under an Assembly: it is exactly the colour of the background, but for the
 * shadow that falls on it. The shadow is drawn seen from above, each Part as dark as it is there
 * (a fading Part's fades with it), then blurred twice: a little for where things touch the floor,
 * and widely for the shade around them.
 */
import { type Box3, BackSide, Color, CustomBlending, DoubleSide, HalfFloatType, MaxEquation, Mesh, OneFactor, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from 'three';
import type { Lit } from './lighting.ts';

/** What throws a shadow: a piece where it is now, and how much of its light it takes, 0..1. */
export interface Caster {
  mesh: Mesh;
  shade: number;
}

export interface Floor {
  /** `around` is the box around all Parts where they are; the floor lies under it. */
  show(around: Box3, light: Lit, background: Color): void;
  dispose(): void;
}

/** Pixels along a side of the shadow. */
const SIZE = 512;
/** How far each shadow is blurred (the deviation of a Gaussian), and how high above the floor a surface may be to throw much of it. In Assembly units. */
const NEAR = { blur: 0.007, height: 0.035 };
const WIDE = { blur: 0.045, height: 0.5 };

/** The floor in the colour of the background, darker in the shadow. */
const ON_COLOUR = `          gl_FragColor = vec4(colour * (1.0 - near * dark.r) * (1.0 - wide * dark.g), 1.0);
          #include <colorspace_fragment>`;
/** Only the shadow, as black that lets through what is under it: as much as the other would leave of a colour, once it is shown. */
const BARE = '          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - pow((1.0 - near * dark.r) * (1.0 - wide * dark.g), 1.0 / 2.2));';

const QUAD = 'varying vec2 place;\nvoid main() { place = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function floor(renderer: WebGLRenderer, scene: Scene, casters: readonly Caster[], bare = false): Floor {
  const targets = [0, 1].map(() => new WebGLRenderTarget(SIZE, SIZE, { type: HalfFloatType, depthBuffer: false })) as [WebGLRenderTarget, WebGLRenderTarget];
  const area = { value: new Vector3() };
  const level = { value: 0 };
  const from = { value: new Vector3() };

  // The same shapes in a scene of their own, laid flat on the floor along the light.
  const flat = new Scene();
  flat.matrixWorldAutoUpdate = false;
  const shades = casters.map((caster) => {
    const { mesh } = caster;
    const shade = { value: 0 };
    const shadow = new Mesh(
      mesh.geometry,
      new ShaderMaterial({
        uniforms: { area, level, from, shade },
        side: DoubleSide,
        depthTest: false,
        // Whatever lies above it, a point of the floor is only as dark as the darkest shadow on it.
        blending: CustomBlending,
        blendEquation: MaxEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        vertexShader: `
          uniform vec3 area, from;
          uniform float level;
          varying float height;
          void main() {
            vec4 at = modelMatrix * vec4(position, 1.0);
            height = at.y - level;
            gl_Position = vec4((at.xz - from.xz / from.y * height - area.xy) / area.z, 0.0, 1.0);
          }`,
        fragmentShader: `
          uniform float shade;
          varying float height;
          void main() { gl_FragColor = vec4(shade * exp(-height / ${NEAR.height}), shade * exp(-height / ${WIDE.height}), 0.0, 1.0); }`,
      }),
    );
    shadow.frustumCulled = false;
    flat.add(shadow);
    return { caster, shadow, shade };
  });

  const blur = new ShaderMaterial({
    uniforms: { shadow: { value: null }, step_: { value: new Vector2() }, spread: { value: new Vector2() } },
    depthTest: false,
    vertexShader: QUAD,
    fragmentShader: `
      uniform sampler2D shadow;
      uniform vec2 step_, spread;
      varying vec2 place;
      void main() {
        vec2 sum = vec2(0.0), weight = vec2(0.0);
        for (int i = -12; i <= 12; i++) {
          float away = float(i) / 5.0;
          float w = exp(-0.5 * away * away);
          sum += w * vec2(texture2D(shadow, place + step_ * spread.x * away).r, texture2D(shadow, place + step_ * spread.y * away).g);
          weight += w;
        }
        gl_FragColor = vec4(sum / weight, 0.0, 1.0);
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), blur);
  quad.frustumCulled = false;
  const canvas = new Scene();
  canvas.add(quad);
  const camera = new OrthographicCamera();

  const ground = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: { shadow: { value: targets[0].texture }, colour: { value: new Color() }, near: { value: 0 }, wide: { value: 0 }, frame: { value: new Vector4() } },
      vertexShader: 'varying vec2 place;\nvoid main() { place = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D shadow;
        uniform vec3 colour;
        uniform float near, wide;
        uniform vec4 frame;
        varying vec2 place;
        void main() {
          // It fades out towards the edges of the picture: cut off there, it would show where the picture ends.
          vec2 seen = (gl_FragCoord.xy * vec2(1.0, -1.0) + frame.xy) / frame.zw;
          vec2 inside = smoothstep(vec2(0.0), vec2(0.08), min(seen, 1.0 - seen));
          vec2 dark = texture2D(shadow, place).rg * inside.x * inside.y;
${bare ? BARE : ON_COLOUR}
        }`,
    }),
  );
  // The shadow's second axis is Z, so the plane is turned over. It is seen from above only: from below it would hide the Assembly.
  ground.rotation.x = Math.PI / 2;
  ground.material.side = BackSide;
  if (bare) {
    Object.assign(ground.material, { transparent: true, depthWrite: false });
    ground.renderOrder = -1;
  }
  ground.onBeforeRender = (_renderer, _scene, camera) => {
    const { offsetX, offsetY, height, fullWidth, fullHeight } = (camera as PerspectiveCamera).view!;
    ground.material.uniforms['frame']!.value.set(offsetX, offsetY + height, fullWidth, fullHeight);
    ground.material.uniformsNeedUpdate = true;
  };
  scene.add(ground);

  return {
    show({ min, max }, light, background) {
      level.value = min.y;
      from.value.copy(light.from);
      // Everything's shadow, and room for its blur, so that it ends before the floor does.
      const lean = [0, 2].map((i) => (-light.from.getComponent(i) / light.from.y) * (max.y - min.y)) as [number, number];
      const low = [min.x + Math.min(0, lean[0]), min.z + Math.min(0, lean[1])] as const;
      const high = [max.x + Math.max(0, lean[0]), max.z + Math.max(0, lean[1])] as const;
      const half = Math.max(high[0] - low[0], high[1] - low[1]) / 2 + 3 * WIDE.blur;
      area.value.set((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, half);
      ground.position.set(area.value.x, min.y - 0.0005, area.value.y);
      ground.scale.setScalar(half);

      let any = false;
      for (const { caster, shadow, shade } of shades) {
        shade.value = caster.shade;
        shadow.visible = caster.shade > 0;
        any ||= shadow.visible;
        caster.mesh.updateWorldMatrix(true, false);
        shadow.matrixWorld.copy(caster.mesh.matrixWorld);
      }
      ground.visible = any;
      if (!any) return;

      const before = renderer.getRenderTarget();
      const clear = renderer.getClearColor(new Color());
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      const pass = (from: Scene, to: WebGLRenderTarget) => {
        renderer.setRenderTarget(to);
        renderer.clear();
        renderer.render(from, camera);
      };
      pass(flat, targets[0]);
      blur.uniforms['spread']!.value.set(NEAR.blur, WIDE.blur).divideScalar(2 * half);
      for (const [step, source, to] of [[[1, 0], 0, 1], [[0, 1], 1, 0]] as const) {
        blur.uniforms['shadow']!.value = targets[source].texture;
        blur.uniforms['step_']!.value.set(...step);
        pass(canvas, targets[to]);
      }
      renderer.setRenderTarget(before);
      renderer.setClearColor(clear, alpha);

      const { uniforms } = ground.material;
      uniforms['colour']!.value.copy(background);
      uniforms['near']!.value = light.shadow.near;
      uniforms['wide']!.value = light.shadow.wide;
    },
    dispose() {
      for (const target of targets) target.dispose();
    },
  };
}
