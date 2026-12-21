/**
 * Reading STEP files, the format CAD tools exchange, with occt-wasm: from exact surfaces to
 * triangles, with the file's names, nesting and colours. From here on it is a glTF document like any other.
 *
 * occt-wasm is an optional install, because it is large and its CAD kernel is LGPL-2.1. It is only
 * ever imported here, in Node, so nothing of it can reach the page.
 */
import type { Document } from '@gltf-transform/core';
import type { OcctKernel, XCAFDocument } from 'occt-wasm';
import type { Detail } from '../model.ts';
import { readGlb } from './shapes.ts';

/**
 * How far the triangles may be from the surface they stand for: `distance` as a share of the
 * Assembly's longest side, and `angle` in radians between neighbours, which keeps small round shapes round.
 */
const DETAIL: Record<Detail, { distance: number; angle: number }> = {
  low: { distance: 0.004, angle: 0.6 },
  medium: { distance: 0.001, angle: 0.3 },
  high: { distance: 0.00025, angle: 0.15 },
};

/** What to install: the major version this was written for. */
const PACKAGE = 'occt-wasm@5';

/** A STEP file as a glTF document. `name` is how messages show the file. */
export async function readStep(step: Uint8Array, name: string, detail: Detail): Promise<Document> {
  const kernel = await openKernel(name);
  let doc: XCAFDocument;
  try {
    doc = kernel.importXCAFFromSTEP(decode(step));
  } catch {
    throw new Error(`${name}: it cannot be read as a STEP file; export it again as STEP AP214 or AP242`);
  }
  const { distance, angle } = DETAIL[detail];
  const triangles = { linearDeflection: distance * sizeOf(kernel, doc) || distance, angularDeflection: angle };
  const document = await readGlb(doc.exportGLTF(triangles), name);
  const nodes = document.getRoot().listNodes();
  if (nodes.some((node) => isFiller(node.getName()))) {
    // The triangles are there already, so this only writes the file once more, with the products' names.
    const products = (await readGlb(doc.exportGLTF({ ...triangles, nodeNameFormat: 'product' }), name)).getRoot().listNodes();
    nodes.forEach((node, i) => {
      if (isFiller(node.getName())) node.setName(isFiller(products[i]!.getName()) ? '' : products[i]!.getName());
    });
  }
  doc.close();
  return document;
}

async function openKernel(name: string): Promise<OcctKernel> {
  try {
    const { OcctKernel } = await import('occt-wasm');
    const { default: createModule } = await import('occt-wasm/dist/occt-wasm.js');
    // It writes its own log to the console; what matters comes as an error.
    return await OcctKernel.init({ createModule: (options) => createModule({ ...options, print: () => {}, printErr: () => {} }) });
  } catch (error) {
    if ((error as { code?: string }).code !== 'ERR_MODULE_NOT_FOUND' || !/occt-wasm/.test((error as Error).message)) throw error;
    throw new Error(`${name}: reading a STEP file needs occt-wasm, which is not installed; run "npm install ${PACKAGE}" where the 3D Plugin is installed, or export the product as GLB`);
  }
}

/** Text as it is in the file: UTF-8, or else one byte per letter, as older tools write. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('latin1').decode(bytes);
  }
}

/** About the longest side of everything in the file, in its document's unit. */
function sizeOf(kernel: OcctKernel, doc: XCAFDocument): number {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const root of doc.getRoots()) {
    const { shapeHandle } = doc.getLabelInfo(root);
    if (shapeHandle === null) continue;
    const { xmin, ymin, zmin, xmax, ymax, zmax } = kernel.getBoundingBox(shapeHandle, { precise: false });
    [xmin, ymin, zmin].forEach((x, i) => (min[i] = Math.min(min[i]!, x)));
    [xmax, ymax, zmax].forEach((x, i) => (max[i] = Math.max(max[i]!, x)));
    kernel.release(shapeHandle);
  }
  return Math.max(0, ...max.map((high, i) => high - min[i]!));
}

/** Whether a placed product has no name of its own, only what a CAD tool or OpenCascade writes in its place: a number, or a reference. */
function isFiller(name: string): boolean {
  return /^(\d*|NAUO\d+|(=>)?\[[\d:]+\])$/.test(name);
}
