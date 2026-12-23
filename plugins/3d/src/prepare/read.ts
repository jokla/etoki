import { readFileSync } from 'node:fs';
import type { Document } from '@gltf-transform/core';
import { isCad, isCode, type AssemblyFile } from '../model.ts';
import { readCode } from './code.ts';
import { readGlb, readShapes, type Shape } from './shapes.ts';
import { IN_PLACE, type PartPose } from '../pose.ts';
import { STOOD_UP, standUp } from './size.ts';
import { readStep } from './step.ts';

/** The author's file as a document and its shapes, stood up the right way: what preparing and the Part sheet both start from. `stood` is the matrix that did that. `source` is the one the Plugin was given. */
export async function readAssemblyFile(model: AssemblyFile, source: (path: string) => string): Promise<{ document: Document; shapes: Shape[]; stood: PartPose }> {
  const path = source(model.file);
  const detail = model.detail ?? 'medium';
  const document = isCode(model.file) ? await readCode(path, model.file, source, detail) : isCad(model.file) ? await readStep(readFileSync(path), model.file, detail) : await readGlb(readFileSync(path), model.file);
  const shapes = await readShapes(document, model.file);
  const lies = (model.up ?? (isCad(model.file) ? 'z' : 'y')) === 'z';
  if (lies) standUp(shapes);
  return { document, shapes, stood: lies ? STOOD_UP : IN_PLACE };
}
