/** What a chart draws: its data, as params or a Model give it, and what is in it that Cues change. */
import { z } from 'zod';
import { closest } from '../project/closest.ts';
import { Id } from '../script/schema.ts';
import { TONES } from '../styles/look.ts';
import { formatNumber, numberFormat } from './numbers.ts';
import { everyVersion, versionedProblem, versionNameProblems, versionNames, type Changing, type Versioned } from './versions.ts';

export const CHART_LAYOUTS = ['bars', 'gauge'] as const;
export type ChartLayout = (typeof CHART_LAYOUTS)[number];

/** The most that can be read in a whole stage; how much fits a smaller area is found when it is laid out. */
const MOST = { bars: 12, grouped: 16, gauge: 5, series: 5, limits: 3 };

const Amount = z.union([z.number(), z.record(Id, z.number())], { error: ({ input }) => versionedProblem(input, 'write a number, or one for each Version such as { before: 28, after: 14 }') });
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

const SeriesSchema = z.object({ id: Id, label: z.string().min(1), tone: Tone }).strict();

const LimitSchema = z
  .object({
    id: Id,
    label: z.string().min(1),
    /** Where on the scale it lies. */
    value: z.number(),
  })
  .strict();

const FIELDS = {
  /** `bars`, one for each item, or one for each of its `series`; `gauge`, a track as long as `total` that its items fill one after the other. */
  layout: z.enum(CHART_LAYOUTS),
  title: z.string().min(1).optional(),
  /** Written before and after every number, exactly as given: "$", "%" or " ms". */
  prefix: z.string().min(1).optional(),
  suffix: z.string().min(1).optional(),
  /** Digits after the point; by default as many as the most precise value has. */
  decimals: z.number().int().min(0).max(6).optional(),
  items: z.array(ItemSchema).min(1, 'a chart needs at least one item'),
  /** For `bars`: what each item is measured in, or made of; every item then has `values`. */
  series: z.array(SeriesSchema).min(1, 'name at least one series, or leave "series" out').optional(),
  /** For `bars` with `series`: on top of each other instead of side by side. */
  stacked: z.boolean().optional(),
  /** For `bars`: named values drawn across all bars. */
  limits: z.array(LimitSchema).optional(),
  /** For `gauge`: how much fills it. */
  total: z.number().positive().optional(),
  /** For `bars`: how far the scale reaches at least. */
  max: z.number().positive().optional(),
  /** False leaves out the dashed outline of where a value started, once it is in another Version. */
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
  const all = amounts(data);
  for (const { index, problem } of versionNameProblems(all)) wrong(all[index]!.path, problem);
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

/** All amounts in the data, with the field each is written in. */
export const amounts = ({ items }: Pick<ChartData, 'items'>): { id: string; element: string; path: (string | number)[]; value: Versioned<number> }[] =>
  items.flatMap(({ id, value, values = {} }, i) => [
    ...(value === undefined ? [] : [{ id, element: id, path: ['items', i, 'value'], value }]),
    ...Object.entries(values).map(([series, one]) => ({ id: `${series} of ${id}`, element: series, path: ['items', i, 'values', series], value: one })),
  ]);

/** The Elements whose values Cues change: the series of a chart that has them, else its items. */
export function changing(data: ChartData): Changing[] {
  const all = amounts(data);
  const versions = versionNames(all.map(({ value }) => value));
  return (data.series ?? data.items).map(({ id }) => ({ id, versions: all.some(({ element, value }) => element === id && typeof value === 'object') ? versions : [], grows: true }));
}

/** What amounts that stand on each other add up to in each Version, which is undefined where none of them has any. */
export function sums(values: readonly Versioned<number>[]): { version: string | undefined; sum: number }[] {
  const versions = versionNames(values);
  return (versions.length > 0 ? versions : [undefined]).map((version) => ({ version, sum: values.reduce<number>((sum, value) => sum + (typeof value === 'object' ? value[version!]! : value), 0) }));
}

/** Whether something is past the end of a scale; adding up decimals is a little off. */
export const past = (amount: number, end: number) => amount > end * (1 + 1e-9);

/** The values an item has, by the Element each belongs to, in the order they are drawn. */
export const valuesOf = ({ series }: Pick<ChartData, 'series'>, { id, value, values }: ChartData['items'][number]): { id: string; value: Versioned<number> }[] => (series === undefined ? [{ id, value: value! }] : series.map((one) => ({ id: one.id, value: values![one.id]! })));

/** The most a bar can be in any Version: each by itself, or all of an item on top of each other. */
export function highest(data: ChartData, item: ChartData['items'][number]): number {
  const values = valuesOf(data, item).map(({ value }) => value);
  return Math.max(...(data.stacked === true ? sums(values).map(({ sum }) => sum) : values.flatMap(everyVersion)));
}

// What is wrong with the data, by layout.

type Wrong = (path: (string | number)[], message: string) => void;

const PROBLEMS: Record<ChartLayout, (data: ChartData, wrong: Wrong) => void> = {
  bars(data, wrong) {
    const { items, series, stacked, limits = [], total, max } = data;
    if (total !== undefined) wrong(['total'], 'only the layout "gauge" has a total');
    if (stacked !== undefined && series === undefined) wrong(['stacked'], 'only a chart with "series" can be stacked');
    const whole = series === undefined ? itemProblems(data, wrong) : seriesProblems(data, series, wrong);
    notNegative(data, 'bars start', wrong);
    if (items.length > MOST.bars) wrong(['items'], `${items.length} items are too many to read as bars (at most ${MOST.bars}); leave out ${items.length - MOST.bars}, or split them over two charts`);
    if (series !== undefined && series.length > MOST.series) wrong(['series'], `${series.length} series are too many to tell apart (at most ${MOST.series}); leave out ${series.length - MOST.series}`);
    const bars = items.length * (series?.length ?? 1);
    if (series !== undefined && series.length <= MOST.series && items.length <= MOST.bars && stacked !== true && bars > MOST.grouped) wrong(['items'], `${items.length} items with ${series.length} series each are ${bars} bars, too many to read (at most ${MOST.grouped}); leave out items or series, or set "stacked: true"`);
    limitProblems(limits, wrong);
    if (max === undefined || !whole) return;
    const [top] = [...items.map((item) => ({ id: item.id, most: highest(data, item) })), ...limits.map(({ id, value }) => ({ id, most: value }))].sort((a, b) => b.most - a.most);
    if (past(top!.most, max)) wrong(['max'], `"${top!.id}" goes up to ${top!.most}, past the end of the scale; make "max" at least ${top!.most}, or leave it out`);
  },
  gauge(data, wrong) {
    const { items, total } = data;
    for (const field of ['series', 'limits', 'stacked'] as const) if (data[field] !== undefined) wrong([field], `only the layout "bars" ${field === 'stacked' ? 'can be stacked' : `has ${field}`}`);
    if (data.max !== undefined) wrong(['max'], 'a gauge ends at its "total"; leave "max" out');
    if (total === undefined) wrong(['total'], 'say how much fills the gauge, e.g. total: 100');
    notNegative(data, 'a gauge starts', wrong);
    if (items.length > MOST.gauge) wrong(['items'], `${items.length} items are too many to read in a gauge (at most ${MOST.gauge}); leave out ${items.length - MOST.gauge}`);
    if (data.series !== undefined || !itemProblems(data, wrong) || total === undefined) return;
    const over = sums(items.map(({ value }) => value!)).find(({ sum }) => past(sum, total));
    if (over !== undefined) wrong(['items'], `${over.version === undefined ? '' : `in the Version "${over.version}" `}the items add up to ${written(data, over.sum)}, past the total of ${written(data, total)}; make "total" larger, or a value smaller`);
  },
};

/** An amount as the chart writes it, for messages. */
export const written = (data: ChartData, amount: number) => formatNumber(amount, numberFormat([Number(amount.toFixed(6))], { ...data, decimals: undefined }));

/** Items with a value each. Gives whether all have one. */
function itemProblems({ items }: ChartData, wrong: Wrong): boolean {
  items.forEach(({ id, value, values }, i) => {
    if (values !== undefined) wrong(['items', i, 'values'], `"${id}" has "values", but the chart has no "series"; name them there, or give it one "value"`);
    else if (value === undefined) wrong(['items', i, 'value'], `"${id}" has no value; say how much it is, e.g. value: 28 or value: { before: 28, after: 14 }`);
  });
  return items.every(({ value }) => value !== undefined);
}

/** Items with a value for each series. Gives whether all have them. */
function seriesProblems({ items }: ChartData, series: readonly { id: string }[], wrong: Wrong): boolean {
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

function limitProblems(limits: NonNullable<ChartData['limits']>, wrong: Wrong): void {
  limits.forEach(({ id, value }, i) => {
    if (value < 0) wrong(['limits', i, 'value'], `"${id}" is negative (${value}); bars start at zero, so it would lie below them`);
  });
  if (limits.length > MOST.limits) wrong(['limits'], `${limits.length} limits are too many to read (at most ${MOST.limits}); leave out ${limits.length - MOST.limits}`);
}
