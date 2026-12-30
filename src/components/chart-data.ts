/** What a chart draws: its data, as params or a Model give it, and what is in it that Cues change. */
import { z } from 'zod';
import { closest } from '../project/closest.ts';
import { Id } from '../script/schema.ts';
import { TONES } from '../styles/look.ts';
import { valuesIn } from './chart-curves.ts';
import { LINE_FIELDS, lineProblems, type Wrong } from './chart-line-problems.ts';
import { SHAPE_NAMES } from './chart-shapes.ts';
import { formatNumber, numberFormat } from './numbers.ts';
import { everyVersion, valueIn, versionedProblem, versionNameProblems, versionNames, type Changing, type Versioned } from './versions.ts';

export const CHART_LAYOUTS = ['bars', 'gauge', 'lines'] as const;
export type ChartLayout = (typeof CHART_LAYOUTS)[number];

/** The most that can be read in a whole stage; how much fits a smaller area is found when it is laid out. */
const MOST = { bars: 12, grouped: 16, gauge: 5, series: 5, limits: 3 };
/** The most bars there can be without series, for Plugins whose data has to stay within it. */
export const CHART_MOST_BARS = MOST.bars;

const Amount = z.union([z.number(), z.record(Id, z.number())], { error: ({ input }) => versionedProblem(input, 'write a number, or one for each Version such as { before: 28, after: 14 }') });
const Points = z.array(z.tuple([z.number(), z.number()]));
/** One of the numbers a shape is made from, which can have Versions too. */
const ShapeAmount = Amount.optional();
/** Its colour by number, 1 to 5, which the Style decides; in turn by default. */
const Tone = z.number().int().min(1).max(TONES).optional();

const ItemSchema = z
  .object({
    id: Id,
    /** A few words. */
    label: z.string().min(1),
    /** How much it is: a number, or one for each Version, such as `{ before: 28, after: 14 }`. */
    value: Amount.optional(),
    /** In a chart with `series`, instead of `value`: how much it is in each, by the id of the series. */
    values: z.record(Id, Amount).optional(),
    tone: Tone,
  })
  .strict();

const SeriesSchema = z
  .object({
    id: Id,
    label: z.string().min(1),
    tone: Tone,
    /** For `lines`: what was measured, as [x, y] from left to right, or such a list for each Version, all with the same x values. */
    points: z.union([Points, z.record(Id, Points)], { error: ({ input }) => versionedProblem(input, 'write its points as [x, y], such as [[1, 2.1], [2, 1.8]], or such a list for each Version') }).optional(),
    /** For `lines`, instead of `points`: a curve for illustration, made from the numbers below. A chart with shapes carries no numbers. */
    shape: z.enum(SHAPE_NAMES).optional(),
    /** Of a `wave`: the height it swings about; 0 by default. */
    level: ShapeAmount,
    /** Of a `wave`: how far it swings up and down from its level; 1 by default. */
    height: ShapeAmount,
    /** Of a `wave`: how often it swings, 0 to 20; 5 by default. */
    cycles: ShapeAmount,
    /** Of a `wave`: how fast it settles at its level, 0 (never, the default) to 20; 3 settles by the end. */
    damping: ShapeAmount,
    /** Of a `wave`: how uneven it is, 0 (the default) to 1, as a share of its height. */
    noise: ShapeAmount,
    /** Of a `rise` or `fall`: where it starts and ends; from 0 to 1, or from 1 to 0, by default. */
    from: ShapeAmount,
    to: ShapeAmount,
    /** Of a `rise` or `fall`: 0 is a straight line, 8 (the default) a bend like an S, 50 a sudden step. */
    steepness: ShapeAmount,
  })
  .strict();

const LimitSchema = z
  .object({
    id: Id,
    label: z.string().min(1),
    /** Where on the scale it lies. */
    value: z.number(),
  })
  .strict();

const FIELDS = {
  /** `bars`, one for each item, or one for each of its `series`; `gauge`, a track as long as `total` that its items fill one after the other; `lines`, one for each of its `series`. */
  layout: z.enum(CHART_LAYOUTS),
  title: z.string().min(1).optional(),
  /** Written before and after every number, exactly as given: "$", "%" or " ms". */
  prefix: z.string().min(1).optional(),
  suffix: z.string().min(1).optional(),
  /** Digits after the point; by default as many as the most precise value has, or in `lines` the numbers of the axis. */
  decimals: z.number().int().min(0).max(6).optional(),
  /** For `bars` and `gauge`. */
  items: z.array(ItemSchema).min(1, 'a chart needs at least one item').optional(),
  /** For `lines`: the lines, each with its `points` or a `shape`. For `bars`: what each item is measured in, or made of; every item then has `values`. */
  series: z.array(SeriesSchema).min(1, 'name at least one series, or leave "series" out').optional(),
  /** For `bars` with `series`: on top of each other instead of side by side. */
  stacked: z.boolean().optional(),
  /** For `bars` and `lines`: named values drawn across the whole chart. */
  limits: z.array(LimitSchema).optional(),
  /** For `gauge`: how much fills it. */
  total: z.number().positive().optional(),
  /** For `lines`: what is measured across and upwards, in a few words. */
  x: z.string().min(1).optional(),
  y: z.string().min(1).optional(),
  /** For `lines`: how far down the scale reaches at least, such as 0 to have it start there. */
  min: z.number().optional(),
  /** For `bars` and `lines`: how far up the scale reaches at least. */
  max: z.number().optional(),
  /** False leaves out the trace of where a value started, once it is in another Version. */
  trace: z.boolean().optional(),
};

const Fields = z.object(FIELDS).strict();
export type ChartData = z.infer<typeof Fields>;

/** What a chart draws, given in `params` or as the Model the instance draws. */
export const ChartDataSchema = Fields.superRefine((data, ctx) => {
  const wrong: Wrong = (path, message) => ctx.addIssue({ code: 'custom', path, message });
  const ids = new Set<string>();
  for (const field of ['items', 'series', 'limits'] as const) {
    data[field]?.forEach(({ id }, i) => {
      if (ids.has(id)) wrong([field, i, 'id'], `id "${id}" is used twice; items, series and limits need different ids`);
      ids.add(id);
    });
  }
  const all = versioned(data);
  for (const { index, problem } of versionNameProblems(all)) wrong(all[index]!.path, problem);
  const needed = data.layout === 'lines' ? 'series' : 'items';
  if (data[needed] === undefined) return wrong([needed], `say what to draw, e.g. ${EXAMPLES[data.layout]}`);
  PROBLEMS[data.layout](data, wrong);
});

/** The same fields, all of which may be left to a Model. */
export const ChartParamsSchema = z.object(FIELDS).partial().strict();

export type ChartParams = z.infer<typeof ChartParamsSchema>;

/** What an instance says about itself, whoever gives the data. */
const OWN = ['title', 'trace'];
const NONE = {};
const known = new WeakMap<object, WeakMap<object, ChartData>>();

/** The data an instance draws: its Model if it has one, else its params. Throws with every problem. */
export function chartData(params: ChartParams, model: unknown): ChartData {
  const source = typeof model === 'object' && model !== null ? model : NONE;
  let byParams = known.get(source);
  if (byParams === undefined) known.set(source, (byParams = new WeakMap()));
  let data = byParams.get(params);
  if (data === undefined) byParams.set(params, (data = read(params, model)));
  return data;
}

function read(params: ChartParams, model: unknown): ChartData {
  const given = Object.keys(params).filter((field) => !OWN.includes(field));
  if (model !== undefined && given.length > 0) throw new Error(`params: ${given.map((field) => `"${field}"`).join(' and ')} are given here and by the Model; the data comes from one of them, so leave them out here, or take "model" from the stage`);
  if (model === undefined && given.length === 0) throw new Error('params: there is nothing to draw; give "layout" and "items" here, or name a "model" in the stage that has them');
  const parsed = ChartDataSchema.safeParse(model !== undefined && typeof model === 'object' ? { ...model, ...params } : (model ?? params));
  if (!parsed.success) {
    const where = model !== undefined ? 'Model' : 'params';
    throw new Error(parsed.error.issues.map((i) => `${where}${i.path.map((p) => `.${String(p)}`).join('')}: ${i.message}`).join('; '));
  }
  return parsed.data;
}

type Item = NonNullable<ChartData['items']>[number];
export type Series = NonNullable<ChartData['series']>[number];

/** All amounts in the data, with the field each is written in. */
export const amounts = ({ items = [] }: Pick<ChartData, 'items'>): { id: string; element: string; path: (string | number)[]; value: Versioned<number> }[] =>
  items.flatMap(({ id, value, values = {} }, i) => [
    ...(value === undefined ? [] : [{ id, element: id, path: ['items', i, 'value'], value }]),
    ...Object.entries(values).map(([series, one]) => ({ id: `${series} of ${id}`, element: series, path: ['items', i, 'values', series], value: one })),
  ]);

/** Everything in the data that can have Versions: its amounts, and what its lines are drawn from. */
const versioned = (data: Pick<ChartData, 'items' | 'series'>): { id: string; element: string; path: (string | number)[]; value: Versioned<unknown> }[] => [
  ...amounts(data),
  ...(data.series ?? []).flatMap((line, i) => valuesIn(line).map(({ field, value }) => ({ id: field === 'points' ? line.id : `${field} of ${line.id}`, element: line.id, path: ['series', i, field], value }))),
];

/** The Elements whose values Cues change: the series of a chart that has them, else its items. */
export function changing(data: ChartData): Changing[] {
  const all = versioned(data);
  const versions = versionNames(all.map(({ value }) => value));
  return (data.series ?? data.items ?? []).map(({ id }) => ({ id, versions: all.some(({ element, value }) => element === id && everyVersion(value)[0] !== value) ? versions : [], grows: true }));
}

/** What amounts that stand on each other add up to in each Version, which is undefined where none of them has any. */
export function sums(values: readonly Versioned<number>[]): { version: string | undefined; sum: number }[] {
  const versions = versionNames(values);
  return (versions.length > 0 ? versions : [undefined]).map((version) => ({ version, sum: values.reduce<number>((sum, value) => sum + valueIn(value, version), 0) }));
}

/** Whether something is past the end of a scale; adding up decimals is a little off. */
export const past = (amount: number, end: number) => amount > end * (1 + 1e-9);

/** The values an item has, by the Element each belongs to, in the order they are drawn. */
export const valuesOf = ({ series }: Pick<ChartData, 'series'>, { id, value, values }: Item): { id: string; value: Versioned<number> }[] => (series === undefined ? [{ id, value: value! }] : series.map((one) => ({ id: one.id, value: values![one.id]! })));

/** The most a bar can be in any Version: each by itself, or all of an item on top of each other. */
export function highest(data: ChartData, item: Item): number {
  const values = valuesOf(data, item).map(({ value }) => value);
  return Math.max(...(data.stacked === true ? sums(values).map(({ sum }) => sum) : values.flatMap(everyVersion)));
}

// What is wrong with the data, by layout.

const EXAMPLES: Record<ChartLayout, string> = {
  bars: 'items: [{ id: rounds, label: Review rounds, value: 2 }]',
  gauge: 'items: [{ id: used, label: Used, value: 24 }]',
  lines: 'series: [{ id: rounds, label: Review rounds, points: [[1, 2.1], [2, 1.8]] }]',
};

const PROBLEMS: Record<ChartLayout, (data: ChartData, wrong: Wrong) => void> = {
  bars(data, wrong) {
    const { items = [], series, stacked, limits = [], total, max } = data;
    if (total !== undefined) wrong(['total'], 'only the layout "gauge" has a total');
    onlyInLines(data, 'bars start', wrong);
    if (stacked !== undefined && series === undefined) wrong(['stacked'], 'only a chart with "series" can be stacked');
    const whole = series === undefined ? itemProblems(data, wrong) : seriesProblems(data, series, wrong);
    notNegative(data, 'bars start', wrong);
    if (items.length > MOST.bars) wrong(['items'], `${items.length} items are too many to read as bars (at most ${MOST.bars}); leave out ${items.length - MOST.bars}, or split them over two charts`);
    if (series !== undefined && series.length > MOST.series) wrong(['series'], `${series.length} series are too many to tell apart (at most ${MOST.series}); leave out ${series.length - MOST.series}`);
    const bars = items.length * (series?.length ?? 1);
    if (series !== undefined && series.length <= MOST.series && items.length <= MOST.bars && stacked !== true && bars > MOST.grouped) wrong(['items'], `${items.length} items with ${series.length} series each are ${bars} bars, too many to read (at most ${MOST.grouped}); leave out items or series, or set "stacked: true"`);
    limits.forEach(({ id, value }, i) => {
      if (value < 0) wrong(['limits', i, 'value'], `"${id}" is negative (${value}); bars start at zero, so it would lie below them`);
    });
    tooManyLimits(limits, wrong);
    if (max === undefined || !whole) return;
    const [top] = [...items.map((item) => ({ id: item.id, most: highest(data, item) })), ...limits.map(({ id, value }) => ({ id, most: value }))].sort((a, b) => b.most - a.most);
    if (past(top!.most, max)) wrong(['max'], `"${top!.id}" goes up to ${top!.most}, past the end of the scale; make "max" at least ${top!.most}, or leave it out`);
  },
  gauge(data, wrong) {
    const { items = [], total } = data;
    for (const field of ['series', 'limits', 'stacked'] as const) if (data[field] !== undefined) wrong([field], field === 'stacked' ? 'only the layout "bars" can be stacked' : `a gauge has no ${field}, only the layouts "bars" and "lines"`);
    onlyInLines(data, 'a gauge starts', wrong);
    if (data.max !== undefined) wrong(['max'], 'a gauge ends at its "total"; leave "max" out');
    if (total === undefined) wrong(['total'], 'say how much fills the gauge, e.g. total: 100');
    notNegative(data, 'a gauge starts', wrong);
    if (items.length > MOST.gauge) wrong(['items'], `${items.length} items are too many to read in a gauge (at most ${MOST.gauge}); leave out ${items.length - MOST.gauge}`);
    if (data.series !== undefined || !itemProblems(data, wrong) || total === undefined) return;
    const over = sums(items.map(({ value }) => value!)).find(({ sum }) => past(sum, total));
    if (over !== undefined) wrong(['items'], `${over.version === undefined ? '' : `in the Version "${over.version}" `}the items add up to ${writtenAmount(data, over.sum)}, past the total of ${writtenAmount(data, total)}; make "total" larger, or a value smaller`);
  },
  lines(data, wrong) {
    const { series = [], limits = [] } = data;
    if (data.items !== undefined) wrong(['items'], 'the layout "lines" has "series" instead of items, each with its "points" or a "shape"');
    if (data.total !== undefined) wrong(['total'], 'only the layout "gauge" has a total');
    if (data.stacked !== undefined) wrong(['stacked'], 'only the layout "bars" can be stacked');
    if (series.length > MOST.series) wrong(['series'], `${series.length} series are too many to tell apart (at most ${MOST.series}); leave out ${series.length - MOST.series}`);
    tooManyLimits(limits, wrong);
    lineProblems(data, wrong);
  },
};

/** An amount as the chart writes it, for messages. */
export const writtenAmount = (data: ChartData, amount: number) => formatNumber(amount, numberFormat([Number(amount.toFixed(6))], { ...data, decimals: undefined }));

/** Items with a value each. Gives whether all have one. */
function itemProblems({ items = [] }: ChartData, wrong: Wrong): boolean {
  items.forEach(({ id, value, values }, i) => {
    if (values !== undefined) wrong(['items', i, 'values'], `"${id}" has "values", but the chart has no "series"; name them there, or give it one "value"`);
    else if (value === undefined) wrong(['items', i, 'value'], `"${id}" has no value; say how much it is, e.g. value: 28 or value: { before: 28, after: 14 }`);
  });
  return items.every(({ value }) => value !== undefined);
}

/** Items with a value for each series. Gives whether all have them. */
function seriesProblems({ items = [] }: ChartData, series: readonly { id: string }[], wrong: Wrong): boolean {
  const ids = series.map(({ id }) => id);
  items.forEach(({ id, value, values }, i) => {
    if (value !== undefined || values === undefined) return wrong(['items', i, 'value'], `the chart has "series", so "${id}" needs "values" with a number for each: ${ids.join(', ')}`);
    for (const one of ids) if (values[one] === undefined) wrong(['items', i, 'values'], `"${id}" has no value for the series "${one}"; write 0 if it has none`);
    for (const one of Object.keys(values)) {
      if (ids.includes(one)) continue;
      const near = closest(one, ids);
      wrong(['items', i, 'values', one], `there is no series "${one}"${near === undefined ? '' : `; did you mean "${near}"?`} (series: ${ids.join(', ')})`);
    }
  });
  return items.every(({ values }) => values !== undefined && ids.every((id) => values[id] !== undefined));
}

/** Amounts drawn as lengths start at zero, so there is nothing to draw below it. */
function notNegative(data: ChartData, starts: string, wrong: Wrong): void {
  for (const { id, path, value } of amounts(data)) {
    const low = typeof value === 'object' ? Object.entries(value).find(([, one]) => one < 0) : value < 0 ? [undefined, value] : undefined;
    if (low !== undefined) wrong(path, `"${id}" is negative (${low[1]}${low[0] === undefined ? '' : ` in the Version "${low[0]}"`}); ${starts} at zero, so write only what is zero or more`);
  }
}

function tooManyLimits(limits: NonNullable<ChartData['limits']>, wrong: Wrong): void {
  if (limits.length > MOST.limits) wrong(['limits'], `${limits.length} limits are too many to read (at most ${MOST.limits}); leave out ${limits.length - MOST.limits}`);
}

/** What amounts drawn as lengths have no use for. */
function onlyInLines(data: ChartData, starts: string, wrong: Wrong): void {
  if (data.min !== undefined) wrong(['min'], `${starts} at zero; leave "min" out`);
  for (const field of ['x', 'y'] as const) if (data[field] !== undefined) wrong([field], 'only the layout "lines" has named axes');
  data.series?.forEach((one, i) => {
    for (const field of LINE_FIELDS) if (one[field] !== undefined) wrong(['series', i, field], `only the layout "lines" draws "${field}"`);
  });
}
