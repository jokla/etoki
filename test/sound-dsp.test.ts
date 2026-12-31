/** The signal processing under Bed and Sound effects, against known values. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { closeLoop } from '../src/presentation/sound.ts';
import { butterworth, convolve, filter, highest, limit, loudness, mixInto, narrow, random, RATE, setLoudness, shiftPitch, silence, toDb, truePeaks, type Stereo } from '../src/sound/dsp.ts';
import { decodeRecording, encodeWav, RecordingError } from '../src/sound/recording.ts';

const tone = (hertz: number, level: number, seconds = 4): Float32Array => Float32Array.from({ length: seconds * RATE }, (_, i) => level * Math.sin((2 * Math.PI * hertz * i) / RATE));
const both = (side: Float32Array): Stereo => [side, side.slice()];
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);

describe('loudness (ITU-R BS.1770-4)', () => {
  it('is what the standard says for its reference tone', () => {
    // A 997 Hz sine at full scale in one channel reads -3.01 LUFS, in two 0.
    expect(loudness([tone(997, 1), silence(4 * RATE)[1]])).toBeCloseTo(-3.01, 1);
    expect(loudness(both(tone(997, 10 ** (-23 / 20))))).toBeCloseTo(-23, 1);
  });

  it('leaves silence out, and has no value for silence alone', () => {
    const half = silence(8 * RATE);
    mixInto(half, both(tone(997, 0.1)));
    expect(loudness(half)).toBeCloseTo(-20, 0);
    expect(loudness(silence(RATE))).toBeUndefined();
  });

  it('is set exactly', () => {
    const sound = both(tone(300, 0.7));
    setLoudness(sound, -26);
    expect(loudness(sound)).toBeCloseTo(-26, 2);
  });
});

describe('the limiter', () => {
  it('holds the true peak between samples, and changes nothing that is below it', () => {
    // At a quarter of the rate, with its peaks between the samples: 3 dB more than any sample shows.
    const between = Float32Array.from({ length: RATE }, (_, i) => 1.2 * Math.sin((Math.PI * i) / 2 + Math.PI / 4));
    const loud = both(between);
    expect(toDb(highest(truePeaks(loud)))).toBeGreaterThan(1);
    limit(loud);
    expect(toDb(highest(truePeaks(loud)))).toBeLessThanOrEqual(-1);
    const quiet = both(tone(500, 0.5, 1));
    const before = quiet[0].slice();
    limit(quiet);
    expect(quiet[0]).toEqual(before);
  });

  it('holds bursts in noise too', () => {
    const next = random(5);
    const noise = both(Float32Array.from({ length: RATE }, (_, i) => (next() * 2 - 1) * (i % 9000 < 40 ? 3 : 0.3)));
    limit(noise);
    expect(toDb(highest(truePeaks(noise)))).toBeLessThanOrEqual(-1);
  });
});

describe('filters and rooms', () => {
  it('are 3 dB down at their frequency', () => {
    for (const [kind, order] of [['low', 2], ['low', 4], ['high', 2], ['high', 4]] as const) {
      const sound = filter(tone(1000, 1), butterworth(kind, order, 1000)).subarray(RATE);
      expect(toDb(rms(sound) * Math.SQRT2), `${kind} ${order}`).toBeCloseTo(-3.01, 1);
    }
  });

  it('convolve as adding up by hand does', () => {
    const next = random(1);
    const noise = (length: number): Stereo => [Float32Array.from({ length }, () => next() - 0.5), Float32Array.from({ length }, () => next() - 0.5)];
    const [sound, echo] = [noise(3000), noise(700)];
    const fast = convolve(sound, echo);
    for (const at of [0, 1, 699, 700, 1500, 2999]) {
      let sum = 0;
      for (let i = 0; i <= Math.min(at, 699); i++) sum += sound[1][at - i]! * echo[1][i]!;
      expect(fast[1][at]).toBeCloseTo(sum, 4);
    }
  });

  it('narrow to one channel, and shift to pitch', () => {
    const sound: Stereo = [tone(440, 0.5, 1), silence(RATE)[1]];
    narrow(sound, 0);
    expect(sound[0]).toEqual(sound[1]);
    const up = shiftPitch(both(tone(440, 0.5, 1)), 12)[0];
    expect(up.length).toBeCloseTo(RATE / 2, -1);
    expect(up[1000]).toBeCloseTo(tone(880, 0.5, 1)[1000]!, 2);
  });
});

describe('a loop that was coded', () => {
  it('goes on from its end into its beginning without a step', () => {
    const next = random(3);
    // The same music at either end, coded a little differently.
    const side = tone(375, 0.3, 1).map((x) => x + (next() - 0.5) * 0.05);
    const [from, to] = [12_000, 36_000];
    const before = side.slice();
    closeLoop([side], from, to);
    // The last sample is the one before the first, so what follows it follows it in the file too.
    expect(side[to - 1]).toBeCloseTo(before[from - 1]!, 6);
    expect(side.subarray(0, to - 2400)).toEqual(before.subarray(0, to - 2400));
  });
});

describe('recordings', () => {
  // Made with ffmpeg from the same two formulas: 440 Hz left, 660 Hz right.
  const left = (i: number) => Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / RATE)) / 32768;
  const right = (i: number) => Math.round(9000 * Math.sin((2 * Math.PI * 660 * i) / RATE)) / 32768;

  it('are read from FLAC to the last bit', () => {
    const flac = decodeRecording(readFileSync(join(import.meta.dirname, 'fixtures/sound/tones.flac')));
    expect(flac[0].length).toBe(9600);
    expect(flac[0].every((x, i) => x === left(i))).toBe(true);
    expect(flac[1].every((x, i) => x === right(i))).toBe(true);
  });

  it('are read from the WAV that Etoki writes', () => {
    const sound: Stereo = [Float32Array.from({ length: 500 }, (_, i) => left(i)), Float32Array.from({ length: 500 }, (_, i) => right(i))];
    const back = decodeRecording(encodeWav(sound));
    expect(back[0].every((x, i) => Math.abs(x - left(i)) <= 1 / 32767)).toBe(true);
  });

  it('that are something else are refused', () => {
    // A FLAC file without the block that says how many channels it has.
    expect(() => decodeRecording(Buffer.from('fLaC\x81\0\0\x01\0', 'latin1'))).toThrow(RecordingError);
    expect(() => decodeRecording(new Uint8Array(100))).toThrow();
  });
});
