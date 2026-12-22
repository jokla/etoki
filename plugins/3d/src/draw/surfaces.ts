/**
 * Surfaces with more to them than one colour and roughness, worked out in the shader from where a
 * point is on its Part. CAD files have no texture coordinates, and none are needed for this.
 */
import { Vector3, type Matrix4, type Mesh, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { boardTexture, streakTexture } from './textures.ts';

export interface Surface {
  name: string;
  /** Add its code to a material's shader, right after the steps that would read its textures. */
  paint(shader: WebGLProgramParametersWithUniforms): void;
}

/** Where a piece is in its Part. */
export interface Place {
  /** From the piece's own coordinates to the Part's. */
  matrix: Matrix4;
  /** The middle of the Part and half its size along each axis. */
  middle: Vector3;
  half: Vector3;
}

export type SurfaceName = keyof typeof SURFACES;

const SURFACES = {
  /** Fine lines along the Part's longest side, or around a round Part as if turned on a lathe. Highlights stretch across them. */
  brushed: {
    texture: streakTexture,
    after: {
      normal_fragment_begin: `
        vec3 facing = abs(normalize(partNormal));
        vec3 grain = partHalf.x >= max(partHalf.y, partHalf.z) ? vec3(1.0, 0.0, 0.0) : partHalf.y >= partHalf.z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
        if (dot(facing, grain) > 0.97) grain = grain.yzx;
        // The lines lie on whichever side the surface faces, one fading into the other round a curve.
        vec2 side = vec2(dot(facing, grain.zxy), dot(facing, grain.yzx));
        side = side * side * side / dot(side, side * side);
        float along = dot(partPlace, grain) * 0.9;
        float line;
        if (partAxis != vec3(0.0)) {
          vec3 out_ = partPlace - partAxis * dot(partPlace, partAxis);
          grain = normalize(cross(partAxis, out_) + 1e-6);
          // Mirrored half way round, so that it meets itself.
          along = acos(clamp(dot(normalize(out_ + 1e-6), partAxis.yzx), -1.0, 1.0)) * 0.3;
          line = mix(texture2D(partTexture, vec2(along, dot(partPlace, partAxis) * 3.0)).r, texture2D(partTexture, vec2(along, length(out_) * 3.0)).r, smoothstep(0.6, 0.8, dot(facing, partAxis))) - 0.5;
        } else line = side.x * texture2D(partTexture, vec2(along, dot(partPlace, grain.yzx) * 3.0)).r + side.y * texture2D(partTexture, vec2(along, dot(partPlace, grain.zxy) * 3.0)).r - 0.5;
        tbn[0] = normalize((viewMatrix * vec4(grain, 0.0)).xyz);
        tbn[0] = normalize(tbn[0] - normal * dot(normal, tbn[0]));
        tbn[1] = cross(normal, tbn[0]);
        normal = normalize(normal + tbn[1] * line * 0.3);
        roughnessFactor = clamp(roughnessFactor + line * 0.3, 0.05, 1.0);
        diffuseColor.rgb *= 1.0 + 0.55 * line;`,
    },
  },
  /** Tracks, pads and print on the two large faces, and the bare board along its edges. */
  board: {
    texture: boardTexture,
    after: {
      color_fragment: `
        vec3 facing = abs(normalize(partNormal));
        vec3 thin = vec3(lessThanEqual(partHalf, min(partHalf.yzx, partHalf.zxy)));
        vec3 rest = partPlace / max(partHalf.x, max(partHalf.y, partHalf.z));
        vec2 onBoard = thin.y > 0.5 ? rest.xz : thin.x > 0.5 ? rest.yz : rest.xy;
        vec4 print = texture2D(partTexture, onBoard * 0.5 + 0.5);
        float flat_ = smoothstep(0.7, 0.8, dot(facing, thin));
        vec3 mask = mix(vec3(0.004, 0.075, 0.03), vec3(0.012, 0.17, 0.065), print.r);
        mask = mix(mask, vec3(0.93, 0.68, 0.28), print.g);
        mask = mix(mask, vec3(0.8), print.b);
        diffuseColor.rgb = mix(vec3(0.42, 0.36, 0.16), mask, flat_);`,
      roughnessmap_fragment: 'roughnessFactor = mix(0.8, mix(0.32, 0.28, print.g) + 0.3 * print.b, flat_);',
      metalnessmap_fragment: 'metalnessFactor = print.g * flat_;',
    },
  },
  /** Clear, but for what it mirrors: the more a point mirrors, the less shows through it. */
  glass: {
    texture: undefined,
    after: {
    },
    before: {
      opaque_fragment: `
        float share = diffuseColor.a;
        float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
        float body = mix(0.05, 0.55, rim);
        totalDiffuse *= mix(1.0, 0.45, rim);
        body = mix(body, 0.5 + 0.3 * rim, partTint.a);
        vec3 mirrored = totalSpecular;
        float cover = clamp(body + max(mirrored.r, max(mirrored.g, mirrored.b)), 0.0, 1.0);
        outgoingLight = (totalDiffuse * body + mirrored + totalEmissiveRadiance) / cover;
        diffuseColor.a = share * cover;`,
    },
  },
  /** A lens bends what is behind it (its material does that); here its rim is darker, as light there goes a long way through it. */
  lens: {
    texture: undefined,
    after: {},
    before: { opaque_fragment: 'outgoingLight *= 1.0 - 0.55 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5);' },
  },
  /** A display that is on but shows nothing yet: a faint glow under dark glass, on the Part's large faces. */
  screen: {
    texture: undefined,
    after: {
      emissivemap_fragment: `
        vec3 thin = vec3(lessThanEqual(partHalf, min(partHalf.yzx, partHalf.zxy)));
        vec3 rest = partPlace / partHalf;
        vec2 on = thin.y > 0.5 ? vec2(rest.x, -rest.z) : thin.x > 0.5 ? vec2(rest.z, rest.y) : rest.xy;
        float frame = (1.0 - smoothstep(0.93, 0.945, abs(on.x))) * (1.0 - smoothstep(0.9, 0.92, abs(on.y))) * step(0.7, dot(abs(normalize(partNormal)), thin));
        vec3 shine = mix(vec3(0.012, 0.05, 0.2), vec3(0.05, 0.32, 0.75), smoothstep(-1.4, 1.5, on.y + 0.6 * on.x));
        shine += vec3(0.1, 0.28, 0.42) * exp(-1.6 * dot(on - vec2(0.7, 0.9), on - vec2(0.7, 0.9)));
        totalEmissiveRadiance += frame * mix(shine, partTint.rgb, partTint.a);`,
    },
  },
  /**
   * The chip of a camera. Its rows of pixels split light into colours as a CD does: which one a point sends
   * to the viewer depends on where it is and where it is seen from. Around the pixels runs a plain, light edge.
   */
  sensor: {
    texture: undefined,
    after: {
      color_fragment: `
        vec3 thin = vec3(lessThanEqual(partHalf, min(partHalf.yzx, partHalf.zxy)));
        vec3 rest = partPlace / partHalf;
        vec2 on = thin.y > 0.5 ? rest.xz : thin.x > 0.5 ? rest.zy : rest.xy;
        vec2 size = thin.y > 0.5 ? partHalf.xz : thin.x > 0.5 ? partHalf.zy : partHalf.xy;
        vec3 right = thin.x > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
        vec3 up = thin.y > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
        vec3 seenFrom = normalize(vViewPosition);
        vec2 slant = vec2(dot(seenFrom, (viewMatrix * vec4(right, 0.0)).xyz), dot(seenFrom, (viewMatrix * vec4(up, 0.0)).xyz));
        float order = 0.5 + 0.36 * on.x + 0.13 * on.y + 0.9 * slant.x + 0.5 * slant.y;
        vec3 split = 0.5 + 0.5 * cos(6.2832 * (order - vec3(0.08, 0.45, 0.8)));
        split = mix(vec3(0.05, 0.055, 0.07), vec3(0.95, 0.9, 1.0), split * split);
        // Silver silicon shows through the colours.
        split = mix(split, vec3(0.36, 0.36, 0.4), 0.3);
        // How far in from the edge, in shares of the shorter side.
        vec2 fromEdge = (1.0 - abs(on)) * size / min(size.x, size.y);
        float in_ = min(fromEdge.x, fromEdge.y);
        split *= mix(0.72, 1.0, smoothstep(0.1, 0.11, in_));
        split = mix(vec3(0.75, 0.74, 0.76), split, smoothstep(0.018, 0.028, in_));
        float face_ = step(0.7, dot(abs(normalize(partNormal)), thin));
        diffuseColor.rgb = mix(vec3(0.2, 0.21, 0.24), split, face_);`,
    },
  },
  /** Gives off its own light, whitest where it faces the viewer. */
  glow: {
    texture: undefined,
    after: {
      emissivemap_fragment: `
        float core = pow(abs(dot(normal, normalize(vViewPosition))), 2.0);
        totalEmissiveRadiance += mix(diffuseColor.rgb * 0.85, 1.15 * pow(diffuseColor.rgb, vec3(0.4)), core);
        diffuseColor.rgb = vec3(0.0);`,
    },
  },
} satisfies Record<string, { texture: (() => Texture) | undefined; after: Record<string, string>; before?: Record<string, string> }>;

/** The axis a Part of this size is probably round about, since it is as wide as it is deep around it; none (0, 0, 0) if there is none. */
function turnedAround({ x, y, z }: Vector3): Vector3 {
  const same = (a: number, b: number) => Math.abs(a - b) < 0.02 * Math.max(a, b);
  return same(x, z) ? new Vector3(0, 1, 0) : same(x, y) ? new Vector3(0, 0, 1) : same(y, z) ? new Vector3(1, 0, 0) : new Vector3();
}

/** Give a piece a surface, which its material shows once `look.ts` has dressed it. */
export function setSurface(piece: Mesh, name: SurfaceName, { matrix, middle, half }: Place): void {
  const { texture, after, before = {} }: { texture: (() => Texture) | undefined; after: Record<string, string>; before?: Record<string, string> } = SURFACES[name];
  const uniforms = { partMatrix: { value: matrix.clone() }, partMiddle: { value: middle.clone() }, partHalf: { value: half.clone() }, partAxis: { value: turnedAround(half) }, partTexture: { value: texture?.() ?? null } };
  const varyings = 'varying vec3 partPlace;\nvarying vec3 partNormal;\n';
  const surface: Surface = {
    name,
    paint(shader) {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `uniform mat4 partMatrix;\nuniform vec3 partMiddle;\n${varyings}${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npartPlace = (partMatrix * vec4(position, 1.0)).xyz - partMiddle;\npartNormal = mat3(partMatrix) * normal;')}`;
      let code = shader.fragmentShader;
      for (const [chunk, added] of Object.entries(after)) code = code.replace(`#include <${chunk}>`, `#include <${chunk}>\n${added}`);
      for (const [chunk, added] of Object.entries(before)) code = code.replace(`#include <${chunk}>`, `${added}\n#include <${chunk}>`);
      shader.fragmentShader = `uniform vec3 partHalf, partAxis;\nuniform sampler2D partTexture;\n${varyings}${code}`;
    },
  };
  piece.userData['surface'] = surface;
}

export const surfaceOf = (piece: Mesh): Surface | undefined => piece.userData['surface'] as Surface | undefined;
