import { definePainters } from 'etoki';
import { openAssembly } from './src/draw/painter.ts';

export default definePainters({ assembly: openAssembly });
