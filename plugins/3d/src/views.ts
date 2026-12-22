/** What the `view` and `orbit` Cues do: where the camera is, and which Parts fade to let it see the one it looks at. */
import { closest, ease, transitionLength, type DrawContext, type ResolvedCue } from 'etoki';
import { moved, sub, union } from './box.ts';
import { cameraOf, DEFAULT_SIDE, FILL, frame, nearestTurn, plan, sideOf, type Camera, type Pose, type Side } from './camera.ts';
import { cuesOn, extraWord, isDuration, mixNumbers, valueAt, type Change } from './change.ts';
import { cueLengthOf, EXPLODE_ACTIONS } from './explode.ts';
import type { Box3, PreparedAssembly, Vec3 } from './model.ts';
import { inFront } from './sight.ts';

/** How far every Part is from its place at the context's time, in the order of the Model's Parts. */
export type PositionsAt = (context: DrawContext<unknown>) => readonly Vec3[];

/** The opacity left to a Part in front of the viewed one. */
const IN_FRONT = 0.12;

/** What the camera is told to show, from a side: one Part or several, or the whole Assembly when it names none. */
interface Aim extends Side {
  look: readonly string[];
}

/** A camera Cue, with what the camera shows once it is there. */
interface Move {
  time: number;
  length: number;
  /** The Cue that told it. */
  cue: ResolvedCue;
  aim: Aim;
}

export interface View {
  camera: Camera;
  /** How much each Part is left to be seen, 0..1: less than 1 in front of the viewed one. */
  clear: Record<string, number>;
}

/**
 * What a Cue leads to is the same in every frame after it, and slow to work out, so it is kept by
 * the Cue: a Script that is read again has other Cues. The way of the camera, and how clear the Parts are to be.
 */
const ways = new WeakMap<ResolvedCue, ReturnType<typeof plan>>();
const clears = new WeakMap<ResolvedCue, number[]>();

function once<T>(kept: WeakMap<ResolvedCue, T>, cue: ResolvedCue, make: () => T): T {
  if (!kept.has(cue)) kept.set(cue, make());
  return kept.get(cue)!;
}

export function viewAt(context: DrawContext<unknown>, positionsAt: PositionsAt): View {
  const { area, time } = context;
  const { parts } = context.model as PreparedAssembly;
  const aspect = area.width / area.height;
  const { first, moves } = movesOf(context);

  /** Where the Parts are at `time`, or where they come to rest (Infinity), if no Cue fires after `told`. */
  const boxesAt = (time: number, told: number): Box3[] => {
    const cues = (id?: string) => context.cues(id).filter((cue) => cue.time <= told);
    const positions = positionsAt({ ...context, time, cues });
    return parts.map(({ box }, i) => moved(box, positions[i]!));
  };
  const show = ({ look, yaw, pitch }: Aim, boxes: readonly Box3[]): Pose => {
    const viewed = boxes.filter((_, i) => look.includes(parts[i]!.name));
    return frame(union(viewed.length === 0 ? boxes : viewed), { yaw, pitch }, aspect, viewed.length === 1 ? FILL.part : FILL.whole);
  };

  /** The camera after the first `count` moves, at a time when no other has begun. */
  const poseAt = (count: number, time: number): Pose => {
    const move = moves[count - 1];
    if (move === undefined) return show(first, boxesAt(time, time));
    const to = show(move.aim, boxesAt(time, time));
    if (time >= move.time + move.length) return to;
    // Planned once for the whole move, around where the Parts are and where they are going, so that it does not change on the way.
    const way = once(ways, move.cue, () => {
      const [now, then] = [boxesAt(move.time, move.time), boxesAt(Infinity, move.time)];
      return plan(poseAt(count - 1, move.time), show(move.aim, then), now.map((box, i) => union([box, then[i]!])));
    });
    return way(to, ease((time - move.time) / move.length));
  };

  /** How clear the Parts are to be once all that was told by `told` has come to rest. */
  const clearAfter = (told: number): number[] => {
    const aim = moves.findLast((move) => move.time <= told)?.aim ?? first;
    if (aim.look.length === 0) return parts.map(() => 1);
    const boxes = boxesAt(Infinity, told);
    const surfaces = parts.map(({ name, box, surface, glows }, i) => {
      // Light is not in the way, and neither is what is hidden or about to be.
      const absent = glows || ['hidden', 'hiding'].includes(context.state(name, told).visibility);
      return absent || aim.look.includes(name) ? [] : surface.map((b) => moved(b, sub(boxes[i]!.min, box.min)));
    });
    const eye = cameraOf(show(aim, boxes)).position;
    const hiding = boxes.filter((_, i) => aim.look.includes(parts[i]!.name)).map((box) => inFront(eye, box, surfaces));
    return parts.map((_, i) => (hiding.some((those) => those.has(i)) ? IN_FRONT : 1));
  };
  // A Part can come to stand in front by moving or appearing, too.
  const names = parts.map(({ name }) => name);
  const shifts = cuesOn(context, names, EXPLODE_ACTIONS).map(({ part, cue }) => ({ cue, time: cue.time, length: cueLengthOf(context.model as PreparedAssembly, part, cue.action, cue.args)! }));
  const comings = cuesOn(context, names, ['appear', 'hide']).map(({ cue }) => ({ cue, time: cue.time, length: transitionLength(cue.args) }));
  const events = [...moves, ...shifts, ...comings].sort((a, b) => a.time - b.time);
  // Those before the last by which all were finished in time make no difference any more.
  const settled = events.findLastIndex((_, i) => events.slice(0, i + 1).every((event) => event.time + event.length <= (events[i + 1]?.time ?? time)));
  const changes = events.slice(Math.max(0, settled)).map(({ cue, time, length }) => ({ time, length, to: once(clears, cue, () => clearAfter(time)) }));
  const camera = cameraOf(poseAt(moves.length, time));
  const now = boxesAt(time, time);
  // Where the camera is told to stand, from the last move that was not cut short on.
  const stands = [{ time: 0, length: 0, aim: first }, ...moves];
  const there = stands.findLastIndex((move, i) => (stands[i + 1]?.time ?? time) >= move.time + move.length);
  const seen = stands.slice(there).map(({ time, length, aim }) => ({ time, length, look: aim.look, camera: cameraOf(show(aim, now)) }));
  const clear = parts.map(({ name, box, surface }, i) => {
    const byLook = clearAt(changes.map(({ time, length, to }) => ({ time, length, to: to[i]! })), time);
    const by = sub(now[i]!.min, box.min);
    const around = surface.map((b) => moved(b, by));
    const leaves = seen.map(({ time, length, look, camera }) => ({ time, length, to: look.length === 0 || look.includes(name) ? 1 / distanceTo(camera, around) : 0 }));
    const [distance, leave] = [distanceTo(camera, around), valueAt(leaves[0]!.to, leaves.slice(1), time, mixNumbers)];
    return byLook * mixNumbers(between(NEAR, distance / reachOf(camera)), 1, between(LEAVE, distance * leave));
  });

  return { camera, clear: Object.fromEntries(parts.map(({ name }, i) => [name, clear[i]!])) };
}

/** The share of a move in which Parts fade: out at its start, so that they are gone when the camera gets to them, and back in at its end. */
const FADING = 0.65;

/** How clear a Part is on its way through these changes, in order, each cut short by the next. */
function clearAt(changes: readonly Change<number>[], time: number): number {
  // One that asks for what the Part is on its way to already does not hold it up.
  const turns = changes.filter(({ to }, i) => i === 0 || to !== changes[i - 1]!.to);
  return turns.reduce((from, { time: start, length, to }, i) => {
    const until = Math.min(time, turns[i + 1]?.time ?? Infinity);
    if (length === 0) return to;
    const begin = to < from ? start : start + (1 - FADING) * length;
    return mixNumbers(from, to, smooth((until - begin) / (FADING * length)));
  }, 1);
}

/** From 0 to 1 without a jolt at either end, and gentler in the middle than the camera's own ease. */
const smooth = (x: number): number => {
  const p = Math.min(1, Math.max(0, x));
  return p * p * (3 - 2 * p);
};

/**
 * Nearer to the camera than the first a Part is gone, and further than the second it is whole, so
 * that the camera never goes through one that is still there: shares of how far the camera is from
 * what it looks at.
 */
const NEAR = [0.12, 0.4] as const;
/**
 * What the camera looks at stays whole, however near that is: it has leave to be as near as it is
 * once the camera stands still. This is the same in shares of that distance, for the way there and
 * away: the leave comes and goes with the move, but coming nearer than that is going through.
 */
const LEAVE = [0.25, 0.75] as const;
/** What is nearer than this counts as this near, as a Part that the camera stands in: a share as above. */
const TOUCHING = 0.05;

const between = ([low, high]: readonly [number, number], x: number): number => smooth((x - low) / (high - low));

const reachOf = ({ position, target }: Camera): number => Math.hypot(...sub(target, position));

/** How far a surface is from the camera. */
function distanceTo(camera: Camera, surface: readonly Box3[]): number {
  const distance = Math.min(...surface.map(({ min, max }) => Math.hypot(...camera.position.map((x, i) => Math.max(min[i]! - x, 0, x - max[i]!)))));
  return Math.max(distance, TOUCHING * reachOf(camera));
}

/** The camera Cues fired so far, in order, each going on from what the camera was told before (not from how far it got, so where it ends up does not depend on how fast the words are spoken). */
function movesOf(context: DrawContext<unknown>): { first: Aim; moves: Move[] } {
  const { parts, views } = context.model as PreparedAssembly;
  const first: Aim = { ...DEFAULT_SIDE, look: [] };
  const moves: Move[] = [];
  for (const { part, cue } of cuesOn(context, parts.map(({ name }) => name), VIEW_ACTIONS)) {
    const before = moves.at(-1)?.aim ?? first;
    moves.push({ cue, time: cue.time, length: viewLength(cue), aim: aimOf(cue, part, before, first, views) });
  }
  return { first, moves };
}

function aimOf({ action, args }: ResolvedCue, part: string | undefined, before: Aim, first: Aim, views: PreparedAssembly['views']): Aim {
  if (action === 'orbit') return { ...before, yaw: before.yaw + (args.includes('left') ? -1 : 1) * turnOf(args) * 2 * Math.PI };
  if (part !== undefined) return { ...before, look: [part] };
  const name = args.find((arg) => !isDuration(arg));
  const { from, look = [] } = name === undefined ? {} : views[name]!;
  return { ...nearestTurn(before, from === undefined ? first : sideOf(from)), look: [look].flat() };
}

/** The actions carried out here: `view` on the Assembly and on a Part, `orbit` on the Assembly. */
export const VIEW_ACTIONS = ['view', 'orbit'];
export const PART_VIEW_ACTIONS = ['view'];

/** How long the camera takes to a view, in seconds: longer than other transitions, for the whole picture moves. */
const VIEW_LENGTH = 1;
/** How long a full turn takes. */
const FULL_TURN = 8;
/** How far an orbit goes, as a share of a full turn. */
const TURNS: Record<string, number> = { quarter: 0.25, half: 0.5, full: 1 };
const turnOf = (args: readonly string[]) => TURNS[args.find((arg) => Object.hasOwn(TURNS, arg)) ?? 'quarter']!;

/** How long a `view` or `orbit` Cue moves the camera. */
export function viewLength({ action, args }: { action: string; args: readonly string[] }): number {
  if (args.some(isDuration)) return transitionLength(args);
  return action === 'orbit' ? turnOf(args) * FULL_TURN : VIEW_LENGTH;
}

/** What is wrong with the words of a camera Cue. */
export function checkView({ element: part, action, args }: { element: string | undefined; action: string; args: readonly string[] }, { parts, views }: PreparedAssembly): string | undefined {
  if (action === 'orbit') return checkOrbit(args);
  const name = part === undefined && args[0] !== undefined && !isDuration(args[0]) ? args[0] : undefined;
  if (name !== undefined && !Object.hasOwn(views, name)) {
    if (parts.some((p) => p.name === name)) return `"${name}" is a Part, not a view; write {${name} view}`;
    const known = Object.keys(views);
    if (known.length === 0) return `unknown view "${name}"; the Model has no "views" yet, so add it there, e.g. views: { ${name}: { from: [0, 0.2, 1] } }`;
    const near = closest(name, known);
    return `unknown view "${name}"${near !== undefined ? `; did you mean "${near}"?` : ` (views: ${known.join(', ')})`}`;
  }
  const extra = extraWord(name === undefined ? args : args.slice(1));
  if (extra === undefined) return undefined;
  return `"${extra}" is one word too many; ${part === undefined ? 'after the view' : `after "view" on a Part`} comes only how long it takes, e.g. {${part ?? '...'} view${name === undefined ? '' : ` ${name}`} 2s}`;
}

function checkOrbit(args: readonly string[]): string | undefined {
  const kinds = [(arg: string) => arg === 'left' || arg === 'right', (arg: string) => Object.hasOwn(TURNS, arg), isDuration];
  const extra = args.find((arg, i) => {
    const kind = kinds.find((is) => is(arg));
    return kind === undefined || args.slice(0, i).some(kind);
  });
  return extra === undefined ? undefined : `"${extra}" is not something orbit takes; it takes each of these once, if you like: left or right, how far (quarter, half or full), and how long (4s)`;
}
