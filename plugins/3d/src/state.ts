/**
 * What an Assembly looks like at one moment, as plain data. Everything that Cues change is
 * worked out here and in the files it calls, without three.js, so it is tested without a browser;
 * src/draw only carries it out.
 */
import type { DrawContext } from 'etoki';
import { union } from './box.ts';
import { DEFAULT_VIEW, frame, type Camera } from './camera.ts';
import { positionOf } from './explode.ts';
import { lookOf, type Look } from './look.ts';
import type { PreparedAssembly, Vec3 } from './model.ts';

export interface AssemblyState {
  /** The prepared GLB to draw. */
  file: string;
  /** The colour behind the Assembly: the theme's background. */
  background: string;
  /** The colour highlighted Parts shine in: the theme's accent. */
  accent: string;
  camera: Camera;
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
    parts: Object.fromEntries(
      parts.map((part) => [
        part.name,
        {
          look: lookOf(context, part.name),
          position: positionOf(context, part),
        },
      ]),
    ),
  };
}
