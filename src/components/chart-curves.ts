/** Where the lines of a chart go: through measured points, or along a named shape, in any of their Versions and between them. */
import { numbersOf, shapeAt, SHAPES, type ShapeName, type ShapeNumber } from './chart-shapes.ts';
import { between, everyVersion, numberAt, versionNames, type Change, type Versioned } from './versions.ts';

/** A place on a chart: x, then y. */
export type Point = readonly [x: number, y: number];

export interface Curve extends Partial<Record<ShapeNumber, Versioned<number> | undefined>> {
  id: string;
  points?: Versioned<Point[]> | undefined;
  shape?: ShapeName | undefined;
}

/** How many steps a shape is drawn in: fine enough for its bends to look round across a whole stage. */
const STEPS = 480;

/** What Cues change about a line, by the field it is written in: its points, or the numbers of its shape. */
export const valuesIn = (line: Curve): { field: 'points' | ShapeNumber; value: Versioned<unknown> }[] =>
  (['points', ...(line.shape === undefined ? [] : numbersOf(line.shape))] as const).flatMap((field) => (line[field] === undefined ? [] : [{ field, value: line[field] }]));

/** Where a line goes at one moment of its change, from left to right. A shape runs from 0 to 1. Its numbers move, not its points, so it stays such a shape on the way. */
export function courseOf(line: Curve, change: Change): Point[] {
  if (line.shape === undefined) {
    // Its Versions have the same x values, so its points only go up and down.
    return between(line.points!, change, (from, to, progress) => from.map(([x, y], i): Point => [x, y + (to[i]![1] - y) * progress]));
  }
  const height = shapeOf(line, line.shape, change);
  return Array.from({ length: STEPS + 1 }, (_, i): Point => [i / STEPS, height(i / STEPS)]);
}

/** The number a shape has at one moment, which is the usual one where nothing is said. */
export const shapeNumber = (line: Curve, name: ShapeNumber): Versioned<number> => line[name] ?? (SHAPES[line.shape!] as Record<string, { usual: number }>)[name]!.usual;

function shapeOf(line: Curve, shape: ShapeName, change: Change): (along: number) => number {
  const numbers = Object.fromEntries(numbersOf(shape).map((name) => [name, numberAt(shapeNumber(line, name), { ...change, grown: 1 })]));
  return shapeAt(shape, numbers, line.id);
}

/** How high a line ends at one moment of its change. */
export const endOf = (line: Curve, change: Change): number => (line.shape === undefined ? courseOf(line, change).at(-1)![1] : shapeOf(line, line.shape, change)(1));

/** The part of a line up to `end`. */
export function upTo(course: readonly Point[], end: number): Point[] {
  const after = course.findIndex(([x]) => x > end);
  if (after < 0) return [...course];
  if (after === 0) return [];
  const [[x0, y0], [x1, y1]] = [course[after - 1]!, course[after]!];
  return [...course.slice(0, after), [end, y0 + ((y1 - y0) * (end - x0)) / (x1 - x0)]];
}

/** Whether a line is the same in two Versions. */
export const sameIn = (line: Curve, a: string | undefined, b: string | undefined): boolean =>
  a === b || valuesIn(line).every(({ value }) => JSON.stringify(between(value, settledIn(a), (one) => one)) === JSON.stringify(between(value, settledIn(b), (one) => one)));

/** A change that is over, in this Version. */
export const settledIn = (version: string | undefined): Change => ({ from: version, to: version, progress: 1, passed: 1, during: [0, 0], grown: 1, away: 0 });

/** Moments of a change between two Versions at which a shape is measured. */
const MOMENTS = Array.from({ length: 11 }, (_, i) => i / 10);

/** How far down and up a line ever goes: in all Versions, and on the way from any to any other. */
export function reachOf(line: Curve): [low: number, high: number] {
  const versions = versionNames(valuesIn(line).map(({ value }) => value));
  const heights =
    line.shape === undefined
      ? everyVersion(line.points!).flatMap((points) => points.map(([, y]) => y))
      : (versions.length === 0 ? [settledIn(undefined)] : versions.flatMap((from, i) => versions.slice(i).flatMap((to) => (from === to ? [settledIn(from)] : MOMENTS.map((progress): Change => ({ ...settledIn(to), from, progress })))))).flatMap((change) => courseOf(line, change).map(([, y]) => y));
  return heights.reduce(([low, high], y) => [Math.min(low, y), Math.max(high, y)], [Infinity, -Infinity]);
}
