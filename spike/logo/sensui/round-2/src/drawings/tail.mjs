import { circle, pill, shape } from '../outline.mjs';
// Every outline and place of this drawing. `closed`: middle, degrees clockwise, size; the ball: middle and radius.
// `word`: how wide the letters are, and the gaps between them, set by eye. `small`: the drawing for 16 px, on its pixels.
export default {
  name: 'Tail',
  what: 'The first version, mended: T still the periscope, K the screw, E the keel. The periscope is taller, the porthole is near the middle, and the stem of the i lies under the periscope as the tower.',
  gains: 'It keeps what you chose, with the ball as a loose bubble, and the movement made for it needs the fewest changes. The word is better spaced.',
  loses: 'The K is still a tail, so it can still be read as a fish, or as a bird with a hat. The i is in the picture, but nobody will see that it is one, and at 16 px this is the busiest.',
  letters: {
    E: shape('-13.5,-18 13.5,-18 13.5,-9.7 -3.5,-9.7 -3.5,-4 11.5,-4 11.5,4 -3.5,4 -3.5,9.7 13.5,9.7 13.5,18 -13.5,18'),
    T: shape('-14.5,-18 14.5,-18 14.5,-9.3 5,-9.3 5,18 -5,18 -5,-9.3 -14.5,-9.3'),
    O: circle(0, 0, 27) + circle(2, 0, 12),
    K: shape('-16,-18 -6,-18 -6,-5.5 3.4,-18 15.8,-18 2.6,0 15.8,18 3.4,18 -6,5.5 -6,18 -16,18'),
    i: pill(0, 0, 10, 23, 0),
  },
  closed: { O: [54, 60], T: [52, 24], E: [54, 82.7, -90, .72], K: [27, 60, 180, .8], i: [52, 34, 90], ball: [81, 25, 5.6] },
  word: { wide: { E: 27, T: 29, O: 36, K: 31.8, i: 10 }, gaps: [5, 1.8, 3.2, 4.2], O: [0, 18 / 27], stem: 23, ball: { y: 5.4, r: 5.6 } },
  small: { ink: [circle(10, 10, 5) + circle(10, 10, 2), shape('1,6 4,6 6,9 6,11 4,14 1,14 3,10'), pill(8, 4.5, 2, 4, 0), pill(8, 2, 6, 2, 0)], ball: [14, 3, 1.7] },
};
