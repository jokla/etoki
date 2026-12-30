import { ACTION_PRESETS, transitionLength, type CoreAction } from '../stage/state.ts';
import { changing, chartData, ChartParamsSchema, highest, past, valuesOf, written as amount, type ChartData, type ChartParams } from './chart-data.ts';
import { chartLayout } from './chart-layout.ts';
import { defineComponent, type CheckedBeat, type CheckFinding, type DrawContext, type ElementDecl } from './component.ts';
import { fitFindings } from './fitting.ts';
import { changeAt, changeFindings, changeLength, changeProblem, numberAt, written } from './versions.ts';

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

/**
 * What goes past the end where amounts stand on each other and Cues change them one by one: no
 * Version holds that much, so the scale has no room for it either.
 */
function stackFindings(data: ChartData, beats: readonly CheckedBeat[], at: (time: number) => DrawContext<ChartParams>): CheckFinding[] {
  const gauge = data.layout === 'gauge';
  if (!gauge && data.stacked !== true) return [];
  const { items = [] } = data;
  const all = changing(data);
  const stacks = gauge ? [{ id: undefined, parts: items.flatMap((item) => valuesOf(data, item)) }] : items.map((item) => ({ id: item.id, parts: valuesOf(data, item) }));
  const end = gauge ? data.total! : Math.max(data.max ?? 0, ...items.map((item) => highest(data, item)), ...(data.limits ?? []).map(({ value }) => value));
  for (const beat of beats) {
    for (const cue of beat.targeted ?? []) {
      const context = at(cue.time + (changeLength(cue) ?? transitionLength(cue.args)));
      for (const { id, parts } of stacks) {
        const sum = parts.reduce((sum, { id, value }) => sum + (context.state(id).opacity > 0 ? numberAt(value, { ...changeAt(context, all.find((one) => one.id === id)!), grown: 1 }) : 0), 0);
        if (!past(sum, end)) continue;
        const [what, where, fix] = gauge ? ['the items add', `the total of ${amount(data, end)}`, 'make "total"'] : [`"${id}" adds`, `the end of the scale at ${amount(data, end)}`, 'set "max" to'];
        return [{ beat: beat.id, problem: `after ${written(cue)} ${what} up to ${amount(data, sum)}, past ${where}; show the others in that Version first, or ${fix} at least ${Number(sum.toFixed(6))}` }];
      }
    }
  }
  return [];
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
