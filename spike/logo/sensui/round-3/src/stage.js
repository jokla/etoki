// Puts the movement of movement.mjs on the stage of the first round.
import { letters, O, ball } from '../../../../../logo/src/shapes.mjs';
import { sensui } from '../../src/sensui.js';
import { Piece, Ball, plate } from '../../src/engine.js';
import { PARTS, THICK, refined } from '../../../../../logo/src/movement.mjs';

const onStage = (m) => ({
  ...m, colours: sensui.colours,
  build(root) {
    const p = Object.fromEntries(PARTS.map((k) => [k, k === 'ball' ? new Ball(ball) : new Piece(plate(k === 'O' ? O : letters[k], k === 'O' ? THICK.hull : THICK.letters))]));
    p.ball.matrixAutoUpdate = true;
    root.add(...PARTS.map((k) => p[k])); return p;
  },
  pose(t, p) {
    const at = m.pose(t);
    for (const k of PARTS) { p[k].position.set(...at[k].place); p[k].quaternion.set(...at[k].turn); p[k].scale.set(...at[k].size); }
    return m.view(t);
  },
});
const first = { ...sensui, id: 'first', name: 'First', called: 1.5, note: 'The movement of the first page, unchanged, with the word spaced as it was then.' };
export const all = [first, onStage(refined)];
