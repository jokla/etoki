// The four drawings in the order of the page, and the first version, read from its own SVG files.
import { readFileSync } from 'node:fs';
import wide from './drawings/wide.mjs';
import window from './drawings/window.mjs';
import round from './drawings/round.mjs';
import tail from './drawings/tail.mjs';
import { iconSvg, smallSvg, wordSvg } from './draw.mjs';
export const drawings = [window, round, wide, tail];
const first = (file) => { const text = readFileSync(new URL(`../../svg/sensui-${file}.svg`, import.meta.url), 'utf8').trim(); return (ink, accent, size = '') => text.replace('#0b5876', ink).replace('#e23f6a', accent).replace('>', `${size}>`); };
export const views = [
  ...drawings.map((d) => ({ ...d, icon: (...a) => iconSvg(d, ...a), tiny: (...a) => smallSvg(d, ...a), word: (...a) => wordSvg(d, ...a) })),
  { name: 'First', what: 'The version you chose, unchanged, to compare with.', gains: 'You know it and chose it.', loses: 'It can be read as a fish with its eye far forward, the stem of the i is hidden, and the gap between T and O looks too wide.', icon: first('icon'), word: first('word') },
];
