/**
 * What an Assembly looks like at one moment, as plain data. Everything that Cues change is
 * worked out here and in the files it calls, without three.js, so it is tested without a browser;
 * src/draw only carries it out.
 */
import type { DrawContext } from 'etoki';
import { DEFAULT_VIEW, frame, type Camera } from './camera.ts';
import { lightOf, type Light } from './light.ts';
import { lookOf, type Look } from './look.ts';
import type { Box3, PreparedAssembly, Vec3 } from './model.ts';

export interface AssemblyState {
  /** The prepared GLB to draw. */
  file: string;
  /** The colour behind the Assembly: the theme's background. */
  background: string;
  /** The colour highlighted Parts shine in: the theme's accent. */
  accent: string;
  camera: Camera;
  light: Light;
  /** By the Parts' ids. */
  parts: Record<string, PartState>;
}

/** One Part. What each of these is worked out from has its own file. */
export interface PartState {
  look: Look;
  /** How far it is from its place in the closed Assembly. */
  position: Vec3;
}

export function assemblyAt(context: DrawContext<unknown>): AssemblyState {
  const { area, theme } = context;
  const { file, parts } = context.model as PreparedAssembly;
  return {
    file,
    background: theme.background,
    accent: theme.accent,
    camera: frame(union(parts.map((p) => p.box)), DEFAULT_VIEW, area.width / area.height),
    light: lightOf(context),
    parts: Object.fromEntries(
      parts.map(({ name }) => [
        name,
        {
          look: lookOf(context, name),
          position: [0, 0, 0],
        },
      ]),
    ),
  };
}

/** The box around several boxes. */
export function union(boxes: readonly Box3[]): Box3 {
  const side = (pick: 'min' | 'max', i: 0 | 1 | 2) => Math[pick](...boxes.map((b) => b[pick][i]));
  return { min: [side('min', 0), side('min', 1), side('min', 2)], max: [side('max', 0), side('max', 1), side('max', 2)] };
}
