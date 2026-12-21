import { readFileSync } from 'node:fs';
import { definePrepare } from 'etoki';
import { ASSEMBLY_FILE, type AssemblyFile, type PreparedAssembly } from './src/model.ts';
import { merge } from './src/prepare/merge.ts';
import { checkLooks } from './src/prepare/looks.ts';
import { groupShapes } from './src/prepare/parts.ts';
import { readShapes } from './src/prepare/shapes.ts';
import { boxOf, toUnitSize } from './src/prepare/size.ts';
import { writeGlb } from './src/prepare/write.ts';

/** From the author's file to what the page draws: read its shapes, group them into Parts, and write those merged and compressed. */
export default definePrepare<AssemblyFile>(async ({ model, source }) => {
  const { document, shapes } = await readShapes(readFileSync(source(model.file)), model.file);
  const parts = groupShapes(shapes, model);
  checkLooks(model.views, parts.map(({ name }) => name));
  toUnitSize(parts);
  const pieces = parts.map(({ name, shapes }) => ({ name, pieces: merge(shapes) }));
  const data: PreparedAssembly = {
    file: ASSEMBLY_FILE,
    parts: parts.map(({ name, label, shapes }) => ({
      name,
      label,
      box: boxOf(shapes),
    })),
    views: model.views,
  };
  return { data, files: { [ASSEMBLY_FILE]: await writeGlb(document, pieces) } };
});
