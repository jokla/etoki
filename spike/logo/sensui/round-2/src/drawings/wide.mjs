import { pill, shape } from '../outline.mjs';
// Every outline and place of this drawing. `closed`: middle, degrees clockwise, size; the ball: middle and radius.
// `word`: how wide the letters are, and the gaps between them, set by eye. `small`: the drawing for 16 px, on its pixels.
export default {
  name: 'Wide',
  what: 'The parts of Window with a wide, bold O, which already lies in the hull the way it stands in the word.',
  gains: 'The boldest word, with a hull you recognise in it at once. The ball has room to go through the window, and the hull does not need to turn.',
  loses: 'The word is the longest of all, and its O is much wider than the other letters. Tower and keel are small, so it is a little less of a submarine than Window.',
  letters: {
    E: shape('-13.5,-18 13.5,-18 13.5,-9.5 -3.5,-9.5 -3.5,-4.2 11.5,-4.2 11.5,4.2 -3.5,4.2 -3.5,9.5 13.5,9.5 13.5,18 -13.5,18', 1.5),
    T: shape('-16,-18 16,-18 16,-9 5,-9 5,18 -5,18 -5,-9 -16,-9', 1.5),
    O: pill(0, 0, 62, 42) + pill(0, 0, 33, 18),
    K: shape('-17,-18 -7,-18 -7,-5 4,-18 16.5,-18 2.6,0 16.5,18 4,18 -7,5 -7,18 -17,18', 1.5),
    i: pill(0, 0, 10, 23, 1.5),
  },
  closed: { O: [65, 66], T: [22.5, 66, -90], E: [65, 47.6, 90, .67], K: [65, 83.2, -90, .5], i: [69, 31.5], ball: [69, 12.4, 5.8] },
  word: { wide: { E: 27, T: 32, O: 53.1, K: 33.5, i: 10 }, gaps: [4.5, 2.5, 4, 4], O: [0, 36 / 42], stem: 23, ball: { y: 5.4, r: 5.6 } },
  small: { ink: [pill(10.5, 11, 11, 8) + pill(10.5, 11, 7, 4), pill(2, 11, 2, 6, .4), pill(4, 11, 4, 2, 0), pill(10, 6, 2, 3, 0)], ball: [10, 2.1, 1.9] },
};
