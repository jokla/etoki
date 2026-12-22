/** Writes the small STEP files the 3D tests use, with occt-wasm: the way a CAD tool saves an assembly. */
import createModule from 'occt-wasm/dist/occt-wasm.js';
import { OcctKernel, type LabelTag } from 'occt-wasm';
import type { Vec3 } from './glb.ts';

/** Placed in its assembly by a quarter turn about z (or none), then moved. Lengths in mm, z up. */
export interface Place {
  name?: string;
  of: StepPart | StepAssembly;
  at?: Vec3;
  quarter?: boolean;
}

/** A solid, with its lowest corner (a box) or the middle of its foot (a cylinder along z) at the origin. */
export interface StepPart {
  name: string;
  /** Red, green, blue, 0..1, as CAD tools mean them: sRGB, not linear as in glTF. */
  colour: Vec3;
  box?: Vec3;
  cylinder?: { radius: number; height: number };
}

export interface StepAssembly {
  name: string;
  /** Stands at the assembly's origin. */
  first: StepPart;
  /** What is placed twice, here or anywhere else in the file, is one product in it, used twice. */
  rest: Place[];
}

export async function stepFile(root: StepAssembly): Promise<Buffer> {
  // OpenCascade reports its progress on the console.
  const kernel = await OcctKernel.init({ createModule: (options) => createModule({ ...options, print: () => {}, printErr: () => {} }) });
  const doc = kernel.createXCAFDocument();
  const products = new Map<StepPart | StepAssembly, LabelTag>();
  const solid = ({ name, colour, box, cylinder }: StepPart) => doc.addShape(box !== undefined ? kernel.makeBox(...box) : kernel.makeCylinder(cylinder!.radius, cylinder!.height), { name, color: colour });
  const product = (of: StepPart | StepAssembly): LabelTag => {
    const known = products.get(of);
    if (known !== undefined) return known;
    const label = solid('first' in of ? of.first : of);
    if ('first' in of) {
      for (const { name, of: placed, at = [0, 0, 0] as Vec3, quarter } of of.rest) {
        const [x, y, z] = at;
        const matrix = quarter === true ? [0, -1, 0, x, 1, 0, 0, y, 0, 0, 1, z] : [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
        doc.addReference(label, product(placed), { ...(name !== undefined ? { name } : {}), matrix });
      }
      doc.setName(label, of.name);
    }
    products.set(of, label);
    return label;
  };
  product(root);
  return Buffer.from(doc.exportSTEP(), 'utf8');
}

const wheel: StepPart = { name: 'wheel', colour: [0, 0, 1], cylinder: { radius: 5, height: 4 } };
const axle: StepAssembly = {
  name: 'axle',
  first: { name: 'rod', colour: [0, 0.5, 0], box: [4, 40, 4] },
  rest: [
    { name: 'wheel-left', of: wheel, at: [2, 2, 4] },
    { name: 'wheel-right', of: wheel, at: [2, 38, 4] },
  ],
};

/** 100 × 40 × 28 mm, z up: a red deck, and two axles on top of it, each a green rod with two blue wheels. The rear one is turned. */
export const TROLLEY: StepAssembly = {
  name: 'Trolley',
  first: { name: 'Gehäuse', colour: [1, 0, 0], box: [100, 40, 20] },
  rest: [
    { name: 'front', of: axle, at: [10, 0, 20] },
    { of: axle, at: [95, 18, 20], quarter: true },
  ],
};
