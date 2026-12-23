/** An icon: the lines of a small drawing on a 24 by 24 grid, drawn 2 wide. */
import { pathPoints } from '../display/path.ts';
import { lengthOf, type Point } from './shapes.ts';

/** Side of the grid that icons are drawn on, and the width of their lines. */
export const GRID = 24;
export const LINE_WIDTH = 2;

/** Icons by the names a Script gives them, each as its paths' `d`: what travels in the Scene. */
export type Icons = Readonly<Record<string, readonly string[]>>;

export interface IconPath {
  d: string;
  /** Whether it goes round an area, which can be filled. */
  closed: boolean;
  /** Its lines as points, for drawing them by hand. */
  points: readonly (readonly Point[])[];
}

export interface Icon {
  name: string;
  paths: readonly IconPath[];
}

const read = new WeakMap<readonly string[], Icon>();

/** The icon of a name; undefined where there is none, so that what it stands on is drawn without it. */
export function iconOf(icons: Icons | undefined, name: string | undefined): Icon | undefined {
  const paths = name === undefined ? undefined : icons?.[name];
  if (paths === undefined) return undefined;
  let icon = read.get(paths);
  if (icon === undefined) read.set(paths, (icon = { name: name!, paths: paths.map((d) => ({ d, closed: goesRound(d), points: pathPoints(d) as readonly (readonly Point[])[] })) }));
  return icon;
}

/** Closed, or ending where it began: many icons leave the last line out. */
function goesRound(d: string): boolean {
  if (/z\s*$/i.test(d)) return true;
  const points = pathPoints(d)[0] ?? [];
  const [first, last] = [points[0], points.at(-1)];
  return first !== undefined && last !== undefined && lengthOf(points) > 4 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1.6;
}
