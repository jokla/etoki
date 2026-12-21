/**
 * The types of what a file of Parts written as code may import from the 3D Plugin. Add this file to
 * the files your editor reads (`"include"` in your tsconfig.json), next to the packages `replicad`
 * and `replicad-opencascadejs`.
 */
declare module 'etoki-3d' {
  import type { AnyShape } from 'replicad';

  /** One Part: a solid built with replicad, under a name. */
  export interface CodePart {
    /** Its name in the Assembly, which a Model's `parts` can claim with `from`. A "/" nests it: "board/chip-1" is "chip-1" inside "board". Millimetres, z up. */
    name: string;
    /** For example `makeBox([0, 0, 0], [20, 10, 10])`. */
    shape: AnyShape;
    /** Its own colour as "#rrggbb"; a grey by default. */
    colour?: string;
  }

  /** Marks the function a file default-exports. It returns the Parts, or a promise of them, and runs once for each time the file is prepared. */
  export function defineParts(parts: () => CodePart[] | Promise<CodePart[]>): () => CodePart[] | Promise<CodePart[]>;
}
