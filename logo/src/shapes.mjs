// Every outline of Sensui, the logo of Etoki, once. Whatever shows the logo is made from these, so that the files
// cannot drift apart. How it came about: spike/logo and .scratch/logo. SVG coordinates: y points down. The icon is 100 x 100.

const f = (n) => String(+n.toFixed(3));
export const circle = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;

/** The letters, 36 high, each around its own centre. The i is its stem only; its dot is the ball. */
export const letters = {
  E: 'M-13.5 -18H13.5V-10H-3.5V-4H11.5V4H-3.5V10H13.5V18H-13.5Z',
  T: 'M-14 -18H14V-9.5H5V18H-5V-9.5H-14Z',
  K: 'M-16 -18H-5.3V-5.5L3.4 -18H15.4L2.6 0L15.4 18H3.4L-5.3 5.5V18H-16Z',
  i: 'M-5 -11.5H5V11.5H-5Z',
};
/** The O, drawn at the size it has as the hull: 28, against 18 as a letter. Its hole is the porthole, off centre. */
export const hull = { r: 28, hole: { x: 8, y: -2, r: 9.4 }, asLetter: 18 };
export const O = circle(0, 0, hull.r) + circle(hull.hole.x, hull.hole.y, hull.hole.r);
export const ball = 5.6;

/** The closed picture: centre, degrees clockwise, size. */
export const closed = {
  O: [54, 57, 0, 1], // the hull
  T: [45, 29, 0, 1], // the periscope
  K: [27, 57, 180, 1], // the screw
  E: [54, 78, 90, 1], // the keel
  i: [46, 67, 0, .8], // behind the hull, unseen
  ball: [77, 19], // an air bubble
};

/**
 * The open word: where the middle of each letter is. `up` is y, upwards. The gaps are set by eye: the T and the O
 * leave white of their own between them, so they stand closer.
 */
export const row = (() => {
  const wide = { E: 27, T: 28, O: 36, K: 31.4, i: 10 }, gap = { E: 5.5, T: 2, O: 5, K: 4, i: 0 }, at = {}; let x = 0;
  for (const k in wide) { at[k] = { x: x + wide[k] / 2, up: 0 }; x += wide[k] + gap[k]; }
  for (const k in at) at[k].x -= x / 2;
  at.i.up = -6.5; at.ball = { x: at.i.x, up: 12.6 };
  return at;
})();

/** The same creature for 16 px, drawn on a grid of 16 x 16: the letters sit on whole pixels, and the ball is larger. */
export const small = {
  O: circle(9.5, 8, 4.8) + circle(11, 8, 1.9),
  T: 'M4 0H10V2H8V4H6V2H4Z',
  K: 'M0 3H3L6 7V9L3 13H0L3 8Z',
  E: 'M6 12H13V16H11V13H10V15H9V13H8V16H6Z',
  ball: [14.1, 1.9, 1.9],
};

export const colours = { ink: '#0b5876', accent: '#e23f6a', night: '#6cc6e6', nightAccent: '#ff6f93' };
