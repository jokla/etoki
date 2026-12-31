import { ACTION_PRESETS, transitionLength, type CoreAction } from '../stage/state.ts';
import { changing, chartData, ChartParamsSchema, highest, past, valuesOf, writtenAmount, type ChartData, type ChartParams } from './chart-data.ts';
import { chartLayout } from './chart-layout.ts';
import { defineComponent, type CheckedBeat, type CheckFinding, type DrawContext, type ElementDecl } from './component.ts';
import { fitFindings } from './fitting.ts';
import { changeAt, changeFindings, changeLength, changeProblem, numberAt, writtenCue } from './versions.ts';

export const CHART_ACTIONS = {
  instance: [...ACTION_PRESETS.instance, 'show', 'reveal'],
  value: [...ACTION_PRESETS.part, 'show', 'reveal'],
  limit: ACTION_PRESETS.part,
} as const satisfies Record<string, readonly CoreAction[]>;

/** What to do instead where a Cue finds nothing to change. */
const instead = ({ layout, series = [] }: ChartData) => ({
  show:
    layout !== 'lines'
      ? 'write its value as a number for each, e.g. value: { before: 28, after: 14 }'
      : series.some(({ shape }) => shape !== undefined)
        ? 'write one of its numbers for each, e.g. height: { before: 1, after: 0.2 }'
        : 'write its points as a list for each, e.g. points: { before: [[1, 2.1], [2, 1.8]], after: [[1, 1.4], [2, 0.9]] }',
  reveal: 'use "appear"',
});

/** How finely a movement is looked through, and again around where it went highest. */
const SAMPLES = 200;

/** The moment from `from` to `to` at which `of` is highest, and how high. */
function highestBetween(from: number, to: number, of: (time: number) => number): { time: number; sum: number } {
  let best = { time: from, sum: of(from) };
  const look = (start: number, end: number) => {
    for (let i = 0; i <= SAMPLES; i++) {
      const time = start + ((end - start) * i) / SAMPLES;
      const sum = of(time);
      if (sum > best.sum) best = { time, sum };
    }
  };
  look(from, to);
  const step = (to - from) / SAMPLES;
  look(Math.max(from, best.time - step), Math.min(to, best.time + step));
  return best;
}

/**
 * What goes past the end where amounts stand on each other and Cues change them one by one: no
 * Version holds that much, so the scale has no room for it either. It can also be more on the way
 * than before and after, where one part has not yet given up the room another takes.
 */
function stackFindings(data: ChartData, beats: readonly CheckedBeat[], at: (time: number) => DrawContext<ChartParams>): CheckFinding[] {
  const gauge = data.layout === 'gauge';
  if (!gauge && data.stacked !== true) return [];
  const { items = [] } = data;
  const all = changing(data);
  const stacks = gauge ? [{ id: undefined, parts: items.flatMap((item) => valuesOf(data, item)) }] : items.map((item) => ({ id: item.id, parts: valuesOf(data, item) }));
  const end = gauge ? data.total! : Math.max(data.max ?? 0, ...items.map((item) => highest(data, item)), ...(data.limits ?? []).map(({ value }) => value));
  /** What a stack is as long as at one moment, as it is drawn: a part that is not there yet takes no room. */
  const length = (parts: (typeof stacks)[number]['parts'], time: number) => {
    const context = at(time);
    const seen = parts.map(({ id }) => context.state(id).opacity);
    const most = Math.max(...seen);
    return most > 0 ? parts.reduce((sum, { id, value }, i) => sum + (numberAt(value, changeAt(context, all.find((one) => one.id === id)!)) * seen[i]!) / most, 0) : 0;
  };

  const moves = beats
    .flatMap((beat) => (beat.targeted ?? []).map((cue) => ({ beat, cue, end: cue.time + (changeLength(cue) ?? transitionLength(cue.args)) })))
    .sort((a, b) => a.cue.time - b.cue.time || a.cue.order - b.cue.order);
  // From one start or end of a Cue to the next, each part goes one way only.
  const times = [...new Set(moves.flatMap(({ cue, end }) => [cue.time, end]))].sort((a, b) => a - b);
  let first: { move: (typeof moves)[number]; stack: (typeof stacks)[number]; sum: number } | undefined;
  let [most, between] = [0, false];
  times.forEach((from, i) => {
    const move = moves.findLast(({ cue }) => cue.time <= from);
    if (move === undefined) return;
    const to = Math.max(from, (times[i + 1] ?? from) - 1e-9);
    for (const stack of stacks) {
      const { time, sum } = highestBetween(from, to, (time) => length(stack.parts, time));
      if (!past(sum, end)) continue;
      if (first === undefined) first = { move, stack, sum };
      else if (first.stack === stack) first.sum = Math.max(first.sum, sum);
      if (sum > most * (1 + 1e-9)) [most, between] = [sum, time !== from && time !== to];
    }
  });
  if (first === undefined) return [];

  const { move, stack } = first;
  // Between the samples it can be a hair higher than the highest of them.
  const enough = (sum: number) => (between ? Math.ceil(sum * (1 + 1e-5) * 100) / 100 : Number(sum.toFixed(6)));
  const [what, where, fix] = gauge ? ['the items add', `the total of ${writtenAmount(data, end)}`, 'make "total"'] : [`"${stack.id}" adds`, `the end of the scale at ${writtenAmount(data, end)}`, 'set "max" to'];
  const when = past(length(stack.parts, move.end), end) ? 'after' : 'during';
  return [{ beat: move.beat.id, problem: `${when} ${writtenCue(move.cue)} ${what} up to ${writtenAmount(data, enough(first.sum))}, past ${where}; show the others in that Version first, or ${fix} at least ${enough(most)}` }];
}

/**
 * A chart: amounts drawn to scale, as bars, in a gauge or as lines, with named limits across them.
 * They change between their Versions on `show`, and on `reveal` grow from zero or are drawn from left
 * to right; the scale stays. A line that is a shape is an illustration, which carries no numbers.
 * Elements: each item id, or each series id in a chart that has them, and each limit id.
 */
export const chart = defineComponent<ChartParams>({
  type: 'chart',
  params: ChartParamsSchema,
  actions: CHART_ACTIONS.instance,
  elements({ params, model }): ElementDecl[] {
    const data = chartData(params, model);
    return [...changing(data).map(({ id }) => ({ id, actions: CHART_ACTIONS.value })), ...(data.limits ?? []).map(({ id }) => ({ id, actions: CHART_ACTIONS.limit }))];
  },
  // Values count.
  effect: ({ action }) => (action === 'show' || action === 'reveal' ? 'tick' : undefined),
  checkCue({ params, model, ...cue }) {
    const data = chartData(params, model);
    return changeProblem(cue, changing(data), instead(data));
  },
  cueLength: changeLength,
  check({ params, model, output, beats, at }) {
    const shown = beats[0];
    if (shown === undefined) return [];
    const data = chartData(params, model);
    const context = at(shown.settled);
    return [
      ...changeFindings({ beats, at }, changing(data)),
      ...stackFindings(data, beats, at),
      ...fitFindings(context, chartLayout(context), output, 'show fewer items, series or limits, shorten their labels, or give it a larger "area"'),
    ];
  },
  draw: (context) => ({ kind: 'group', children: chartLayout(context).nodes }),
});
