// The closed logo as SVG markup, for the files, the page and the check.
import { letters, O, ball, closed } from './shapes.mjs';
const put = ([x, y, turn, size]) => `translate(${x} ${y})${turn ? ` rotate(${turn})` : ''}${size === 1 ? '' : ` scale(${size})`}`;
export const icon = (ink, accent) => `<g fill="${ink}"><path fill-rule="evenodd" transform="${put(closed.O)}" d="${O}"/>${Object.keys(letters).map((k) => `<path transform="${put(closed[k])}" d="${letters[k]}"/>`).join('')}</g><circle fill="${accent}" cx="${closed.ball[0]}" cy="${closed.ball[1]}" r="${ball}"/>`;
