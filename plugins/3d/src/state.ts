/**
 * What an Assembly looks like at one moment, as plain data. Everything that Cues change is
 * worked out here and in the files it calls, without three.js, so it is tested without a browser;
 * src/draw only carries it out.
 */
import { DEFAULT_VIEW, frame, type Camera } from './camera.ts';
import type { Box3, PreparedAssembly } from './model.ts';

export interface AssemblyState {
  /** The prepared GLB to draw. */
  file: string;
  /** The colour behind the Assembly: the theme's background. */
  background: string;
  camera: Camera;
}

export interface Moment {
  assembly: PreparedAssembly;
  /** Width over height of the picture. */
  aspect: number;
  background: string;
}

export function assemblyAt({ assembly, aspect, background }: Moment): AssemblyState {
  return { file: assembly.file, background, camera: frame(union(assembly.parts.map((p) => p.box)), DEFAULT_VIEW, aspect) };
}

/** The box around several boxes. */
export function union(boxes: readonly Box3[]): Box3 {
  const side = (pick: 'min' | 'max', i: 0 | 1 | 2) => Math[pick](...boxes.map((b) => b[pick][i]));
  return { min: [side('min', 0), side('min', 1), side('min', 2)], max: [side('max', 0), side('max', 1), side('max', 2)] };
}
