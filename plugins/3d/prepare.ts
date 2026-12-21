import { definePrepare } from 'etoki';
import { ASSEMBLY_FILE, type AssemblyFile, type PreparedAssembly } from './src/model.ts';
import { largestFlatFace } from './src/prepare/faces.ts';
import { explosion } from './src/prepare/explosion.ts';
import { giveMaterials, refracts } from './src/prepare/materials.ts';
import { merge } from './src/prepare/merge.ts';
import { checkLooks } from './src/prepare/looks.ts';
import { groupShapes } from './src/prepare/parts.ts';
import { shareRepeats } from './src/prepare/repeats.ts';
import { readAssemblyFile } from './src/prepare/read.ts';
import { boxOf, toUnitSize } from './src/prepare/size.ts';
import { writeGlb } from './src/prepare/write.ts';

/** From the author's file (a GLB, STEP or code that runs here) to what the page draws: read its shapes, group them into Parts, and write those merged and compressed. */
export default definePrepare<AssemblyFile>(async ({ model, source }) => {
  const { document, shapes } = await readAssemblyFile(model, source);
  const parts = groupShapes(shapes, model);
  checkLooks(model.views, parts.map(({ name }) => name));
  toUnitSize(parts);
  const given = giveMaterials(document, parts, model);
  const placed = shareRepeats(parts.map(({ name, shapes }) => ({ name, pieces: merge(shapes) })));
  const boxes = parts.map(({ shapes }) => boxOf(shapes));
  const { openings, steps } = explosion(parts.map(({ name }, i) => ({ box: boxes[i]!, explode: model.parts[name]?.explode })));
  const data: PreparedAssembly = {
    file: ASSEMBLY_FILE,
    parts: parts.map((part, i) => ({
      name: part.name,
      label: part.label,
      box: boxes[i]!,
      ...(refracts(part, model) ? { refracts: true as const } : {}),
      open: openings[i]!,
      face: largestFlatFace(part.shapes),
    })),
    views: model.views,
    steps,
  };
  return { data, files: { [ASSEMBLY_FILE]: await writeGlb(document, placed, given) } };
});
