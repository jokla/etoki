import { definePrepare } from 'etoki';
import type { Page } from 'playwright';
import { ASSEMBLY_FILE, type AssemblyFile, type PreparedAssembly } from './src/model.ts';
import { largestFlatFace } from './src/prepare/faces.ts';
import { explosion } from './src/prepare/explosion.ts';
import { giveMaterials, refracts, seeThrough } from './src/prepare/materials.ts';
import { merge } from './src/prepare/merge.ts';
import { movementsOf } from './src/prepare/movements.ts';
import { after } from './src/pose.ts';
import { checkLooks } from './src/prepare/looks.ts';
import { groupShapes } from './src/prepare/parts.ts';
import { shareRepeats } from './src/prepare/repeats.ts';
import { readAssemblyFile } from './src/prepare/read.ts';
import { insideShells, keepShells, shellNotes } from './src/prepare/shell.ts';
import { boxOf, toUnitSize } from './src/prepare/size.ts';
import { isFilled, outermostOf, pointsOn, surfaceOf } from './src/prepare/surface.ts';
import { countTriangles } from './src/prepare/triangles.ts';
import { writeGlb } from './src/prepare/write.ts';

/** From the author's file (a GLB, STEP or code that runs here) to what the page draws: read its shapes, group them into Parts, keep only the Shells of those that ask for it, and write those merged and compressed. */
export default definePrepare<AssemblyFile>(async ({ model, source, openPage }) => {
  const { document, shapes, stood } = await readAssemblyFile(model, source);
  const parts = groupShapes(shapes, model);
  checkLooks(model.views, parts.map(({ name }) => name));
  const sized = toUnitSize(parts);
  // Before writing, which clears the document.
  const movements = movementsOf(document, parts, after(sized, stood));
  const turning = new Set(Object.values(movements ?? {}).flatMap((movement) => ('problem' in movement ? [] : Object.entries(movement.parts).flatMap(([name, { turns, axes }]) => (turns !== undefined || axes !== undefined ? [name] : [])))));
  const given = giveMaterials(document, parts, model);
  const shells = new Set(parts.filter(({ name }) => (model.parts[name]?.keep ?? model.keep) === 'shell').map(({ name }) => name));
  // Repeats first, so that a Shell is worked out once for all Parts alike.
  const repeated = shareRepeats(parts.map(({ name, shapes }) => ({ name, pieces: merge(shapes) })));
  let page: Promise<Page> | undefined;
  const onePage = () => (page ??= openPage());
  const { parts: placed, reports } = await keepShells(repeated, shells, seeThrough, onePage);
  const boxes = parts.map(({ shapes }) => boxOf(shapes));
  const inside = shells.size === 0 ? new Map<string, string>() : await insideShells(await onePage(), placed, boxes, shells, seeThrough);
  // A Shell cannot be opened, so it stays where it is unless the Model says otherwise; then it moves as one piece.
  const { openings, steps } = explosion(parts.map(({ name }, i) => ({ box: boxes[i]!, explode: model.parts[name]?.explode ?? (shells.has(name) ? false : undefined) })));
  const data: PreparedAssembly = {
    file: ASSEMBLY_FILE,
    ...(model.look !== undefined ? { look: model.look } : {}),
    ...(model.perspective === false ? { perspective: false as const } : {}),
    parts: parts.map((part, i) => ({
      name: part.name,
      label: part.label,
      ...(model.parts[part.name]?.tone !== undefined ? { tone: model.parts[part.name]!.tone! } : {}),
      box: boxes[i]!,
      surface: surfaceOf(part.shapes),
      ...(turning.has(part.name) ? { outermost: outermostOf(part.shapes) } : {}),
      points: pointsOn(part.shapes),
      ...(isFilled(part.shapes) ? { filled: true as const } : {}),
      ...(model.parts[part.name]?.material === 'glow' ? { glows: true as const } : {}),
      ...(refracts(part, model) ? { refracts: true as const } : {}),
      ...(shells.has(part.name) ? { shell: true as const } : {}),
      ...(inside.has(part.name) ? { inside: inside.get(part.name)! } : {}),
      triangles: countTriangles(placed[i]!.pieces),
      open: openings[i]!,
      face: largestFlatFace(part.shapes),
    })),
    views: model.views,
    steps,
    ...(movements !== undefined ? { movements } : {}),
  };
  return { data, files: { [ASSEMBLY_FILE]: await writeGlb(document, placed, given) }, ...shellNotes(repeated, placed, reports) };
});
