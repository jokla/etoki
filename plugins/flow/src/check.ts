/** What `etoki check` says about a flow's Cues and its picture. What is wrong with the Model itself is said by model.ts. */
import { closest, type CheckedBeat, type CheckFinding, type Component, type DrawContext, type ResolvedCue } from 'etoki';
import { clockAt, marksOf, nowAt, playsOf, secondsOf } from './clock.ts';
import { drawnFor, type LineParams } from './line.ts';
import type { Flow } from './model.ts';
import { GLIDE } from './motion.ts';
import { stepAt, type Token } from './simulate.ts';

/** Shown for less than this, a way from one place to the next is a flicker. */
const QUICKEST = 0.2;

const shown = (at: number) => String(Math.round(at * 100) / 100);

export function checkPlay(flow: Flow, args: readonly string[]): string | undefined {
  const [mark, length, ...rest] = args;
  const marks = Object.keys(marksOf(flow));
  if (mark === undefined || secondsOf(mark) !== undefined) return `"play" needs the Mark it goes to, and then, if wanted, how long it takes, e.g. {line play ${marks[1]} 3s} (Marks: ${marks.join(', ')})`;
  if (!marks.includes(mark)) {
    const near = closest(mark, marks);
    return `the Model has no Mark "${mark}"${near !== undefined ? `; did you mean "${near}"?` : ` (Marks: ${marks.join(', ')})`}`;
  }
  if (rest.length > 0 || (length !== undefined && secondsOf(length) === undefined)) return `write the Mark and, if wanted, how long it takes, e.g. {line play ${mark} 3s}`;
  return undefined;
}

type CheckInput = Parameters<NonNullable<Component<LineParams>['check']>>[0];

export function checkFlow({ model, beats, at }: CheckInput): CheckFinding[] {
  const flow = model as Flow;
  const { problem } = drawnFor(at(0)).layout;
  const found: CheckFinding[] = problem === undefined ? [] : [{ problem }];
  const { speed, travel } = flow.clock;
  if (travel / speed < QUICKEST) found.push({ advice: `an item crosses a connection in ${shown(travel / speed)} s of video, too quick to follow; give clock.travel ${shown(speed * 0.3)} or more, or a lower clock.speed` });
  found.push(...checkPlays(flow, beats));
  // Where items are makes no sense until the clock does.
  return found.some((f) => 'problem' in f) ? found : [...found, ...checkItems(flow, beats, at)];
}

function checkPlays(flow: Flow, beats: readonly CheckedBeat[]): CheckFinding[] {
  const found: CheckFinding[] = [];
  const cues: ResolvedCue[] = [];
  for (const { id: beat, cues: own, settled } of beats) {
    for (const cue of own) {
      if (cue.action !== 'play') continue;
      const before = playsOf(flow, cues).at(-1);
      cues.push(cue);
      const play = playsOf(flow, cues).at(-1)!;
      const mark = cue.args[0]!;
      const left = before === undefined ? 0 : before.time + before.length - play.time;
      if (left > 1e-6) found.push({ beat, problem: `{play ${mark}} starts ${shown(left)} s before the play before it has ended; put it on a later word, or make that one shorter` });
      else if (play.to < play.from - 1e-9 && play.length > 0) found.push({ beat, problem: `{play ${mark}} goes back in time: the clock stands at ${shown(play.from)}, and the Mark is at ${shown(play.to)}; a flow does not run backwards, so jump there with {play ${mark} 0s}, or play to a later Mark` });
      // The last short steps are over a little after the clock stops.
      const over = play.time + play.length + (play.to === play.from ? 0 : GLIDE) - settled;
      if (over > 1e-6) found.push({ beat, problem: `the flow still runs when the Beat ends, for ${(Math.ceil(over * 10) / 10).toFixed(1)} s more; add that much to the Beat's "hold", or give {play ${mark}} a shorter time` });
    }
  }
  return found;
}

/** Why no copy of an item is in the picture at a moment, and what to do. */
function whyNotSeen(copies: readonly Token[], clock: number, flow: Flow, hidden: (station: string) => number): string {
  const stands = `the clock stands at ${shown(clock)}`;
  const steps = copies.flatMap((token) => stepAt(token, clock) ?? []);
  const queued = steps.find((s) => s.place === 'queue');
  if (queued !== undefined) return `${stands}, where it is one of those that a long queue only counts ("+${hidden(queued.id)}"); use the Cue at another moment`;
  const moving = steps.find((s) => s.place === 'way');
  if (moving !== undefined) {
    const { from, to } = flow.ways.find((w) => w.id === moving.id)!;
    return clock - moving.from < flow.clock.travel / 2 ? `${stands}, where it is just leaving "${from}"; use the Cue a little later` : `${stands}, where it is just reaching "${to}"; use the Cue a little earlier`;
  }
  const last = copies.map((token) => token.steps.at(-1)!).sort((a, b) => b.from - a.from)[0]!;
  if (steps.length > 0) return `it reached "${last.id}" at ${shown(last.from)}, and ${stands}; use the Cue earlier`;
  const set = Math.min(...copies.map((t) => t.steps[0]!.from));
  return set < flow.clock.length ? `it sets off at ${shown(set)}, and ${stands}; play past ${shown(set)} first` : `it only sets off at ${shown(set)}, where the clock ends; make clock.length longer`;
}

const ITEM = /\.item-(\d+)$/;

function checkItems(flow: Flow, beats: readonly CheckedBeat[], at: (time: number) => DrawContext<LineParams>): CheckFinding[] {
  const found: CheckFinding[] = [];
  const { items, motion, run } = drawnFor(at(0));
  const plays = playsOf(flow, beats.flatMap((b) => b.cues));
  let shownWhole = true;
  for (const { id: beat, targeted = [], settled } of beats) {
    for (const { key, action, time } of targeted) {
      const item = Number(ITEM.exec(key)?.[1] ?? 0);
      if (item === 0) continue;
      const now = nowAt(flow, plays, time);
      const { clock } = now;
      const copies = items[item - 1]!;
      const spots = copies.flatMap((token) => motion.spot(token, now) ?? []);
      if (spots.some((spot) => spot.opacity > 0.05)) continue;
      const why = whyNotSeen(copies, clock, flow, (station) => motion.hidden(station, run.at(clock).waiting[station]!));
      found.push({ beat, problem: `{item-${item} ${action}}: item ${item} is not in the picture then: ${why}, or name another item` });
    }
    const context = at(settled);
    const some = run.at(clockAt(plays, settled)).items.find((i) => i.place !== 'end');
    if (shownWhole && some !== undefined && context.state().opacity > 0 && context.state(`item-${some.item}`).opacity === 0) {
      shownWhole = false;
      found.push({ beat, problem: `the clock runs, but no item is seen: only parts of "${context.id}" were shown, and items take no "appear" of their own; show all of it with {${context.id} appear} or visible: true, and hide what comes later` });
    }
  }
  return found;
}
