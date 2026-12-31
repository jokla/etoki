/**
 * `error`: the bars of `success` again, but low, falling by the one interval that settles nowhere (a tritone), and soon
 * stopped by the hand. The second blow is the softer one: something gives way.
 */
import { phrase, type BarMake } from './bar.ts';

export const ERROR: BarMake = { notes: [349.23, 246.94], apart: 0.17, hardness: 1e13, speed: 1.1, t60: 1.5, tube: 16, flat: 0.012, tubeT60: 0.18, second: 1.5, third: 0.35, twist: 0.08, frame: 0.16, room: 0.2 };

export const errorSound = (take: number, make = ERROR) => phrase('error', take, make, { seconds: 0.9, firm: 0.9, fade: 0.6 });
