/**
 * Carries out a Part's Look on whatever materials its pieces have. Colours are changed in the
 * shaders, after textures and vertex colours, so the materials keep their own.
 *
 * Each piece is drawn by up to three meshes of the same shape:
 *   solid   as it is; faded, only its outermost surface, so a fading Part does not show its insides
 *   cover   the depth of that surface alone, drawn first, which hides everything under it
 *   ghost   xray: every surface, thin where it faces the viewer and denser at its edges
 * On the way to xray the solid fades out over the ghost.
 */
import { Color, DoubleSide, Mesh, SRGBColorSpace, Vector4, type Group, type Material, type MeshPhysicalMaterial } from 'three';
import type { Look } from '../look.ts';
import { surfaceOf, type Surface } from './surfaces.ts';

export interface Dressed {
  /** Make the Part look like this. `order` is its turn among the see-through Parts, the furthest first. */
  show(look: Look, accent: string, order: number): void;
}

/** How far a highlighted Part takes on the accent colour, and how brightly it shines in it. */
const HIGHLIGHT = { cover: 0.45, glow: 0.35 };

interface Uniforms {
  /** Red, green, blue (linear) and how far they cover the piece's own colour. */
  partTint: { value: Vector4 };
  partHighlight: { value: Vector4 };
}

/** `part` gets the extra meshes; `pieces` are its own, each with a material that nothing else uses. */
export function dress(part: Group, pieces: readonly Mesh[]): Dressed {
  const uniforms: Uniforms = { partTint: { value: new Vector4() }, partHighlight: { value: new Vector4() } };
  const dressed = pieces.map((solid) => {
    const own = solid.material as Material;
    const { opacity, transparent, depthWrite } = own;
    // Glass and the like: what is behind them shows, so they need no cover.
    const surface = surfaceOf(solid);
    const clear = transparent || ((own as Partial<MeshPhysicalMaterial>).transmission ?? 0) > 0;
    paintable(own, uniforms, false, surface);

    const coat = own.clone();
    // Drawn among the see-through ones, in its turn: earlier it would hide those behind it.
    Object.assign(coat, { colorWrite: false, transparent: true, depthWrite: true });
    const cover = extra(solid, paintable(coat, uniforms, false, surface));

    const film = own.clone();
    Object.assign(film, { transparent: true, depthWrite: false, side: DoubleSide, ...('transmission' in film ? { transmission: 0 } : {}) });
    const ghost = extra(solid, paintable(film, uniforms, true, surface));

    return (share: number, xray: number, order: number) => {
      const faded = share * (1 - xray);
      // Hiding the mesh itself would hide the ghost on it.
      own.visible = faded > 0;
      own.opacity = opacity * faded;
      const see = transparent || faded < 1;
      // Whether a material is see-through is compiled into its shader.
      if (own.transparent !== see) own.needsUpdate = true;
      own.transparent = see;
      own.depthWrite = faded === 1 && depthWrite;
      cover.visible = !clear && faded > 0 && faded < 1;
      ghost.visible = share * xray > 0;
      film.opacity = opacity * share * xray;
      ghost.renderOrder = 3 * order + 1;
      cover.renderOrder = 3 * order + 2;
      // What is not see-through needs no order, and is drawn quickest nearest first.
      solid.renderOrder = see ? 3 * order + 3 : 0;
    };
  });

  const colour = new Color();
  return {
    show({ opacity, highlight, xray, tint: [r, g, b, amount] }, accent, order) {
      part.visible = opacity > 0;
      if (amount > 0) colour.setRGB(r / amount, g / amount, b / amount, SRGBColorSpace);
      uniforms.partTint.value.set(colour.r, colour.g, colour.b, amount);
      colour.set(accent);
      uniforms.partHighlight.value.set(colour.r, colour.g, colour.b, highlight);
      for (const show of dressed) show(opacity, xray, order);
    },
  };
}

/** Another mesh of the same shape in the same place. */
function extra(solid: Mesh, material: Material): Mesh {
  const mesh = new Mesh(solid.geometry, material);
  solid.add(mesh);
  return mesh;
}

/** Make a material show the Part's tint and highlight; as a ghost, also be denser where the surface turns away. */
function paintable<M extends Material>(material: M, uniforms: Uniforms, ghost: boolean, surface: Surface | undefined): M {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const after = (chunk: string, code: string) => {
      shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    shader.fragmentShader = `uniform vec4 partTint;\nuniform vec4 partHighlight;\n${shader.fragmentShader}`;
    after(
      'color_fragment',
      `diffuseColor.rgb = mix(diffuseColor.rgb, partTint.rgb, partTint.a);
      diffuseColor.rgb = mix(diffuseColor.rgb, partHighlight.rgb, ${HIGHLIGHT.cover} * partHighlight.a);`,
    );
    // Materials that light does not change have no glow and no normals.
    after('emissivemap_fragment', `totalEmissiveRadiance += ${HIGHLIGHT.glow} * partHighlight.a * partHighlight.rgb;${ghost ? '\ndiffuseColor.a *= 0.15 + 0.5 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);' : ''}`);
    // Last, so that its code comes first: a tint and a highlight cover what the surface shows.
    surface?.paint(shader);
  };
  // Materials whose shaders are changed in the same way share them.
  material.customProgramCacheKey = () => `etoki-part ${ghost} ${surface?.name ?? ''}`;
  return material;
}
