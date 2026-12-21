import { readFileSync } from 'node:fs';
import type { Document } from '@gltf-transform/core';
import { isCad, isCode, type AssemblyFile } from '../model.ts';
import { readCode } from './code.ts';
import { readGlb, readShapes, type Shape } from './shapes.ts';
import { standUp } from './size.ts';
import { readStep } from './step.ts';

/** The author's file as a document and its shapes, stood up the right way: what preparing and the Part sheet both start from. `source` is the one the Plugin was given. */
export async function readAssemblyFile(model: AssemblyFile, source: (path: string) => string): Promise<{ document: Document; shapes: Shape[] }> {
  const path = source(model.file);
  const detail = model.detail ?? 'medium';
  const document = isCode(model.file) ? await readCode(path, model.file, source, detail) : isCad(model.file) ? await readStep(readFileSync(path), model.file, detail) : await readGlb(readFileSync(path), model.file);
  const shapes = await readShapes(document, model.file);
  if ((model.up ?? (isCad(model.file) ? 'z' : 'y')) === 'z') standUp(shapes);
  return { document, shapes };
}
