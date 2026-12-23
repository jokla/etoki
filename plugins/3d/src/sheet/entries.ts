/** What the Part sheet numbers: each Part of the Model and each group of shapes nobody claimed, with its size and triangles. */
import type { AssemblyFile, PreparedAssembly } from '../model.ts';
import { everyPart } from '../prepare/parts.ts';
import type { Shape } from '../prepare/shapes.ts';
import { boxOf } from '../prepare/size.ts';
import { countTriangles } from '../prepare/triangles.ts';

export interface SheetEntry {
  /** The number on the picture and in the list. */
  number: number;
  /** A Part's id, or what Cues could call the group: its id when it is a whole outermost name, else its path. */
  name: string;
  /** How a Part is called on screen. */
  label: string;
  kind: 'part' | 'unclaimed';
  /** `keep: none`: in no output. */
  leftOut: boolean;
  /** Width, height and depth (x, y, z) in the file's units. */
  size: [number, number, number];
  triangles: number;
  /** The shapes' paths in the file, as `from` names them, each once. */
  paths: string[];
  shapes: Shape[];
}

/** The most entries that splitting one big group into its inner names may reach. */
const MOST_SPLIT = 80;
/** A file with fewer unclaimed groups than this is looked at one level deeper. */
const ENOUGH = 8;

/** Parts first, in the Model's order, then the unclaimed shapes in the file's order. Throws what groupShapes throws for a wrong pattern. */
export function sheetEntries(shapes: readonly Shape[], model: AssemblyFile): SheetEntry[] {
  const parts = everyPart(shapes, model);
  const claimed = parts.filter((part) => part.claimed);
  const rest = parts.filter((part) => !part.claimed);
  const restShapes = rest.flatMap((part) => part.shapes);

  // Without names to tell them apart, split what the file nests, one level at a time.
  const groupsAt = (depth: number) => {
    const groups = new Map<string, Shape[]>();
    for (const shape of restShapes) {
      const key = shape.path.slice(0, depth).join('/');
      groups.set(key, [...(groups.get(key) ?? []), shape]);
    }
    return groups;
  };
  let depth = 1;
  for (let groups = groupsAt(1); groups.size < ENOUGH; depth++) {
    const deeper = groupsAt(depth + 1);
    if (deeper.size === groups.size || deeper.size > MOST_SPLIT) break;
    groups = deeper;
  }
  const split = depth > 1;
  const ids = new Map(rest.map((part) => [part.label, part]));

  const made: Omit<SheetEntry, 'number' | 'size' | 'triangles' | 'paths'>[] = [
    ...claimed.map((part) => ({ name: part.name, label: part.label, kind: 'part' as const, leftOut: part.leftOut, shapes: part.shapes })),
    ...[...groupsAt(depth)].map(([path, group]) => {
      const own = split ? undefined : ids.get(path);
      return { name: own?.name ?? path, label: path, kind: 'unclaimed' as const, leftOut: own?.leftOut ?? model.keep === 'none', shapes: group };
    }),
  ];
  return made.map((entry, i) => {
    const { min, max } = boxOf(entry.shapes);
    return {
      ...entry,
      number: i + 1,
      size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
      triangles: countTriangles(entry.shapes),
      paths: [...new Set(entry.shapes.map((shape) => shape.path.join('/')))],
    };
  });
}

/** Three significant digits, without an exponent: 0.00123, 12.4, 1230. */
export function figure(value: number): string {
  if (value === 0) return '0';
  const digits = Math.max(0, 2 - Math.floor(Math.log10(Math.abs(value))));
  return value.toFixed(Math.min(digits, 8)).replace(/\.?0+$/, (zeros) => (zeros.includes('.') ? '' : zeros));
}

/** How many shape names a list gives per entry. */
const SHAPES_LISTED = 12;

/** The list that goes with the picture, as a Markdown table followed by the shapes inside each entry. `unit` is what the file's lengths are in. */
export function sheetText(entries: readonly SheetEntry[], unit: string): string {
  const lines = [`| # | Name | Kind | Size (width × height × depth, ${unit}) | Triangles |`, '| --- | --- | --- | --- | --- |'];
  for (const entry of entries) {
    const kind = (entry.kind === 'part' ? 'Part' : 'unclaimed') + (entry.leftOut ? ', left out (keep: none)' : '');
    const name = entry.kind === 'part' && entry.label !== entry.name ? `${entry.name} (${entry.label})` : entry.name;
    lines.push(`| ${entry.number} | ${name} | ${kind} | ${entry.size.map(figure).join(' × ')} ${unit} | ${entry.triangles} |`);
  }
  lines.push('', 'Shapes inside the entries, as `from` names them (an entry that is one shape of its own name is left out):');
  for (const entry of entries.filter((e) => e.paths.length !== 1 || e.paths[0] !== e.name)) {
    const shown = entry.paths.slice(0, SHAPES_LISTED).join(', ');
    lines.push(`- ${entry.number}: ${shown}${entry.paths.length > SHAPES_LISTED ? `, and ${entry.paths.length - SHAPES_LISTED} more` : ''}`);
  }
  return lines.join('\n');
}

/** The Movements that the file carries, by the ids that Cues name, each with its length or why it cannot be played. */
export function movementsText(movements: NonNullable<PreparedAssembly['movements']>): string {
  const lines = Object.entries(movements).map(([id, movement]) => `- ${id}: ${'problem' in movement ? `cannot be played: ${movement.problem}` : `${Math.round(movement.length * 100) / 100} s`}`);
  return ['Movements in the file, for the Cue "play" on the Assembly:', ...lines].join('\n');
}
