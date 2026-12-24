/**
 * What an Assembly is drawn with before anybody sees it. A browser makes a shader, and brings a
 * picture to the graphics card, the first time that something is drawn with it, and Firefox stops the
 * page for as long as that takes: up to half a second, in the middle of the first moving frames.
 */
import type { AssemblyState } from '../state.ts';
import type { Seen } from './canvas.ts';

/** All Parts there, and all half there, as while the Assembly appears: other shaders draw what can be seen through. */
export const warmStates = (first: AssemblyState): AssemblyState[] =>
  [1, 0.5].map((opacity) => ({ ...first, parts: Object.fromEntries(Object.entries(first.parts).map(([name, part]) => [name, { ...part, clear: 1, look: { ...part.look, opacity, xray: 0 } }])) }));

/** As small as can be: only that it is drawn matters. */
export const WARM: Seen = { whole: { x: 0, y: 0, width: 16, height: 9 }, x: 0, y: 0, width: 16, height: 9 };
