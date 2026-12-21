/** The `3d/assembly` Model: as an author writes it, and as Components get it once prepared. */
import { z } from 'etoki';

export const AssemblyModel = z
  .object({
    file: z
      .string()
      .regex(/\.glb$/i, 'expected a .glb file, relative to the Model file; export the product as binary glTF (GLB)')
      .describe('The product, a GLB file relative to the Model file'),
  })
  .strict();

/** The Model as written. */
export type AssemblyFile = z.infer<typeof AssemblyModel>;

export type Vec3 = [number, number, number];

/** A box along the axes of the Assembly. */
export interface Box3 {
  min: Vec3;
  max: Vec3;
}

export interface PreparedPart {
  name: string;
  /** Where the Part is while the Assembly is closed. */
  box: Box3;
}

/**
 * The Model once prepared: plain data, the same in Node and in the page. Lengths are in
 * Assembly units: its longest side is 1 and its centre the origin, whatever the file's units. Y is up.
 */
export interface PreparedAssembly {
  /** The prepared GLB. Its scene has one node per Part, under the Part's name. */
  file: string;
  parts: PreparedPart[];
}

/** What the prepared GLB is called. */
export const ASSEMBLY_FILE = 'assembly.glb';
