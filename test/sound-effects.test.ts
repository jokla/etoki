/** Etoki's own sound effects: the same bytes everywhere, and fit to be mixed under narration. Whether they sound right is for ears (spike/sound-effects). */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SOUND_EFFECTS, soundEffect, underNarration } from '../src/sound/effects.ts';
import { loudestPower } from '../src/sound/loudness.ts';
import { cos, exp, sin } from '../src/sound/maths.ts';

const hash = (sides: readonly Float64Array[]) => createHash('sha256').update(Buffer.concat(sides.map((x) => Buffer.from(x.buffer)))).digest('hex').slice(0, 16);

describe('sound effects', () => {
  it('are the same bytes as ever, whatever makes them', () => {
    // Chromium, Firefox and WebKit give these too. A change here changes how every explainer sounds: listen before you accept it.
    expect(Object.fromEntries(SOUND_EFFECTS.map((name) => [name, [0, 1, 2].map((take) => hash(soundEffect(name, take).sides))]))).toMatchInlineSnapshot(`
      {
        "error": [
          "187b0c772c06b1c0",
          "303a3297046306c7",
          "8fd2e5efbe1624eb",
        ],
        "pop": [
          "dff1163e5631a4ef",
          "a23b8e8f691db58b",
          "a8eee1deddda47ed",
        ],
        "success": [
          "39523bf77058a13d",
          "0747a4e204385943",
          "d0a247def8833cf3",
        ],
        "switch": [
          "2fbdb0f2dc176fc6",
          "a9c53b98e190e3db",
          "49fffc4705718869",
        ],
        "tick": [
          "5d4f226582f37a85",
          "13f95bac27ae0ca8",
          "215c4366e09c36f3",
        ],
        "transition": [
          "22e54973d6e24af2",
          "871cfc2afe50442c",
          "5a0461a25108c942",
        ],
      }
    `);
  });

  it.each(SOUND_EFFECTS)('%s begins and ends in silence, never clips and is as loud as it should be', (name) => {
    for (const take of [0, 1, 2]) {
      const { sides, lands } = soundEffect(name, take), top = Math.max(...sides.map((x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
      expect(sides.every((x) => x.every(Number.isFinite))).toBe(true);
      expect(top).toBeLessThan(0.5);
      for (const x of sides) {
        expect(Math.abs(x[0]!)).toBeLessThan(top / 1000);
        expect(Math.max(...x.slice(-48).map(Math.abs))).toBeLessThan(top / 1000);
      }
      expect(lands * 48000).toBeLessThan(sides[0].length);
      expect(-0.691 + 10 * Math.log10(loudestPower(sides))).toBeCloseTo(underNarration(name), 6);
    }
  });

  it('calculates sines and powers as exactly as the browser does', () => {
    for (let i = 0; i < 2000; i++) {
      const x = (i - 1000) * 0.37;
      expect(Math.abs(sin(x) - Math.sin(x))).toBeLessThan(1e-15);
      expect(Math.abs(cos(x) - Math.cos(x))).toBeLessThan(1e-15);
      expect(Math.abs(exp(x / 10) / Math.exp(x / 10) - 1)).toBeLessThan(1e-15);
    }
  });
});
