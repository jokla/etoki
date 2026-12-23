/** What Cues do to where a Part is: `explode` and `assemble`, on the whole Assembly or on one Part. */
import { transitionLength, type DrawContext, type ResolvedCue } from 'etoki';
import { longestAxis, moved, union } from './box.ts';
import { cuesOn, extraWord, isDuration, mixNumbers, valueAt, type Change } from './change.ts';
import type { Box3, PreparedAssembly, PreparedPart, Vec3 } from './model.ts';

export const EXPLODE_ACTIONS = ['explode', 'assemble'];

/** How long one Part takes when the Cue does not say, and the longest the whole Assembly then takes, in seconds. */
const PART_LENGTH = 0.8;
const LONGEST = 2;

/** What it takes to know where the Parts are. With another `time`, they are where the same Cues have them then. */
type Moment = Pick<DrawContext<unknown>, 'model' | 'cues' | 'time'>;

/** The box the Assembly takes up at that moment, its hidden Parts included, as far as `explode` and `assemble` go: Movements are not in it. */
export function boxAt(moment: Moment): Box3 {
  return union((moment.model as PreparedAssembly).parts.map((part) => moved(part.box, positionOf(moment, part))));
}

/** The box it takes up once all of it is open. */
export const openBox = ({ parts }: PreparedAssembly): Box3 => union(parts.map(({ box, open }) => (open === null ? box : moved(box, open.offset))));

/** How far a Part is from its place in the closed Assembly. */
export function positionOf(moment: Moment, { name, open }: PreparedPart): Vec3 {
  if (open === null) return [0, 0, 0];
  const { steps } = moment.model as PreparedAssembly;
  const changes = cuesOn(moment, [name], EXPLODE_ACTIONS)
    .filter(({ cue }) => cue.time <= moment.time)
    .map(({ part, cue }) => ({ fired: cue.time, change: turnOf(cue, open.order, part === undefined ? steps : 1) }));
  // A Part whose turn had not come when the next Cue fires does not take it any more.
  const taken = changes.filter(({ change }, i) => change.time <= moment.time && change.time < (changes[i + 1]?.fired ?? Infinity));
  const share = valueAt(0, taken.map(({ change }) => change), moment.time, mixNumbers);
  // Adding 0 makes -0 a plain 0.
  return open.offset.map((x) => x * share + 0) as Vec3;
}

/** How a Part carries out a Cue that `turns` turns share: each starts when the one before is half way. */
function turnOf(cue: ResolvedCue, order: number, turns: number): Change<number> {
  const length = (2 * explodeLength(cue.args, turns)) / (turns + 1);
  const opens = cue.action === 'explode';
  const before = turns === 1 ? 0 : opens ? order - 1 : turns - order;
  return { time: cue.time + (before * length) / 2, length, to: opens ? 1 : 0 };
}

/** How long a Cue takes in all: what it says, or longer the more turns there are. */
const explodeLength = (args: readonly string[], turns: number): number =>
  args.some(isDuration) ? transitionLength(args) : Math.min(LONGEST, (PART_LENGTH * (turns + 1)) / 2);

/** How long a Cue's animation is, on the whole Assembly (`part` undefined) or on one Part; undefined for other actions. */
export const cueLengthOf = ({ steps }: PreparedAssembly, part: string | undefined, action: string, args: readonly string[]): number | undefined =>
  EXPLODE_ACTIONS.includes(action) ? explodeLength(args, part === undefined ? steps : 1) : undefined;

/** An axis to suggest for a Part that has none: across the one the Assembly opens along. */
export const sideways = ({ parts }: PreparedAssembly): 'x' | 'y' => (longestAxis(union(parts.map(({ box }) => box))) === 1 ? 'x' : 'y');

/** What is wrong with an `explode` or `assemble` Cue, written for the author. */
export function checkExplode(assembly: PreparedAssembly, part: string | undefined, action: string, args: readonly string[]): string | undefined {
  const extra = extraWord(args);
  if (extra !== undefined) return `"${extra}" is not something ${action} takes; after it comes only how long it takes, e.g. "${action} 2s"`;
  if (part === undefined) return undefined;
  const { open } = assembly.parts.find(({ name }) => name === part)!;
  if (open === null) return `"${part}" is kept in place by "explode: false" in the Model; take that out if it should move`;
  if (open.offset.some((x) => x !== 0)) return undefined;
  return `"${part}" is the Part in the middle, which stays while the others move away from it; to move it, give it an axis in the Model, e.g. "explode: { axis: ${sideways(assembly)} }"`;
}
