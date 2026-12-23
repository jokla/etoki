// The logo as SVG markup: closed (`icon`) and open (`word`). `node svg.mjs` writes the files in ../svg.
import { writeFileSync } from 'node:fs';
import { letters, hull, O, ball, row, colours as c } from './shapes.mjs';
import { icon } from './icon.mjs';
const n = (v) => String(+v.toFixed(3));

/** The word as it stands when open: [width, height, markup]. */
export const word = (ink, accent) => {
  const left = row.E.x - 13.5, X = (k) => n(row[k].x - left), Y = (k) => n(18 - row[k].up);
  const put = Object.keys(letters).map((k) => `<path transform="translate(${X(k)} ${Y(k)})" d="${letters[k]}"/>`).join('');
  return [row.i.x + 5 - left, 36, `<g fill="${ink}">${put}<path fill-rule="evenodd" transform="translate(${X('O')} ${Y('O')}) scale(${n(hull.asLetter / hull.r)})" d="${O}"/></g><circle fill="${accent}" cx="${X('ball')}" cy="${Y('ball')}" r="${ball}"/>`];
};
const file = (name, box, m) => writeFileSync(new URL(`../svg/${name}.svg`, import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${m}</svg>\n`);
for (const [name, ink, accent] of [['', c.ink, c.accent], ['-night', c.night, c.nightAccent], ['-mono', '#000', '#000']]) {
  file(`sensui-icon${name}`, '0 0 100 100', icon(ink, accent));
  const [w, h, m] = word(ink, accent); file(`sensui-word${name}`, `-4 -4 ${n(w + 8)} ${h + 8}`, m);
}
