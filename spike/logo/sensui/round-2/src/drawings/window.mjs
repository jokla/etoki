import { pill, shape } from '../outline.mjs';
// Every outline and place of this drawing. `closed`: middle, degrees clockwise, size; the ball: middle and radius.
// `word`: how wide the letters are, and the gaps between them, set by eye. `small`: the drawing for 16 px, on its pixels.
export default {
  name: 'Window',
  what: 'A long, low submarine. The hull is a tall O lying on its side, its hole a long window. The T, lying down, is the propeller, the E the tower, the K the keel, and the i the periscope, with the ball on top.',
  gains: 'The clearest submarine and the least like a fish: a long hull, a real tower, a propeller instead of a tail. The whole i can be seen, and the word is compact, with lines of about the same thickness.',
  loses: 'There is no round porthole, and the ball only just fits through the window. The narrow word is less playful than the others, and it is the first to fade when small.',
  letters: {
    E: shape('-9,-18 9,-18 9,-11.5 -2,-11.5 -2,-3.2 7.5,-3.2 7.5,3.2 -2,3.2 -2,11.5 9,11.5 9,18 -9,18', 1),
    T: shape('-10.5,-18 10.5,-18 10.5,-11.5 3.5,-11.5 3.5,18 -3.5,18 -3.5,-11.5 -10.5,-11.5', 1),
    O: pill(0, 0, 68, 40) + pill(0, 0, 36, 13),
    K: shape('-10.5,-18 -3.5,-18 -3.5,-4 3.5,-18 11,-18 2.4,0 11,18 3.5,18 -3.5,4 -3.5,18 -10.5,18', 1),
    i: pill(0, 0, 7, 24.5, 1),
  },
  closed: { O: [62, 65], T: [23.5, 65, -90, 1.05], E: [56, 48.4, 90, 1.05], K: [62, 81, -90, .85], i: [60, 33, 0, 1.2], ball: [60, 10.8, 5.6] },
  word: { wide: { E: 18, T: 21, O: 21.2, K: 21.5, i: 7 }, gaps: [4, 3.4, 4.6, 3.4], O: [90, 36 / 68], stem: 24.5, ball: { y: 4.3, r: 4.3 } },
  small: { ink: [pill(10.5, 11, 11, 8) + pill(10.5, 11, 7, 2, 1), pill(2, 11, 2, 6, .4), pill(4, 11, 4, 2, 0), pill(10, 6, 2, 3, 0)], ball: [10, 2.1, 1.9] },
};
