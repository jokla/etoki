/** Movements: named motion of the Parts that the Assembly's file carries, and what the `play` Cue does with it. */
import { closest, transitionLength, type CheckedBeat, type CheckFinding, type DrawContext, type ResolvedCue } from 'etoki';
import { cuesOn, isDuration } from './change.ts';
import { cueLengthOf, EXPLODE_ACTIONS, positionOf } from './explode.ts';
import type { Movement, PartMotion, PreparedAssembly, PreparedPart, Quaternion, Vec3 } from './model.ts';
import { after, compose, IN_PLACE, slid, turnBetween, type PartPose } from './pose.ts';

export const MOVEMENT_ACTIONS = ['play'];

type Moment = Pick<DrawContext<unknown>, 'model' | 'cues' | 'time'>;

const BACK = 'back';
/** The Movement a Cue names, unless there is none or it cannot be played. */
function movementOf({ movements = {} }: PreparedAssembly, args: readonly string[]): Movement | undefined {
  const found = args[0] !== undefined && Object.hasOwn(movements, args[0]) ? movements[args[0]]! : undefined;
  return found === undefined || 'problem' in found ? undefined : found;
}

/** Where a Part is, by all that Cues do to it: a Movement, or `explode` and `assemble`. */
export function poseOf(moment: Moment, part: PreparedPart): PartPose {
  const offset = positionOf(moment, part);
  const played = playedPose(moment, part.name);
  return offset.every((x) => x === 0) ? played : after(slid(offset), played);
}

/** The `play` that moves the Parts at this moment: which share of its time is gone. Undefined between Movements. */
export function playingAt({ model, cues, time }: Moment): { cue: ResolvedCue; length: number; share: number; movement: Movement } | undefined {
  const cue = cues().findLast((cue) => MOVEMENT_ACTIONS.includes(cue.action) && cue.time <= time);
  const movement = cue && movementOf(model as PreparedAssembly, cue.args);
  if (cue === undefined || movement === undefined) return undefined;
  const length = playLength(movement, cue.args);
  return time < cue.time + length ? { cue, length, share: (time - cue.time) / length, movement } : undefined;
}

/** Where the last `play` has a Part. Every Movement starts where the file puts the Parts, so those before it make no difference. */
function playedPose({ model, cues, time }: Moment, part: string): PartPose {
  const cue = cues().findLast((cue) => MOVEMENT_ACTIONS.includes(cue.action) && cue.time <= time);
  const movement = cue && movementOf(model as PreparedAssembly, cue.args);
  const motion = movement?.parts[part];
  if (cue === undefined || movement === undefined || motion === undefined) return IN_PLACE;
  const length = playLength(movement, cue.args);
  const gone = time >= cue.time + length ? 1 : (time - cue.time) / length;
  const share = cue.args.includes(BACK) ? 1 - gone : gone;
  // Exactly there, so that the picture is the same as before the Movement.
  return share === 0 ? IN_PLACE : poseIn(motion, share * movement.length);
}

/** The index of the last of these times, which are in order, that is not after `time`; -1 if all are. There can be many thousands, so it does not go through them. */
export function lastBy(times: ArrayLike<number>, time: number): number {
  let [low, high] = [0, times.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/** Where a motion has its Part, `time` seconds from its start. */
export function poseIn({ about, axes, times, places, turns, sizes }: PartMotion, time: number): PartPose {
  const i = Math.max(0, lastBy(times, time));
  const j = Math.min(i + 1, times.length - 1);
  const p = i === j ? 0 : Math.max(0, (time - times[i]!) / (times[j]! - times[i]!));
  const mixed = (values: readonly Vec3[]) => values[i]!.map((x, axis) => x + (values[j]![axis]! - x) * p) as Vec3;
  const turn = turns === undefined ? NO_TURN : turnBetween(turns[i]!, turns[j]!, p);
  const size = sizes === undefined ? undefined : mixed(sizes);
  const back = slid(about.map((x) => -x) as Vec3);
  if (axes === undefined) return after(compose(mixed(places), turn, size), back);
  // Sized along the axes the file has it on.
  const straight = compose([0, 0, 0], axes.map((x, k) => (k < 3 ? -x : x)) as Quaternion);
  return after(after(compose(mixed(places), turn), compose([0, 0, 0], axes)), after(compose([0, 0, 0], NO_TURN, size), after(straight, back)));
}

const NO_TURN: Quaternion = [0, 0, 0, 1];

const playLength = ({ length }: Movement, args: readonly string[]): number => (args.some(isDuration) ? transitionLength(args) : length);

/** How long a `play` Cue takes; undefined for other actions. */
export function playLengthOf(assembly: PreparedAssembly, action: string, args: readonly string[]): number | undefined {
  const movement = MOVEMENT_ACTIONS.includes(action) ? movementOf(assembly, args) : undefined;
  return movement && playLength(movement, args);
}

/** What is wrong with the words of a `play` Cue. */
export function checkPlay({ movements = {} }: PreparedAssembly, args: readonly string[]): string | undefined {
  const known = Object.keys(movements);
  if (known.length === 0) return 'its file has no Movements to play; they are the named animations of a GLB file, so animate the Parts in the tool the file comes from (e.g. Blender) and export it with its animations. To take the product apart, use "explode"';
  const list = `(Movements: ${known.join(', ')})`;
  const [name, ...rest] = args;
  if (name === undefined) return `say which Movement to play, e.g. "play ${known[0]}" ${list}`;
  if (!Object.hasOwn(movements, name)) {
    if (name === BACK || isDuration(name)) return `the name of the Movement comes first, e.g. "play ${known[0]} ${name}" ${list}`;
    const near = closest(name.toLowerCase(), known);
    return `there is no Movement "${name}"${near !== undefined ? `; did you mean "${near}"?` : ''} ${list}`;
  }
  const kinds = [(arg: string) => arg === BACK, isDuration];
  const extra = rest.find((arg, i) => {
    const kind = kinds.find((is) => is(arg));
    return kind === undefined || rest.slice(0, i).some(kind);
  });
  if (extra !== undefined) return `"${extra}" is not something play takes; after the Movement it takes each of these once, if you like: "back", to play it from its end to its start, and how long it takes, e.g. "play ${name} back 2s"`;
  const found = movements[name]!;
  return 'problem' in found ? `the Movement "${name}" cannot be played: ${found.problem}` : undefined;
}

/** Seconds as an author writes them, rounded up so that waiting that long is enough. */
const upSeconds = (s: number) => `${Math.ceil(s * 100 - 1e-6) / 100}s`;

/**
 * What the Script does wrong with where the Parts stand: a Movement starts where the file puts them (or, played back, at
 * its own end), and nothing else moves a Part until it is back there.
 */
export function checkMovements(id: string, assembly: PreparedAssembly, beats: readonly CheckedBeat[], at: (time: number) => DrawContext<unknown>): CheckFinding[] {
  const last = beats.at(-1);
  if (assembly.movements === undefined || last === undefined) return [];
  const names = assembly.parts.map(({ name }) => name);
  const context = at(Math.max(last.settled, ...last.cues.map((cue) => cue.time)));
  const findings: CheckFinding[] = [];
  const written = (part: string | undefined, { action, args }: ResolvedCue) => `{${[part ?? id, action, ...args].join(' ')}}`;
  /** The last `play`. The Parts are away from their places unless it went back. */
  let played: { cue: ResolvedCue; name: string; back: boolean; ends: number } | undefined;

  for (const { part, cue } of cuesOn(context, names, [...MOVEMENT_ACTIONS, ...EXPLODE_ACTIONS])) {
    const plays = MOVEMENT_ACTIONS.includes(cue.action);
    const movement = plays ? movementOf(assembly, cue.args) : undefined;
    // Wrong in itself, which has been said.
    if (plays && movement === undefined) continue;
    const beat = (beats.find(({ cues }) => cues.some(({ order }) => order === cue.order)) ?? beats.find(({ settled }) => cue.time <= settled) ?? last).id;
    const wrong = (why: string) => findings.push({ beat, problem: `${written(part, cue)} ${why}` });
    const [name, back] = [cue.args[0]!, cue.args.includes(BACK)];

    const left = played === undefined ? 0 : played.ends - cue.time;
    const away = played !== undefined && !played.back;
    if (left > 1e-6) wrong(`comes while ${written(undefined, played!.cue)} still moves the Parts, for ${upSeconds(left)} more; put it on a later word, or make that one shorter`);
    else if (!plays) {
      if (away) wrong(`moves Parts that are at the end of the Movement "${played!.name}"; play it back first: {${id} play ${played!.name} back}`);
    } else if (back) {
      if (!away) wrong(`plays "${name}" backwards, from its end, but the Parts are at its start; play it forwards first: {${id} play ${name}}`);
      else if (played!.name !== name) wrong(`plays "${name}" backwards, from its end, but the Parts are at the end of "${played!.name}"; play that back instead: {${id} play ${played!.name} back}`);
    } else if (away) wrong(`starts where the file puts the Parts, but they are at the end of "${played!.name}"; play that back first: {${id} play ${played!.name} back}`);

    if (!plays) continue;
    // One thing moves a Part at a time, so none may be on its way apart or together.
    const before = { model: assembly, cues: (id?: string) => context.cues(id).filter((other) => other.time < cue.time || (other.time === cue.time && other.order < cue.order)) };
    const apart = (time: number) => assembly.parts.some((part) => positionOf({ ...before, time }, part).some((x) => x !== 0));
    if (apart(Infinity)) wrong(`starts where the file puts the Parts, but the Assembly is open; bring them back first: {${id} assemble}`);
    else if (apart(cue.time)) {
      const ends = cuesOn(before, names, EXPLODE_ACTIONS).map(({ part, cue }) => cue.time + cueLengthOf(assembly, part, cue.action, cue.args)!);
      wrong(`comes while the Assembly is still being put together, for up to ${upSeconds(Math.max(...ends) - cue.time)} more; put it on a later word`);
    }
    played = { cue, name, back, ends: cue.time + playLength(movement!, cue.args) };
  }
  return findings;
}
