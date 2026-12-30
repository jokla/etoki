/** What is wrong with the lines of a chart, written for its author. */
import { reachOf, shapeNumber, type Curve, type Point } from './chart-curves.ts';
import { numbersOf, SHAPE_NAMES, SHAPES, type ShapeNumber } from './chart-shapes.ts';
import { byVersion, valueIn, versionNames } from './versions.ts';

/** Says what is wrong in which field. */
export type Wrong = (path: (string | number)[], message: string) => void;

type Line = Curve & { label: string };

/** What is looked at here of the data of a chart, which has more than this. */
interface Drawn {
  series?: readonly Line[] | undefined;
  limits?: readonly { id: string; label: string; value: number }[] | undefined;
  title?: string | undefined;
  x?: string | undefined;
  y?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  prefix?: string | undefined;
  suffix?: string | undefined;
  decimals?: number | undefined;
}

/** The fields of a series that only lines have. */
export const LINE_FIELDS = ['points', 'shape', ...new Set(SHAPE_NAMES.flatMap(numbersOf))] as const;

/** Where a value is wrong, for messages: nothing for one without Versions. */
const inVersion = (version: string | undefined) => (version === undefined ? '' : ` in the Version "${version}"`);

/** What is wrong with the lines of a chart: with each of them, with them together, and with what stands around them. */
export function lineProblems(data: Drawn, wrong: Wrong): void {
  const { series = [], limits = [] } = data;
  const readable = series.map((line, i) => (line.shape === undefined ? pointProblems(line, ['series', i], wrong) : shapeProblems(line, ['series', i], wrong))).every((fine) => fine);

  const shape = series.findIndex((line) => line.shape !== undefined);
  const measured = series.find((line) => line.shape === undefined && line.points !== undefined);
  if (shape >= 0 && measured !== undefined) wrong(['series', shape, 'shape'], `"${series[shape]!.id}" is a shape and "${measured.id}" has points; what is measured and what is made up do not go into one chart, so draw them in two`);
  if (shape >= 0) illustrationProblems(data, wrong);

  if (!readable) return;
  const all = [...series.map((line) => ({ id: line.id, reach: reachOf(line) })), ...limits.map(({ id, value }) => ({ id, reach: [value, value] as const }))];
  const [lowest, highest] = [all.reduce((a, b) => (b.reach[0] < a.reach[0] ? b : a)), all.reduce((a, b) => (b.reach[1] > a.reach[1] ? b : a))];
  // Away from the line, so that what is asked for is enough.
  const [low, high] = [Math.floor(lowest.reach[0] * 1000 + 1e-6) / 1000, Math.ceil(highest.reach[1] * 1000 - 1e-6) / 1000];
  if (data.min !== undefined && data.min > lowest.reach[0]) wrong(['min'], `"${lowest.id}" goes down to ${low}, below the start of the scale; make "min" at most ${low}, or leave it out`);
  if (data.max !== undefined && data.max < highest.reach[1]) wrong(['max'], `"${highest.id}" goes up to ${high}, past the end of the scale; make "max" at least ${high}, or leave it out`);
}

/** What is wrong with a line through points. Gives whether it can be drawn. */
function pointProblems(line: Line, path: (string | number)[], wrong: Wrong): boolean {
  const { id, points } = line;
  for (const field of LINE_FIELDS) if (field !== 'points' && line[field] !== undefined) wrong([...path, field], points === undefined ? `"${field}" belongs to a "shape"; say which: ${SHAPE_NAMES.join(', ')}` : `"${field}" belongs to a "shape", and "${id}" has points; leave it out`);
  if (points === undefined) {
    wrong(path, `"${id}" has nothing to draw; give it its "points", or a "shape" (${SHAPE_NAMES.join(', ')}) if it is only an illustration`);
    return false;
  }
  const versions = byVersion<Point[]>(points);
  if (versions.length === 0) return false;
  const problem = pointsProblem(id, versions);
  if (problem !== undefined) wrong([...path, 'points'], problem);
  return problem === undefined;
}

function pointsProblem(id: string, versions: [version: string | undefined, points: Point[]][]): string | undefined {
  for (const [version, points] of versions) {
    if (points.length < 2) return `"${id}" needs at least two points${inVersion(version)}`;
    const back = points.findIndex(([x], i) => i > 0 && x <= points[i - 1]![0]);
    if (back > 0) return `"${id}" goes from x = ${points[back - 1]![0]} to ${points[back]![0]}${inVersion(version)}; write its points from left to right, one for each x`;
  }
  const [first, points] = versions[0]!;
  for (const [version, others] of versions.slice(1)) {
    const same = 'a line can only move between points with the same x values';
    if (others.length !== points.length) return `"${id}" has ${others.length} points in the Version "${version}" and ${points.length} in "${first}"; ${same}`;
    const at = others.findIndex(([x], i) => x !== points[i]![0]);
    if (at >= 0) return `"${id}" has other x values in the Version "${version}" than in "${first}" (${others[at]![0]} instead of ${points[at]![0]}); ${same}`;
  }
  return undefined;
}

/** What is wrong with a line that is a shape. Gives whether it can be drawn. */
function shapeProblems(line: Line, path: (string | number)[], wrong: Wrong): boolean {
  const { id } = line;
  const shape = line.shape!;
  let fine = true;
  const say: Wrong = (at, message) => {
    fine = false;
    wrong(at, message);
  };
  if (line.points !== undefined) say([...path, 'shape'], `"${id}" has "points" and a "shape"; a line is one or the other`);
  const own = numbersOf(shape);
  for (const field of LINE_FIELDS) {
    if (field === 'points' || field === 'shape' || line[field] === undefined) continue;
    if (!own.includes(field)) {
      say([...path, field], `a ${shape} has no "${field}"; its numbers are ${own.map((name) => `"${name}"`).join(', ').replace(/, ([^,]*)$/, ' and $1')}`);
      continue;
    }
    const { least, most } = (SHAPES[shape] as Partial<Record<ShapeNumber, { least: number; most: number }>>)[field]!;
    const off = byVersion<number>(line[field]).find(([, one]) => one < least || one > most);
    if (off !== undefined) say([...path, field], `the ${field} of "${id}" is ${off[1]}${inVersion(off[0])}; it ${most === Infinity ? `is ${least} or more` : `goes from ${least} to ${most}`}`);
  }
  if (shape === 'wave' || !fine) return fine;
  const [from, to] = [shapeNumber(line, 'from'), shapeNumber(line, 'to')];
  const versions = versionNames([from, to]);
  for (const version of versions.length > 0 ? versions : [undefined]) {
    const [start, end] = [from, to].map((value) => valueIn(value!, version));
    // What lacks a Version is reported by the names of the Versions.
    if (start === undefined || end === undefined) return false;
    if (shape === 'fall' ? end > start : end < start) say([...path, 'shape'], `"${id}" goes ${end > start ? 'up' : 'down'} from ${start} to ${end}${inVersion(version)}; use shape: ${shape === 'fall' ? 'rise' : 'fall'}`);
  }
  return fine;
}

/** A short name that ends in a number, such as "p99", "Q3" or "v2", which says no amount. */
const NAME = /(?<![\p{L}\p{N}])\p{L}{1,3}[0-9]{1,2}(?![\p{L}\p{N}])/gu;
/** A number in any writing, such as "16", "½" or "٣". */
const NUMBER = /\p{N}/u;

/** A made-up curve must not pass as measured, so nothing on the chart is a number: not on its axes, at its limits or in what is written there. */
function illustrationProblems(data: Drawn, wrong: Wrong): void {
  const because = 'a chart with shapes is an illustration and carries no numbers';
  for (const field of ['prefix', 'suffix', 'decimals'] as const) if (data[field] !== undefined) wrong([field], `${because}; leave "${field}" out`);
  const inWords = (path: (string | number)[], text: string | undefined) => {
    if (text !== undefined && NUMBER.test(text.replace(NAME, ''))) wrong(path, `${because}; say "${text}" in words`);
  };
  for (const field of ['title', 'x', 'y'] as const) inWords([field], data[field]);
  for (const field of ['series', 'limits'] as const) data[field]?.forEach(({ label }, i) => inWords([field, i, 'label'], label));
}
