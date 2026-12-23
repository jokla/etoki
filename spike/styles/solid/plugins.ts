/** Spike: stands in for src/picture/plugins.ts. An Assembly is drawn by the styled painter, or as today when it is to keep its original look. */
import { openAssembly } from '../../../plugins/3d/src/draw/painter.ts';
import type { OpenPainter } from '../../../src/picture/painter.ts';
import { openStyled } from './painter.ts';

const open: OpenPainter = (data, openFile, changed) => ('solid' in data ? openStyled(data, openFile, changed) : openAssembly(data, openFile, changed));
export const pluginPainters = (): [string, OpenPainter][] => [['3d/assembly', open]];
