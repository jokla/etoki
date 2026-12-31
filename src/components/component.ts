import type { z } from 'zod';
import type { Box, DisplayNode } from '../display/list.ts';
import type { MediaInfo } from '../frame/scene.ts';
import type { SoundRun } from '../frame/sound.ts';
import type { SoundEffectName } from '../sound/names.ts';
import type { Theme } from '../project/settings.ts';
import type { Style } from '../styles/style.ts';
import type { ElementState, ResolvedCue } from '../stage/state.ts';

/** An element inside a Component instance that Cues can address, and the actions it supports. */
export interface ElementDecl {
  /** Bare id, unique within the instance (e.g. a Model's stage id). */
  id: string;
  /** Core actions (`CoreAction`, often an `ACTION_PRESETS` set) and any the Component's Plugin declares. */
  actions: readonly string[];
}

/** What a Component is given to draw one frame. */
export interface DrawContext<P, D = unknown> {
  /** The stage instance id. */
  id: string;
  params: P;
  /** The Model the instance draws, as loaded (undefined if it draws none). */
  model: unknown;
  /** The area the Component lays out in, in frame pixels: the instance's `area` of the stage (the whole stage by default), always above the caption band. */
  area: Box;
  /** State of the whole instance (`state()`) or of one of its elements (`state("detector")`), at `time` or as it was `at` another. */
  state(elementId?: string, at?: number): ElementState;
  /**
   * The Cues aimed at the instance (`cues()`) or one of its elements (`cues("level")`)
   * that have fired by `time`, in order. How a Component carries out its own actions,
   * such as a Plugin's.
   */
  cues(elementId?: string): readonly ResolvedCue[];
  /** Seconds from the start of the video. */
  time: number;
  theme: Theme;
  /** The project's Style; undefined when it has none. `kitOf(context)` gives what to lay out with either way. */
  style?: Style;
  /**
   * Seconds since the instance or one of its elements last appeared; Infinity if it was always
   * there. It runs faster where a Beat ends soon, so that what arrives in a Style is there by the
   * settled frame. Read it with `sinceAppeared(context)`.
   */
  since?(elementId?: string): number;
  /** The files the stage shows, by name as the Script writes them. */
  media: Media;
  /** Loaded UTF-8 text of source files declared by `Component.textFiles`, keyed by path as written in the Script. */
  sources?: Sources;
  /** The instance's elements that another instance's picture is drawn on (`on`), in stage order. */
  surfaces: readonly string[];
  /**
   * Given only to `draw`, by the Presentation, while the instance's picture shows something other
   * than its data, as when turned by hand: what it does show, as `ByHand.shown` gave it. A group
   * with the role `over-picture` is then drawn to fit this. It is shown as drawn, without the
   * states (hidden, dimmed) that Cues gave to elements inside it.
   */
  shown?: D;
}

/** Seconds since the instance or one of its elements last appeared (`DrawContext.since`); Infinity where nobody says. */
export const sinceAppeared = (context: Pick<DrawContext<any>, 'since'>, elementId?: string): number => context.since?.(elementId) ?? Infinity;

export type Media = Readonly<Record<string, MediaInfo>>;

/** Loaded UTF-8 text of source files declared by `Component.textFiles`, keyed by path as written in the Script. */
export type Sources = Readonly<Record<string, string>>;

/** What `Component.check` found: a problem, or a suggestion. */
export type CheckFinding = { beat?: string; problem: string } | { beat?: string; advice: string };

/** Readability checks a Component may opt out of when its drawing breaks them on purpose. Duplicate Element ids cannot be opted out. */
export type ReadabilityCheck = 'smallText' | 'contrast' | 'overlap' | 'outOfFrame';

/** One Beat as a Component checks it: the Cues aimed at the instance itself, and when the Beat must have settled. */
export interface CheckedBeat {
  id: string;
  /** The time of the Beat's settled frame, by which its animations should be over. */
  settled: number;
  cues: readonly ResolvedCue[];
  /** All Cues in this Beat targeting the instance or any of its Elements (including `focus`), in script order. */
  targeted?: readonly ResolvedCue[];
}

/**
 * Which 0-based lines of a source file an instance needs kept in `Scene.sources`. `bridges` is given
 * every line kept for any instance, and returns text to write in place of removed lines, for a
 * comment or string that opens or closes on one of them.
 */
export type NeededSourceLines = 'all' | { keep: ReadonlySet<number>; bridges?(keep: ReadonlySet<number>): ReadonlyMap<number, string> };

/**
 * The picture an instance shows at one moment: where its pixels go and what they show, as
 * plain data. The painter of the Component's type (src/picture) turns it into pixels in the
 * browser, so the state of a picture can be computed and tested without drawing it.
 */
export interface Picture<D = unknown> {
  /** Where the picture goes, in stage coordinates. */
  box: Box;
  /** What to show, as plain JSON the Component's painter understands. */
  data: D;
  /** Drawn in the project's Style, so what the Style lays over the whole frame, such as the tooth of paper, goes over it too. */
  styled?: boolean;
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
export interface Component<P = unknown, D = unknown> {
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
   * elements, once its action is known to be supported. `model` is the Model the instance draws,
   * for arguments that name something in it, such as a view. Returns what is wrong, written for
   * the author, or undefined if the Cue is fine.
   */
  checkCue?(cue: { element: string | undefined; action: string; args: readonly string[]; params: P; model: unknown }): string | undefined;
  /**
   * Seconds of animation a Cue aimed at the instance (`element` undefined) or one of its elements
   * starts, for an action whose length is not a plain transition (e.g. a timeline's `play`).
   * Undefined uses the transition length (`transitionLength`). The Presentation settles a Beat
   * once its last animation has ended. `earlier` holds the Cues with the same target that
   * fired before this one, for a length that depends on where they left off.
   */
  cueLength?(cue: { element: string | undefined; action: string; args: readonly string[]; params: P; model: unknown; media: Media; time: number; earlier: readonly ResolvedCue[] }): number | undefined;
  /**
   * The elements (bare ids) that a Cue aimed at the whole instance makes appear, such as what is new in the
   * Version a `show` goes to. They are there from that moment, except one that a Cue of its own hid, and `draw`
   * decides how they come. `earlier` holds the Cues at the instance that fired before this one. Asked only once
   * the instance has been on screen: one that never was is still built up from the start.
   */
  brings?(cue: { action: string; args: readonly string[]; params: P; model: unknown; earlier: readonly ResolvedCue[] }): string[];
  /**
   * Checks what needs the whole Script: params against the files, or Cues against the Cues
   * before them and the time their Beat has. Beats come in order; `at` gives what the instance
   * is drawn from at a time (its elements' Cues included), for checks of its state. Returns what
   * is wrong, written for the author, with the Beat it is in, if any; an `advice` instead of a
   * `problem` is a suggestion, which `etoki check` prints and nothing stops at.
   */
  check?(input: { params: P; model: unknown; media: Media; sources?: Sources; output: { width: number; height: number }; beats: readonly CheckedBeat[]; at(time: number): DrawContext<P> }): CheckFinding[];
  /** The icons that `draw` names, so that loading finds them and says which do not exist. */
  icons?(input: { params: P; model: unknown }): string[];
  /** Names of the params that hold a video file's path, relative to the Script. `loadProject` checks the files and serves them to the render page. */
  files?: readonly (keyof P & string)[];
  /** Text source files (relative to the Script) to load into `Scene.sources` at project-load time. */
  textFiles?(params: P): readonly { path: string; param: string }[];
  /**
   * Optional hook returning which 0-based lines each referenced source file needs in `Scene.sources`
   * after validation passes, so private lines outside an excerpt `range` are never embedded in
   * exported Presentations. Without it, every file from `textFiles` is kept whole.
   */
  neededLines?(input: { params: P; sources: Sources }): Readonly<Record<string, NeededSourceLines>>;
  /**
   * The pixels the instance shows at a time, for a Component that draws more than shapes. The
   * engine places it in stage order under what `draw` returns, and applies appear, hide and the
   * camera. An instance with a picture and no elements also fades itself on `dim`; `appear`
   * brings it back. What `draw` returns lies over the picture; a group with the role
   * `over-picture` is drawn to fit the picture exactly (labels on it), so the Presentation hides
   * it while it shows another picture, one turned by hand or a still. Where the painter says what
   * a turned picture shows (`ByHand.shown`), it is drawn again for that once the picture rests.
   */
  picture?(context: DrawContext<P>): Picture<D>;
  /**
   * Whether an element offers a surface that another instance's picture can be drawn on, written
   * `on: <instance>.<element>` in the stage: undefined if it does, else why not, for the author.
   * Without it, no element does. The Component's painter gets the pictures to draw (`Painter.ready`).
   */
  surface?(input: { element: string; params: P; model: unknown }): string | undefined;
  /**
   * Whether some devices cannot draw the picture, as when it needs WebGL. A Presentation then
   * carries a still of it for each Beat, taken from the settled frame, and shows that instead.
   */
  still?: boolean;
  /**
   * What the instance's files sound like: which stretch of which file is heard when, from all
   * the Cues aimed at the instance itself. The engine silences it while the instance is hidden.
   */
  sound?(input: { params: P; media: Media; cues: readonly ResolvedCue[] }): SoundRun[];
  /**
   * The Sound effect of a Cue aimed at the instance (`element` undefined) or one of its elements, in a project that
   * places them by itself: one now or some seconds `after` the Cue, `none`, or undefined for what the action has anyway.
   */
  effect?(cue: { element: string | undefined; action: string; args: readonly string[]; params: P; model: unknown }): SoundEffectName | 'none' | { name: SoundEffectName; after: number } | undefined;
  /**
   * What makes the instance slow to draw in software, if anything does, to follow "because": `"device" has
   * refracting lenses`, and what to do about it. `etoki render` says so when it took longer than the video lasts.
   */
  slow?(input: { id: string; params: P; model: unknown }): string | undefined;
  /**
   * Readability checks this Component opts out of on settled frames (`smallText`, `contrast`,
   * `overlap`, `outOfFrame`). Duplicate Element ids cannot be opted out.
   */
  unchecked?: readonly ReadabilityCheck[];
  draw(context: DrawContext<P, D>): DisplayNode;
}

/** Components by type. */
export type ComponentRegistry = ReadonlyMap<string, Component<any, any>>;

/** Identity helper that keeps a Component's params and picture data (`D`) types checked. */
export function defineComponent<P, D = unknown>(component: Component<P, D>): Component<P, D> {
  return component;
}
