/** Which shapes make up which Part. */
import { closest } from 'etoki';
import type { AssemblyFile } from '../model.ts';
import type { Shape } from './shapes.ts';

export interface PartShapes {
  /** The Part's id. */
  name: string;
  label: string;
  shapes: Shape[];
}

/**
 * The Parts of the Model in its order, each with the shapes its patterns name; then the shapes
 * nobody claims, grouped by the outermost names in the file, in the file's order, or all in one,
 * "rest", when the Assembly keeps only Shells. Parts that are not kept are gone. Throws an AggregateError with every pattern that is wrong.
 */
export function groupShapes(shapes: readonly Shape[], model: AssemblyFile): PartShapes[] {
  const kept = everyPart(shapes, model).filter((part) => !part.leftOut);
  if (kept.length === 0) throw new Error('every Part is left out (keep: none), so there is nothing to show; give the Parts to show "keep: all"');
  return kept.map(({ name, label, shapes }) => ({ name, label, shapes }));
}

/** A Part as the Model makes it, kept or not. */
export interface EveryPart extends PartShapes {
  /** Named by the Model's `parts`, as against made from what nobody claimed. */
  claimed: boolean;
  /** `keep: none`: it is in no output. */
  leftOut: boolean;
}

/** All Parts in the order of groupShapes, including those that are left out, and which of them the Model claimed. Throws an AggregateError with every pattern that is wrong. */
export function everyPart(shapes: readonly Shape[], { file, parts, keep }: AssemblyFile): EveryPart[] {
  const problems: string[] = [];
  const owner = new Map<Shape, string>();
  const claims = Object.entries(parts).map(([name, { from, label }]) => {
    const found = new Set<Shape>();
    for (const pattern of from) {
      const named = toPattern(pattern);
      const matches = shapes.filter((shape) => named.test(pathOf(shape)));
      if (matches.length === 0) problems.push(`parts.${name}.from: "${pattern}" matches nothing in ${file}${suggestion(pattern, shapes)}`);
      for (const shape of matches) found.add(shape);
    }
    const taken = [...found].filter((shape) => owner.has(shape));
    for (const other of new Set(taken.map((shape) => owner.get(shape)!))) {
      const [first, ...more] = taken.filter((shape) => owner.get(shape) === other);
      problems.push(`parts.${name}.from: "${pathOf(first!)}" ${more.length > 0 ? `and ${more.length} more belong` : 'belongs'} to the Part "${other}" already; a shape can be in one Part only, so narrow the patterns of one of them`);
    }
    for (const shape of found) if (!owner.has(shape)) owner.set(shape, name);
    return { name, label: label ?? name, shapes: [...found] };
  });
  if (problems.length > 0) throw new AggregateError(problems.map((problem) => new Error(problem)));

  const groups = new Map<string, Shape[]>();
  for (const shape of shapes) {
    if (owner.has(shape)) continue;
    // Taken one by one, each inner piece would keep its own Shell, and little would be saved.
    const group = keep === 'shell' ? 'rest' : shape.path[0]!;
    const own = groups.get(group);
    if (own === undefined) groups.set(group, [shape]);
    else own.push(shape);
  }
  const ids = new Set(Object.keys(parts));
  const rest = [...groups].map(([label, shapes]) => ({ name: newId(label, ids), label, shapes }));
  return [
    ...claims.map((part) => ({ ...part, claimed: true, leftOut: (parts[part.name]!.keep ?? keep) === 'none' })),
    ...rest.map((part) => ({ ...part, claimed: false, leftOut: keep === 'none' })),
  ];
}

export const pathOf = (shape: Shape) => shape.path.join('/');

/** How many names a message lists. */
const LISTED = 8;

/** What to write instead of a pattern that matches nothing: the closest name in the file, or else some of its names. */
function suggestion(pattern: string, shapes: readonly Shape[]): string {
  const paths = [...new Set(shapes.flatMap(({ path }) => path.map((_, i) => path.slice(0, i + 1).join('/'))))];
  const names = [...new Set([...shapes.flatMap((shape) => shape.path), ...paths])];
  const near = closest(pattern.toLowerCase(), names.map((name) => name.toLowerCase()));
  if (near !== undefined) return `; did you mean "${names.find((name) => name.toLowerCase() === near)}"?`;
  return ` (it holds: ${paths.slice(0, LISTED).join(', ')}${paths.length > LISTED ? `, and ${paths.length - LISTED} more` : ''})`;
}

/**
 * Finds a pattern's names in a path, wherever they come in it: what lies under a name goes with it.
 * A pattern that begins with "/" only matches at the top of the file, for files that use the same
 * name inside many groups (a "Screw:1" in every servo).
 */
function toPattern(pattern: string): RegExp {
  const top = pattern.startsWith('/');
  const names = (top ? pattern.slice(1) : pattern).split('*').map((text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'));
  return new RegExp(`${top ? '^' : '(^|/)'}${names.join('[^/]*')}(/|$)`);
}

/** An id for a name in the file ("Body_0437" gives "body-0437"), unlike those in `taken`, which it joins. `kind` begins it where the name begins with no letter. */
export function newId(name: string, taken: Set<string>, kind = 'part'): string {
  const plain = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const base = /^[a-z]/.test(plain) ? plain : `${kind}-${plain}`.replace(/-$/, '');
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
}
