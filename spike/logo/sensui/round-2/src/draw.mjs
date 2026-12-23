// The icon, the word and the 16 px drawing as SVG markup, from the outlines of one drawing (see drawings/).
const n = (v) => String(+v.toFixed(3)), ORDER = [...'ETOKi'];
const place = ([x, y, turn = 0, size = 1]) => `translate(${n(x)} ${n(y)})${turn ? ` rotate(${turn})` : ''}${size === 1 ? '' : ` scale(${n(size)})`}`;
const letter = (d, k, at) => `<path data-letter="${k}"${k === 'O' ? ' fill-rule="evenodd"' : ''} transform="${place(at)}" d="${d.letters[k]}"/>`;
const dot = (accent, [x, y, r]) => `<circle fill="${accent}" cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;

/** Closed: the submarine, 100 x 100. */
export const icon = (d, ink, accent) => `<g fill="${ink}">${ORDER.map((k) => letter(d, k, d.closed[k])).join('')}</g>${dot(accent, d.closed.ball)}`;
/** Open: the same letters in a row, 36 high: [width, height above and below, markup]. */
export const word = (d, ink, accent) => {
  const { wide, gaps, O, stem, ball } = d.word, at = {}; let x = 0;
  ORDER.forEach((k, i) => { at[k] = [x + wide[k] / 2, 18]; x += wide[k] + (gaps[i] ?? 0); });
  at.O = [at.O[0], 18, ...O]; at.i[1] = 36 - stem / 2;
  const top = Math.min(0, ball.y - ball.r);
  return [x, top, `<g fill="${ink}">${ORDER.map((k) => letter(d, k, at[k])).join('')}</g>${dot(accent, [at.i[0], ball.y, ball.r])}`];
};
/** For 16 px: an outline of its own on a grid of 16 x 16. */
export const small = (d, ink, accent) => `<g fill="${ink}" fill-rule="evenodd">${d.small.ink.map((p) => `<path d="${p}"/>`).join('')}</g>${dot(accent, d.small.ball)}`;
export const svg = (box, markup, size = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"${size}>${markup}</svg>`;
export const iconSvg = (d, ink, accent, size) => svg('0 0 100 100', icon(d, ink, accent), size);
export const smallSvg = (d, ink, accent, size) => svg('0 0 16 16', small(d, ink, accent), size);
export const wordSvg = (d, ink, accent, size) => { const [w, top, m] = word(d, ink, accent); return svg(`-4 ${n(top - 4)} ${n(w + 8)} ${n(44 - top)}`, m, size); };
