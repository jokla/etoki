/** How a Bed is set around a voice, in a video and by a Presentation's page, and finished music as a Bed. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { bedAt, closeLoop, leaves, passed, playsFrom } from '../src/presentation/sound.ts';
import { ProjectError } from '../src/project/problems.ts';
import { layBed } from '../src/render/mix.ts';
import { repeatMusic } from '../src/sound/bed.ts';
import { levelIn } from '../src/sound/check.ts';
import { RATE, silence, type Stereo } from '../src/sound/dsp.ts';
import { loopOf } from '../src/sound/loop.ts';
import { rawBed } from '../src/sound/make.ts';
import type { BedPlan } from '../src/sound/plan.ts';
import type { ProjectBed } from '../src/sound/project.ts';
import { decodeRecording, encodeWav } from '../src/sound/recording.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-sound-mix-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const tone = (seconds: number, frequency = 2200): Stereo => [0, 1].map(() => Float32Array.from({ length: seconds * RATE }, (_, i) => 0.1 * Math.sin((2 * Math.PI * frequency * i) / RATE))) as unknown as Stereo;
const plan: BedPlan = {
  speech: [{ start: 0, end: 4 }, { start: 8, end: 12 }, { start: 16, end: 18 }], pauses: [{ start: 4, end: 8 }, { start: 12, end: 16 }], silences: [{ start: 14.5, end: 16 }],
  chapters: [{ id: 'a', start: 0, end: 18, mood: 'calm' }], dense: [], lastWord: 18, cadence: 18.25, fadeStart: 20.25, silent: 21.75, end: 22.15,
};

describe('a Bed in a video', () => {
  it('is up in a pause, down under the voice, and gone in a silence and at the end', () => {
    const bed = tone(23);
    layBed(bed, plan, -26, { voiced: true });
    // 2 dB louder in a pause, and without the 3.5 dB that the voice gets at 2.2 kHz.
    expect(levelIn(bed, 5.5, 7) - levelIn(bed, 1, 3)).toBeCloseTo(5.5, 0);
    expect(levelIn(bed, 15.2, 15.8)).toBeLessThan(-100);
    expect(levelIn(bed, 21.8, 23)).toBeLessThan(-100);
  });

  it('is not heard at all in a silence that opens the explainer, and is there at once after it', () => {
    const bed = tone(23);
    layBed(bed, { ...plan, silences: [{ start: 0, end: 3.2 }] }, -26, { voiced: false });
    expect(levelIn(bed, 0, 3.17)).toBeLessThan(-100);
    expect(levelIn(bed, 3.2, 3.3)).toBeCloseTo(levelIn(bed, 5, 6), 0);
  });

  it('makes no room for a voice that is not there', () => {
    const bed = tone(23);
    layBed(bed, plan, -26, { voiced: false });
    expect(levelIn(bed, 5.5, 7)).toBeCloseTo(levelIn(bed, 1, 3), 1);
    expect(levelIn(bed, 15.2, 15.8)).toBeLessThan(-100);
  });
});

describe('finished music', () => {
  const named = (name: string, bytes: Uint8Array): ProjectBed => {
    writeFileSync(join(work, name), bytes);
    return { music: join(work, name), shown: name, transpose: 0, key: undefined, plan };
  };
  const library = { read: () => expect.fail('no recording') } as never;

  it('goes on for as long as it is wanted, without a hole where it begins again', () => {
    const bed = repeatMusic(tone(5), 12);
    expect(bed[0]).toHaveLength(12 * RATE);
    for (let at = 0; at < 12; at += 0.5) expect(levelIn(bed, at, at + 0.5), `${at} s`).toBeGreaterThan(-30);
  });

  it('of a few samples is silence or itself, never something that is no number', () => {
    for (const count of [1, 2, 3, 5]) {
      const [left] = repeatMusic([new Float32Array(count).fill(0.5), new Float32Array(count).fill(0.5)], 0.001);
      expect(left.every(Number.isFinite), `${count} samples`).toBe(true);
    }
  });

  it('begins at its beginning after a silence that opens the explainer', async () => {
    const music = tone(5);
    music.forEach((side) => side.fill(0.5, 0, 100));
    const [left] = await rawBed({ ...named('late.wav', encodeWav(music)), plan: { ...plan, silences: [{ start: 0, end: 2 }] } }, 6, library);
    expect(left).toHaveLength(6 * RATE);
    expect(left.subarray(0, 2 * RATE).every((x) => x === 0)).toBe(true);
    expect(left[2 * RATE]).toBeCloseTo(0.5, 2);
  });

  it('that cannot be read is named, in a video and in a Presentation', async () => {
    const empty = encodeWav(silence(0));
    expect(() => decodeRecording(empty)).toThrow(/no sound in it/);
    for (const [name, bytes] of [['empty.wav', empty], ['odd.wav', new Uint8Array([1, 2, 3, 4])]] as const) {
      const bed = named(name, bytes);
      await expect(rawBed(bed, 3, library)).rejects.toThrow(ProjectError);
      await expect(loopOf(bed, library)).rejects.toThrow(new RegExp(`"${name}" cannot be read.*ffmpeg`));
    }
  });
});

describe('a Bed in a Presentation', () => {
  const bed = { from: 0, to: 1, duck: { down: 0.35, up: 1.2, lift: 1.26, under: { frequency: 2200, q: 0.9, gain: -3.5 }, footage: 0.5 }, speech: [{ start: 1, end: 3 }], silences: [{ start: 5, end: 6.5 }], footage: [{ start: 8, end: 9 }], alone: [{ start: 11, end: 14 }], aloneFades: { gone: 1, back: 1.5 }, ends: 20, fade: 1.5 };
  const level = (time: number, more: object = {}, on = true, hidden = false) => bedAt(bed, { time, running: true, voice: true, paused: false, begun: true, over: false, ...more }, on, hidden);

  it('does what it does in the video, as long as the clock runs', () => {
    expect(level(2)).toMatchObject({ level: 1, away: 1 });
    expect(level(0.8)).toMatchObject({ level: 1, away: 1 });
    expect(level(4)).toMatchObject({ level: 1.26, away: 0 });
    expect(level(5.5).level).toBe(0);
    expect(level(8.5).level).toBeCloseTo(0.63);
    expect(level(20).level).toBe(0);
  });

  it('is up in a Pause and without the voice, and silent when off, hidden, or not begun', () => {
    expect(level(2, { running: false })).toMatchObject({ level: 1.26, away: 0 });
    expect(level(5.5, { running: false }).level).toBe(1.26);
    expect(level(2, { voice: false }).away).toBe(0);
    for (const silent of [level(2, {}, false), level(2, {}, true, true), level(2, { begun: false }), level(2, { over: true })]) expect(silent.level).toBe(0);
  });

  it('is gone before Footage that plays alone, also in a Pause, and comes back after it', () => {
    expect([level(9.9).level, level(10.1).level, level(13.9).level, level(14).level]).toEqual([1.26, 0, 0, 1.26]);
    expect(level(12, { running: false, paused: true }).level).toBe(0);
    expect(level(12, { running: false }).level).toBe(1.26);
  });

  it('plays every Sound effect that the clock passes, once', () => {
    const effects = [{ at: 0 }, { at: 0.5 }, { at: 1 }];
    expect([[0, 0.5], [0.5, 1], [1, 1.5]].flatMap(([from, to]) => passed(effects, from!, to!))).toEqual(effects);
  });

  it('begins a Beat with what is at its very start, also when its first frame is slow or the browser lets sound begin late', () => {
    const at = (elapsed: number, beatId = 'b') => ({ beatId, elapsed });
    // The next frame, one after a Pause, a new Beat, and the same Beat over again.
    expect(playsFrom(at(1), at(1.016), false)).toBe(1);
    expect(playsFrom(at(1), at(1), false)).toBe(1);
    expect(playsFrom(at(3, 'a'), at(0.6), false)).toBe(0);
    expect(playsFrom(at(4), at(0.02), false)).toBe(0);
    // Sound was not allowed until now: what is a moment late is played, what is long past is not.
    expect(playsFrom(at(0), at(0.1), true)).toBe(0);
    expect(playsFrom(undefined, at(0.1), true)).toBe(0);
    expect(playsFrom(at(0), at(3), true)).toBe(2.75);
  });

  it('goes round without a jump, however its two ends were coded', () => {
    const side = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i / 50) + (i > 40000 ? 0.1 : 0));
    const [from, to] = [6000, 6000 + 34558];
    closeLoop([side], from, to);
    expect(Math.abs(side[to - 1]! - side[from - 1]!)).toBeLessThan(1e-4);
  });
});

describe('a Sound effect that is heard in a Presentation', () => {
  it('goes on from one Beat to the next, and goes out when the presenter holds, skips or goes back', () => {
    const at = (time: number, paused = false) => leaves(10, { time, paused });
    expect([at(10), at(10.016), at(10.25)]).toEqual([false, false, false]);
    expect([at(10, true), at(9), at(12)]).toEqual([true, true, true]);
  });
});
