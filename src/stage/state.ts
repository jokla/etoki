import type { Box } from '../display/list.ts';
import { parseDuration } from '../script/schema.ts';

/** Where an element is in its appear/hide life cycle at one moment. */
export type Visibility = 'hidden' | 'showing' | 'visible' | 'hiding';

/** Where an element's emphasis is heading: set when its Cue fires; `highlight`/`dim` give the progress. */
export type Emphasis = 'normal' | 'highlighted' | 'dimmed';

/** The state of one addressable element at one moment. */
export interface ElementState {
  /** 0..1, from appear/hide. */
  opacity: number;
  visibility: Visibility;
  emphasis: Emphasis;
  /** 0..1, how far the element is highlighted. */
  highlight: number;
  /** 0..1, how far the element is dimmed. */
  dim: number;
  /** 0..1..0 while a pulse is under way, else 0. */
  pulse: number;
  /** 0..1, eased position of the travelling token while a flow is under way, else undefined. */
  flow: number | undefined;
}

/**
 * A Cue already resolved to the canonical key of its target ("note" or "diagram.detector").
 * Besides the Cue actions, the stage folds two derived actions into an element's list:
 * `undim` (a `dim` on this element: it stays clear while its siblings dim) and `restore`
 * (a `dim` on its whole instance: every element goes back to normal).
 */
export interface ResolvedCue {
  key: string;
  action: string;
  args: string[];
  time: number;
  /** Its place in the Script, from 0: of two Cues at the same moment, the one written later has the last word. */
  order: number;
  /** What it brings in is there at once, not piece by piece as things arrive in a Style. */
  whole?: true;
}

/** How far a fully dimmed element fades back (its opacity drops by this share). */
export const DIMMED = 0.7;

/** The opacity an element is seen at: its visibility, faded by how far it is dimmed. */
export function seenOpacity(state: ElementState): number {
  return state.opacity * (1 - DIMMED * state.dim);
}

/** Default length of a Cue's transition, in seconds. */
export const DEFAULT_TRANSITION = 0.4;

/** Ease in and out (cubic). */
export function ease(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Whether a Cue argument says how long, such as `1s` or `200ms`. */
export const isDuration = (arg: string): boolean => /^\d+(\.\d+)?(ms|s)$/.test(arg);

/** A Cue's transition length: its first duration argument (e.g. `{note appear 1s}`) or the default. */
export function transitionLength(args: readonly string[]): number {
  const arg = args.find(isDuration);
  return arg !== undefined ? parseDuration(arg) : DEFAULT_TRANSITION;
}

/** How far (0..1) a transition starting at `start` has got by `time`. */
function progressOf(start: number, length: number, time: number): number {
  return length <= 0 ? 1 : Math.min(1, Math.max(0, (time - start) / length));
}

/** A change of one level (opacity, highlight, dim) towards `to`, starting at `time`. */
interface LevelChange {
  time: number;
  to: number;
  length: number;
}

/**
 * Fold eased changes (sorted by time) into a level at `time`. A transition interrupted
 * by a later change continues from wherever it had got to.
 */
function foldLevel(initial: number, changes: readonly LevelChange[], time: number): { value: number; settled: boolean } {
  let value = initial;
  let settled = true;
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i]!;
    if (change.time > time) break;
    const next = changes[i + 1];
    const until = next !== undefined && next.time <= time ? next.time : time;
    const progress = progressOf(change.time, change.length, until);
    value = value + (change.to - value) * ease(progress);
    // A change to the level it is already at (e.g. appear when visible) is settled at once.
    settled = progress >= 1 || Math.abs(change.to - value) < 1e-9;
  }
  return { value, settled };
}

/**
 * The core Cue action vocabulary. `foldState` carries out appear, hide, highlight, dim,
 * pulse and flow, the camera carries out focus, and the stage move; Components that use reveal and play
 * (the timeline's play) carry them out from `DrawContext.cues`. A Plugin adds its own actions, and its Components carry
 * them out by reading `DrawContext.cues`.
 */
export const CORE_ACTIONS = ['appear', 'hide', 'highlight', 'dim', 'pulse', 'flow', 'focus', 'move', 'reveal', 'play', 'show', 'grey'] as const;

/** A core Cue action. Plugin actions are plain strings. */
export type CoreAction = (typeof CORE_ACTIONS)[number];

/** Whether an action name is a core one. */
export const isCoreAction = (action: string): action is CoreAction => (CORE_ACTIONS as readonly string[]).includes(action);

/**
 * The sets of core actions Components give their instances and elements, so the same kind
 * of thing takes the same actions everywhere. Components add their own on top (a graph
 * connection takes `flow`, a timeline `play`, a latency bar `reveal`).
 */
export const ACTION_PRESETS = {
  /** Comes and goes, nothing else (a text card, a timeline's now line). */
  shown: ['appear', 'hide'],
  /** A whole instance: comes and goes, dims back to normal, takes the camera. */
  instance: ['appear', 'hide', 'dim', 'focus'],
  /** A part of a picture that can be pointed at (a node, a lane, a block). */
  part: ['appear', 'hide', 'highlight', 'dim', 'pulse', 'focus'],
} as const satisfies Record<string, readonly CoreAction[]>;

/** Actions the stage derives from `dim` (see ResolvedCue); no Cue or Plugin may use these names. */
export const DERIVED_ACTIONS = ['undim', 'restore'] as const;

/** Target highlight and dim levels of each emphasis action (undefined: unchanged). */
const EMPHASIS: Record<string, { highlight?: number; dim?: number }> = {
  highlight: { highlight: 1, dim: 0 },
  dim: { highlight: 0, dim: 1 },
  undim: { dim: 0 },
  restore: { highlight: 0, dim: 0 },
};

/**
 * Fold an element's Cues (sorted by time) into its state at `time`.
 * Deterministic: depends only on the Cues before `time`.
 */
export function foldState(initiallyVisible: boolean, cues: readonly ResolvedCue[], time: number): ElementState {
  const fired = cues.filter((c) => c.time <= time);
  const changes = (pick: (c: ResolvedCue) => number | undefined): LevelChange[] =>
    fired.flatMap((c) => {
      const to = pick(c);
      return to === undefined ? [] : [{ time: c.time, to, length: transitionLength(c.args) }];
    });

  const shown = changes((c) => (c.action === 'appear' ? 1 : c.action === 'hide' ? 0 : undefined));
  const opacity = foldLevel(initiallyVisible ? 1 : 0, shown, time);
  const target = shown.length > 0 ? shown[shown.length - 1]!.to : initiallyVisible ? 1 : 0;
  const visibility: Visibility = opacity.settled ? (target === 1 ? 'visible' : 'hidden') : target === 1 ? 'showing' : 'hiding';

  const highlights = changes((c) => EMPHASIS[c.action]?.highlight);
  const dims = changes((c) => EMPHASIS[c.action]?.dim);
  const highlightTarget = highlights.length > 0 ? highlights[highlights.length - 1]!.to : 0;
  const dimTarget = dims.length > 0 ? dims[dims.length - 1]!.to : 0;
  const emphasis: Emphasis = highlightTarget === 1 ? 'highlighted' : dimTarget === 1 ? 'dimmed' : 'normal';

  return {
    opacity: opacity.value,
    visibility,
    emphasis,
    highlight: foldLevel(0, highlights, time).value,
    dim: foldLevel(0, dims, time).value,
    pulse: momentary(fired, 'pulse', time, (p) => Math.sin(Math.PI * p)) ?? 0,
    flow: momentary(fired, 'flow', time, ease),
  };
}

/** What gives an element that went grey its colour back; `restore` is a `dim` on its whole instance. */
const COLOURS: readonly string[] = ['appear', 'highlight', 'show', 'restore'];

/** How far (0..1) an element has lost its colour, by the Cues aimed at it (sorted by time). */
export function greyness(cues: readonly ResolvedCue[], time: number): number {
  const changes = cues.flatMap(({ action, args, time }): LevelChange[] => (action === 'grey' || COLOURS.includes(action) ? [{ time, to: action === 'grey' ? 1 : 0, length: transitionLength(args) }] : []));
  return foldLevel(0, changes, time).value;
}

/** The shape of the latest `action` still under way at `time`, or undefined if none is. */
function momentary(fired: readonly ResolvedCue[], action: string, time: number, shape: (progress: number) => number): number | undefined {
  const cue = fired.filter((c) => c.action === action).at(-1);
  if (cue === undefined) return undefined;
  const length = transitionLength(cue.args);
  if (time >= cue.time + length) return undefined;
  return shape(progressOf(cue.time, length, time));
}

/** The largest box of `home`'s shape that fits into `place`, in its middle. */
export function fitInto(home: Box, place: Box): Box {
  const scale = Math.min(place.width / home.width, place.height / home.height);
  const [width, height] = [home.width * scale, home.height * scale];
  return { x: place.x + (place.width - width) / 2, y: place.y + (place.height - height) / 2, width, height };
}

/** Space left around a focused target, as a share of its size on each side. */
const FOCUS_MARGIN = 0.25;
/** The camera never zooms in further than this. */
const MAX_ZOOM = 3;

/** The view of `home`'s shape that frames `target` with a margin, centred on it. */
export function frameBox(target: Box, home: Box): Box {
  const aspect = home.width / home.height;
  let width = Math.max(target.width * (1 + 2 * FOCUS_MARGIN), home.width / MAX_ZOOM);
  let height = target.height * (1 + 2 * FOCUS_MARGIN);
  if (width / height < aspect) width = height * aspect;
  else height = width / aspect;
  return { x: target.x + target.width / 2 - width / 2, y: target.y + target.height / 2 - height / 2, width, height };
}

/**
 * Fold `focus` Cues (sorted by time) into the camera's view at `time`. The camera
 * starts at `home`; each focus eases from wherever the camera is to frame its target
 * (`home` itself for the whole stage). A target with no box (nothing drawn) is skipped.
 */
export function foldCamera(home: Box, cues: readonly ResolvedCue[], time: number, boxOf: (key: string) => Box | undefined): Box {
  return foldBox(home, cues, time, (cue) => {
    const target = boxOf(cue.key);
    return target === undefined || target === home ? target : frameBox(target, home);
  });
}

/** Ease a box from Cue to Cue (sorted by time), each from wherever it is then. A Cue that `goal` has no box for is skipped. */
export function foldBox(start: Box, cues: readonly ResolvedCue[], time: number, goal: (cue: ResolvedCue) => Box | undefined): Box {
  let box = start;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i]!;
    if (cue.time > time) break;
    const to = goal(cue);
    if (to === undefined) continue;
    const next = cues[i + 1];
    const until = next !== undefined && next.time <= time ? next.time : time;
    const p = ease(progressOf(cue.time, transitionLength(cue.args), until));
    const from = box;
    box = p >= 1 ? to : { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, width: from.width + (to.width - from.width) * p, height: from.height + (to.height - from.height) * p };
  }
  return box;
}
