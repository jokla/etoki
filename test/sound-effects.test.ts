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
          "362e1ae533461a45",
          "b09ab5d14d947707",
          "e340748935aabb92",
        ],
        "pop": [
          "100c723050b1acdb",
          "58021acbd6d13523",
          "b4e75671a0f69071",
        ],
        "success": [
          "dc10aaa1485df113",
          "25e159745a9989a3",
          "c43f3b40cdec5c5b",
        ],
        "switch": [
          "daeb03f380ac8071",
          "a805f7f8ce2c4ce5",
          "04f0cd29886fc5eb",
        ],
        "tick": [
          "f707d56c61b730c9",
          "abe9e37eeb8aa944",
          "3eac5da0955828cf",
        ],
        "transition": [
          "14b136295086b93e",
          "ddb454457a5e60b0",
          "733c99db4a3e9322",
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
