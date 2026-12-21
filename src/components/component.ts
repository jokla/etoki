import type { z } from 'zod';
import type { Box, DisplayNode } from '../display/list.ts';
import type { Theme } from '../project/settings.ts';
import type { ElementState, ResolvedCue } from '../stage/state.ts';

/** An element inside a Component instance that Cues can address, and the actions it supports. */
export interface ElementDecl {
  /** Bare id, unique within the instance (e.g. a Model's stage id). */
  id: string;
  /** Core actions (`CoreAction`, often an `ACTION_PRESETS` set) and any the Component's Plugin declares. */
  actions: readonly string[];
}

/** What a Component is given to draw one frame. */
export interface DrawContext<P> {
  /** The stage instance id. */
  id: string;
  params: P;
  /** The Model the instance draws, as loaded (undefined if it draws none). */
  model: unknown;
  /** The area the Component lays out in, in frame pixels: the instance's `area` of the stage (the whole stage by default), always above the caption band. */
  area: Box;
  /** State of the whole instance (`state()`) or of one of its elements (`state("detector")`). */
  state(elementId?: string): ElementState;
  /**
   * The Cues aimed at the instance (`cues()`) or one of its elements (`cues("level")`)
   * that have fired by `time`, in order. How a Component carries out its own actions,
   * such as a Plugin's.
   */
  cues(elementId?: string): readonly ResolvedCue[];
  /** Seconds from the start of the video. */
  time: number;
  theme: Theme;
}

/**
 * The picture an instance shows at one moment: where its pixels go and what they show, as
 * plain data. The painter of the Component's type (src/picture) turns it into pixels in the
 * browser, so the state of a picture can be computed and tested without drawing it.
 */
export interface Picture {
  /** Where the picture goes, in stage coordinates. */
  box: Box;
  /** What to show, as plain JSON the Component's painter understands. */
  data: unknown;
}

/**
 * A Component: a pure function of parameters, Model, element states and time that
 * returns a display list. It never emits SVG itself.
 *
 * The engine wraps what `draw` returns in a group carrying the instance id and applies
 * visibility (appear/hide) to the instance and to every node whose `id` is a declared
 * element, and fades dimmed elements, so Components only draw; they read `state()` for
 * anything else (highlight, pulse, flow). The camera (`focus`) is the engine's too.
 */
export interface Component<P = unknown> {
  /** Core type ("callout") or Plugin type ("plugin-name/type"). */
  type: string;
  /** Validates and defaults the stage instance's `params`. */
  params: z.ZodType<P>;
  /** Cue actions the whole instance supports. */
  actions: readonly string[];
  /** Addressable elements inside an instance. */
  elements?(input: { params: P; model: unknown }): ElementDecl[];
  /**
   * Checks the arguments of a Cue aimed at the instance (`element` undefined) or one of its
   * elements, once its action is known to be supported. Returns what is wrong, written for
   * the author, or undefined if the Cue is fine.
   */
  checkCue?(cue: { element: string | undefined; action: string; args: readonly string[] }): string | undefined;
  /**
   * Seconds of animation a Cue aimed at the instance (`element` undefined) or one of its elements
   * starts, for an action whose length is not a plain transition (e.g. a timeline's `play`).
   * Undefined uses the transition length (`transitionLength`). The Presentation settles a Beat
   * once its last animation has ended.
   */
  cueLength?(cue: { element: string | undefined; action: string; args: readonly string[]; params: P; model: unknown }): number | undefined;
  /** Names of the params that hold a file's path, relative to the Script. `loadProject` checks the files exist and serves them to the render page. */
  files?: readonly (keyof P & string)[];
  /**
   * The pixels the instance shows at a time, for a Component that draws more than shapes. The
   * engine places it in stage order under what `draw` returns, and applies appear, hide and the
   * camera. An instance with a picture and no elements also fades itself on `dim`; `appear`
   * brings it back.
   */
  picture?(context: DrawContext<P>): Picture;
  draw(context: DrawContext<P>): DisplayNode;
}

/** Components by type. */
export type ComponentRegistry = ReadonlyMap<string, Component<any>>;

/** Identity helper that keeps a Component's params type checked. */
export function defineComponent<P>(component: Component<P>): Component<P> {
  return component;
}
