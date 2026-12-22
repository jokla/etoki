import { footage } from '../components/footage.ts';
import { openFootage } from './footage.ts';
import type { OpenPainter, Painters } from './painter.ts';

/** The painters of the core Components that draw pictures. Kept apart from the Components, so only pages that draw pictures carry a video decoder. */
export const corePainters: Painters = new Map<string, OpenPainter>([[footage.type, openFootage]]);
