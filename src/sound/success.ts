/** `success`: two bars of rosewood, a fifth apart and rising, struck softly with yarn. The second is a little firmer: the phrase leans on where it arrives. */
import { phrase, type BarMake } from './bar.ts';

export const SUCCESS: BarMake = { notes: [523.25, 783.99], apart: 0.13, hardness: 7e12, speed: 1.1, t60: 1.12, tube: 7, flat: 0.013, tubeT60: 0.1, second: 1.2, third: 0.3, twist: 0.1, frame: 0.015, room: 0.13 };

export const successSound = (take: number, make = SUCCESS) => phrase('success', take, make, { seconds: 1.7, firm: 1.12, fade: 0.5 });
