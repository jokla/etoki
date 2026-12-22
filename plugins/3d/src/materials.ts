/** The materials a Model can give a Part. What each looks like is in src/draw/materials.ts. */
import { closest, z } from 'etoki';

export const MATERIALS = ['white-plastic', 'black-plastic', 'brushed-aluminium', 'steel', 'brass', 'copper', 'rubber', 'circuit-board', 'glass', 'lens', 'screen', 'image-sensor', 'glow'] as const;
export type MaterialName = (typeof MATERIALS)[number];

export const isMaterial = (name: string): name is MaterialName => (MATERIALS as readonly string[]).includes(name);

export const MaterialSchema = z.enum(MATERIALS, {
  error: ({ input }) => {
    const near = typeof input === 'string' ? closest(input, MATERIALS) : undefined;
    return `unknown material ${JSON.stringify(input)}${near !== undefined ? `; did you mean "${near}"?` : ` (materials: ${MATERIALS.join(', ')})`}`;
  },
});
