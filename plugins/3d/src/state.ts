/**
 * What an Assembly looks like at one moment, as plain data. Everything that Cues change is
 * worked out here and in the files it calls, without three.js, so it is tested without a browser;
 * src/draw only carries it out.
 */
import type { DrawContext } from 'etoki';
import type { Camera } from './camera.ts';
import { mixNumbers } from './change.ts';
import { positionOf } from './explode.ts';
import { lightOf, type Light } from './light.ts';
import { lookOf, type Look } from './look.ts';
import { stylingOf, type Styling } from './drawing.ts';
import type { Face, PreparedAssembly, Vec3 } from './model.ts';
import { viewAt } from './views.ts';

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
  /** The faces that pictures are drawn on, by Part id; absent when there are none. */
  screens?: Record<string, Face>;
  /** How it is drawn in the project's Style; absent when it keeps its original look. */
  styling?: Styling;
  /** It keeps its original look in a project with a Style, so what is behind it shows. */
  bare?: true;
}

/** One Part. What each of these is worked out from has its own file. */
export interface PartState {
  look: Look;
  /** How far it is from its place in the closed Assembly. */
  position: Vec3;
  /** 0..1, how much of it is left to be seen: less while it stands in front of the Part in view. */
  clear: number;
}

/** How far each Part is from its place at the context's time, in the Model's order. The context may be of an earlier time than the one drawn, or of Infinity, when all has come to rest. */
const positionsAt = (context: DrawContext<unknown>): Vec3[] => (context.model as PreparedAssembly).parts.map((part) => positionOf(context, part));

export function assemblyAt(context: DrawContext<unknown>): AssemblyState {
  const { theme } = context;
  const { file, parts } = context.model as PreparedAssembly;
  const { camera, clear } = viewAt(context, positionsAt);
  const positions = positionsAt(context);
  const styling = stylingOf(context);
  return {
    file,
    background: theme.background,
    accent: theme.accent,
    camera,
    light: lightOf(context),
    parts: Object.fromEntries(
      parts.map(({ name }, i) => {
        const look = lookOf(context, name);
        // What xray lets one see through is not in the way.
        return [name, { look, position: positions[i]!, clear: mixNumbers(clear[name]!, 1, look.xray) }];
      }),
    ),
    ...(context.surfaces.length > 0 ? { screens: Object.fromEntries(context.surfaces.map((name) => [name, parts.find((part) => part.name === name)!.face!])) } : {}),
    ...(styling !== undefined ? { styling } : context.style !== undefined ? { bare: true as const } : {}),
  };
}
