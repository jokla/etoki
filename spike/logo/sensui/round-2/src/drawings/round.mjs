import { circle, pill, shape } from '../outline.mjs';
// Every outline and place of this drawing. `closed`: middle, degrees clockwise, size; the ball: middle and radius.
// `word`: how wide the letters are, and the gaps between them, set by eye. `small`: the drawing for 16 px, on its pixels.
export default {
  name: 'Round',
  what: 'The parts of Window on a round hull, with a round porthole in the middle: more a diving ball than a submarine.',
  gains: 'The simplest shape and the strongest at 16 px. The O is a plain round letter, and the ball has the most room to go through it.',
  loses: 'Without a long hull, some will first see a key, a valve or a magnifying glass.',
  letters: {
    E: shape('-13,-18 13,-18 13,-9.5 -3,-9.5 -3,-4.2 11,-4.2 11,4.2 -3,4.2 -3,9.5 13,9.5 13,18 -13,18', 1.5),
    T: shape('-14.5,-18 14.5,-18 14.5,-9 5,-9 5,18 -5,18 -5,-9 -14.5,-9', 1.5),
    O: circle(0, 0, 28) + circle(1, 0, 13),
    K: shape('-15.7,-18 -5.7,-18 -5.7,-5 3.4,-18 15.6,-18 2.6,0 15.6,18 3.4,18 -5.7,5 -5.7,18 -15.7,18', 1.5),
    i: pill(0, 0, 10, 23, 1.5),
  },
  closed: { O: [63, 64], T: [27, 64, -90], E: [63, 43, 90, .62], K: [63, 85.4, -90, .7], i: [63, 29, 0, .9], ball: [63, 10.8, 5.8] },
  word: { wide: { E: 26, T: 29, O: 36, K: 31.3, i: 10 }, gaps: [4.5, 1.5, 3, 4], O: [0, 18 / 28], stem: 23, ball: { y: 5.4, r: 5.6 } },
  small: { ink: [circle(10, 10.5, 5) + circle(10, 10.5, 2), pill(2, 10.5, 2, 6, .4), pill(4, 10.5, 4, 2, 0), pill(10, 5.4, 2, 2, 0)], ball: [10, 2, 1.9] },
};
