/**
 * What an Assembly looks like at one moment, as plain data. Everything that Cues change is
 * worked out here and in the files it calls, without three.js, so it is tested without a browser;
 * src/draw only carries it out.
 */
import type { DrawContext } from 'etoki';
import type { Camera } from './camera.ts';
import { mixNumbers } from './change.ts';
import { lightOf, type Light } from './light.ts';
import { lookOf, type Look } from './look.ts';
import { posedBy } from './movement.ts';
import { union } from './box.ts';
import { stylingOf, type Styling } from './drawing.ts';
import type { Box3, Face, PreparedAssembly } from './model.ts';
import { onlySlid, type PartPose } from './pose.ts';
import { boxNow } from './space.ts';
import { aroundAt, sweepAt } from './sweep.ts';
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
  /** The space that the floor lies under and the light shines on, while a Movement plays; else it is the box around the Parts. */
  around?: Box3;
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
  /** Where it is, how it is turned and how large, against the closed Assembly. */
  pose: PartPose;
  /** The box around it where it is; absent when it only slid, for then it is its box in the closed Assembly, slid along. */
  box?: Box3;
  /** 0..1, how much of it is left to be seen: less while it stands in front of the Part in view. */
  clear: number;
}

/** The pose of each Part at the context's time, in the Model's order. The context may be of an earlier time than the one drawn, or of Infinity, when all has come to rest. */
const posesAt = (context: DrawContext<unknown>): PartPose[] => (context.model as PreparedAssembly).parts.map((part) => posedBy(context, part));

export function assemblyAt(context: DrawContext<unknown>): AssemblyState {
  const { theme } = context;
  const { file, parts } = context.model as PreparedAssembly;
  const { camera, clear } = viewAt(context, posesAt);
  const poses = posesAt(context);
  const styling = stylingOf(context);
  const looks = parts.map(({ name }) => lookOf(context, name));
  const sweep = sweepAt(context);
  // In a Style, what is hidden throws no shadow and needs no floor under it.
  const there = parts.flatMap((_, i) => (styling === undefined || looks[i]!.opacity > 0 ? [i] : []));
  const boxes = parts.map((part, i) => boxNow(part, poses[i]!));
  return {
    file,
    background: theme.background,
    accent: theme.accent,
    camera,
    light: lightOf(context),
    ...(sweep !== undefined && there.length > 0 ? { around: aroundAt(sweep, there, union(there.map((i) => boxes[i]!))) } : {}),
    parts: Object.fromEntries(
      parts.map(({ name }, i) => {
        const look = looks[i]!;
        // What xray lets one see through is not in the way.
        return [name, { look, pose: poses[i]!, ...(onlySlid(poses[i]!) ? {} : { box: boxes[i]! }), clear: mixNumbers(clear[name]!, 1, look.xray) }];
      }),
    ),
    ...(context.surfaces.length > 0 ? { screens: Object.fromEntries(context.surfaces.map((name) => [name, parts.find((part) => part.name === name)!.face!])) } : {}),
    ...(styling !== undefined ? { styling } : context.style !== undefined ? { bare: true as const } : {}),
  };
}
