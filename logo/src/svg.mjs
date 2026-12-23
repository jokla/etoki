// The logo as SVG markup: the icon closed (icon.mjs), the small icon for 16 px, and the word.
import { letters, hull, O, ball, row, small, colours as c } from './shapes.mjs';
import { icon } from './icon.mjs';
const n = (v) => String(+v.toFixed(3));

/** The icon for 16 px. */
const smallIcon = (ink, accent) => `<g fill="${ink}"><path fill-rule="evenodd" d="${small.O}"/>${['T', 'K', 'E'].map((k) => `<path d="${small[k]}"/>`).join('')}</g><circle fill="${accent}" cx="${small.ball[0]}" cy="${small.ball[1]}" r="${small.ball[2]}"/>`;

/** The word as it stands when open: [width, height, markup]. */
const word = (ink, accent) => {
  const left = row.E.x - 13.5, X = (k) => n(row[k].x - left), Y = (k) => n(18 - row[k].up);
  const put = Object.keys(letters).map((k) => `<path transform="translate(${X(k)} ${Y(k)})" d="${letters[k]}"/>`).join('');
  return [row.ball.x + ball - left, 36, `<g fill="${ink}">${put}<path fill-rule="evenodd" transform="translate(${X('O')} ${Y('O')}) scale(${n(hull.asLetter / hull.r)})" d="${O}"/></g><circle fill="${accent}" cx="${X('ball')}" cy="${Y('ball')}" r="${ball}"/>`];
};

const svg = (box, markup) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${markup}</svg>`;

/** Every SVG file of the logo, by name. */
export const files = Object.fromEntries([['', c.ink, c.accent], ['-dark', c.night, c.nightAccent], ['-mono', '#000', '#000']].flatMap(([look, ink, accent]) => {
  const [w, h, m] = word(ink, accent);
  return [
    [`icon${look}.svg`, svg('0 0 100 100', icon(ink, accent))],
    [`icon-16px${look}.svg`, svg('0 0 16 16', smallIcon(ink, accent))],
    [`word${look}.svg`, svg(`-4 -4 ${n(w + 8)} ${h + 8}`, m)],
  ];
}));

/** The icon of a browser tab: the small icon, in the colours for dark where the browser is dark. */
export const favicon = svg('0 0 16 16', `<style>.i{fill:${c.ink}}.b{fill:${c.accent}}@media(prefers-color-scheme:dark){.i{fill:${c.night}}.b{fill:${c.nightAccent}}}</style>${smallIcon('', '').replace('fill=""', 'class="i"').replace('fill=""', 'class="b"')}`);
