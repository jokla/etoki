/** The materials, by the shipped Style each belongs to. */
import type { StyleName } from '../look.ts';
import { aurora } from './aurora.ts';
import { blueprint } from './blueprint.ts';
import { diorama } from './diorama.ts';
import type { Material } from './material.ts';
import { overprint } from './overprint.ts';
import { papercut } from './papercut.ts';
import { plain } from './plain.ts';
import { sketch } from './sketch.ts';
import { transit } from './transit.ts';
import { watercolour } from './watercolour.ts';

export const MATERIALS: Record<StyleName, Material> = { plain, sketch, diorama, overprint, aurora, papercut, transit, watercolour, blueprint };
