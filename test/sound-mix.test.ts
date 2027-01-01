/** How a Bed is set around a voice, in a video and by a Presentation's page, and finished music as a Bed. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { musicAt, nextBeat, Shelf, speedFor, Track } from '../src/presentation/music.ts';
import { bedAt, closeLoop, leaves, passed, playsFrom } from '../src/presentation/sound.ts';
import { ProjectError } from '../src/project/problems.ts';
import { layBed } from '../src/render/mix.ts';
import { repeatMusic } from '../src/sound/bed.ts';
import { levelIn } from '../src/sound/check.ts';
import { RATE, silence, type Stereo } from '../src/sound/dsp.ts';
import { loopsFor, playLoops } from '../src/sound/loop.ts';
import { rawBed } from '../src/sound/make.ts';
import type { BedPlan } from '../src/sound/plan.ts';
import { readScore, type ProjectBed } from '../src/sound/project.ts';
import { starterScoreFile } from '../src/sound/score.ts';
import { decodeRecording, encodeWav } from '../src/sound/recording.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-sound-mix-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const tone = (seconds: number, frequency = 2200): Stereo => [0, 1].map(() => Float32Array.from({ length: seconds * RATE }, (_, i) => 0.1 * Math.sin((2 * Math.PI * frequency * i) / RATE))) as unknown as Stereo;
const plan: BedPlan = {
  speech: [{ start: 0, end: 4 }, { start: 8, end: 12 }, { start: 16, end: 18 }], pauses: [{ start: 4, end: 8 }, { start: 12, end: 16 }], silences: [{ start: 14.5, end: 16 }],
  reveals: [], last: 16, moods: [{ id: 'a', start: 0, end: 18, mood: 'calm' }], dense: [], lastWord: 18, cadence: 18.25, fadeStart: 20.25, silent: 21.75, end: 22.15,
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

  it('is as loud as it should be also in a short explainer that opens with a long silence', () => {
    const short: BedPlan = { ...plan, speech: [{ start: 5.1, end: 7.3 }], pauses: [], silences: [{ start: 0, end: 5 }], last: 5, lastWord: 7.3, cadence: 7.55, fadeStart: 10.55, silent: 12.05, end: 12.45 };
    const [as, quiet] = [1, 0.1].map((gain) => {
      const bed = tone(13).map((side) => side.map((v, i) => (i < 5 * RATE ? 0 : v * gain))) as unknown as Stereo;
      layBed(bed, short, -26, { voiced: true });
      return levelIn(bed, 5.5, 7);
    });
    expect(quiet).toBeCloseTo(as!, 1);
  });

  it('goes down for a Sound effect just before it, and comes back after it, by as much for two at once', () => {
    const bed = tone(23);
    layBed(bed, { ...plan, silences: [] }, -26, { voiced: false, effects: [{ start: 5, end: 6 }, { start: 5.5, end: 6 }] });
    expect(levelIn(bed, 5, 6) - levelIn(bed, 3, 4)).toBeCloseTo(-9, 0);
    expect(levelIn(bed, 7, 7.9)).toBeCloseTo(levelIn(bed, 3, 4), 1);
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
      await expect(playLoops(bed, new Map([['music', { section: 'music', who: 'all' as const }]]), library)).rejects.toThrow(new RegExp(`"${name}" cannot be read.*ffmpeg`));
    }
  });
});

describe('a Bed in a Presentation', () => {
  const bed = { loops: {}, beats: [], beat: 0, track: [], ending: 18, duck: { down: 0.35, up: 1.2, lift: 1.26, under: { frequency: 2200, q: 0.9, gain: -3.5 }, footage: 0.5, effect: { gain: 0.35, down: 0.1, up: 0.5 } }, speech: [{ start: 1, end: 3 }], silences: [{ start: 5, end: 6.5 }], footage: [{ start: 8, end: 9 }], alone: [{ start: 11, end: 14 }], aloneFades: { gone: 1, back: 1.5 } };
  const level = (time: number, more: object = {}, on = true) => bedAt(bed, { time, running: true, voice: true, paused: false, begun: true, ...more }, on);

  it('does what it does in the video, as long as the clock runs', () => {
    expect(level(2)).toMatchObject({ level: 1, away: 1 });
    expect(level(0.8)).toMatchObject({ level: 1, away: 1 });
    expect(level(4)).toMatchObject({ level: 1.26, away: 0 });
    expect(level(5.5).level).toBe(0);
    expect(level(8.5).level).toBeCloseTo(0.63);
  });

  it('is up in a Pause and without the voice, and silent when off or not begun', () => {
    expect(level(2, { running: false })).toMatchObject({ level: 1.26, away: 0 });
    expect(level(2, { voice: false }).away).toBe(0);
    for (const silent of [level(2, {}, false), level(2, { begun: false })]) expect(silent.level).toBe(0);
  });

  it('goes on until the presenter steps into a silent Beat, and comes back when they step out of it', () => {
    expect([5, 5.5, 6.5, 6.6].map((time) => level(time, { running: false }).level)).toEqual([1.26, 0, 0, 1.26]);
    expect(level(6.5).level).toBe(1.26);
    // Gone back to one that opens the explainer, they wait there without music.
    const opening = { ...bed, silences: [{ start: 0, end: 4 }] };
    expect([0, 4, 4.1].map((time) => bedAt(opening, { time, running: false, voice: true, paused: false, begun: true }, true).level)).toEqual([0, 0, 1.26]);
    expect(level(5.5, { running: false, paused: true }).level).toBe(0);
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
    const at = (elapsed: number, { beat = 3, phase = 'playing', paused = false }: { beat?: number; phase?: 'ready' | 'playing' | 'settled'; paused?: boolean } = {}) => leaves({ beat: 3, elapsed: 4, running: true }, { beat, elapsed, phase, paused });
    expect([at(4), at(4.016), at(4.25), at(4.016, { phase: 'settled' }), at(0, { beat: 4 })]).toEqual([false, false, false, false, false]);
    expect([at(4, { paused: true }), at(3), at(6, { phase: 'settled' }), at(0, { beat: 2 }), at(0, { beat: 4, phase: 'ready' }), at(0, { beat: 6 })]).toEqual([true, true, true, true, true, true]);
    // Autoplay's wait at the end of a Beat counts on, and is not skipping.
    expect(leaves({ beat: 3, elapsed: 4, running: false }, { beat: 3, elapsed: 5, phase: 'settled', paused: false })).toBe(false);
  });
});

describe('the music of a Presentation', () => {
  const beats = [{ loop: 'a' }, { loop: 'a thin' }, { loop: 'b', reveal: { before: 'a few', at: 0.3 } }, { loop: 'c' }];
  const at = (beat: number, phase: 'ready' | 'playing' | 'settled', elapsed = 1, autoplaying = false) => musicAt({ beats, track: [{ start: 0, from: 0, to: 20 }] }, { beat, phase, elapsed, autoplaying });

  it('follows the Beats, waits before a reveal with only a few playing, and lands on its first word', () => {
    expect(at(0, 'playing')).toEqual({ loop: 'a', landing: false });
    expect(at(0, 'settled')).toEqual({ loop: 'a', landing: false });
    expect(at(1, 'settled')).toEqual({ loop: 'a few', landing: false });
    expect([at(2, 'ready', 0), at(2, 'playing', 0.2)]).toEqual([{ loop: 'a few', landing: false }, { loop: 'a few', landing: false }]);
    expect(at(2, 'playing', 0.3)).toEqual({ loop: 'b', landing: true });
  });

  it("is the video's own with Autoplay, and in the last Beat, which ends it", () => {
    expect([at(0, 'playing', 1, true), at(1, 'settled', 1, true), at(3, 'playing'), at(3, 'settled')]).toEqual(Array(4).fill({ track: true }));
    expect(at(3, 'ready', 0)).toEqual({ loop: 'c', landing: false });
    // A preview has only loops.
    expect(musicAt({ beats, track: [] }, { beat: 3, phase: 'playing', elapsed: 1, autoplaying: true })).toEqual({ loop: 'c', landing: false });
  });

  it('changes on a beat, and stays with the clock by going a little faster or slower', () => {
    expect(nextBeat(10, 11.1, 0.5)).toBe(11.5);
    expect(nextBeat(10, 11.49, 0.5)).toBe(12);
    expect(nextBeat(10, 11.1, 0)).toBe(11.1);
    expect([speedFor(0.1, 1), speedFor(-0.1, 1), speedFor(0.02, 1.01), speedFor(0.005, 1.01), speedFor(0.02, 1)]).toEqual([1.01, 0.99, 1.01, 1, 1]);
  });

  it('needs a loop for each part that is heard, and only those', () => {
    const score = readScore(readFileSync(starterScoreFile('acoustic-jazz'), 'utf8'), 'x', [])!;
    const two: BedPlan = { ...plan, moods: [{ id: 'a', start: 0, end: 8, mood: 'calm' }, { id: 'c', start: 8, end: 18, mood: 'lively' }], dense: [{ start: 4, end: 8 }], reveals: [{ at: 8.2, id: 'c', size: 'big' }] };
    const made = loopsFor({ score, plan: two }, [{ id: 'a', start: 0, end: 4 }, { id: 'b', start: 4, end: 8 }, { id: 'c', start: 8, end: 18 }]);
    expect(made.beats).toEqual([{ loop: 'morning' }, { loop: 'morning thin' }, { loop: 'block-party', reveal: { before: 'morning few', at: expect.closeTo(0.2, 5) } }]);
    expect([...made.loops.keys()].sort()).toEqual(['block-party', 'morning', 'morning few', 'morning thin']);
    expect(loopsFor({ plan: two }, [{ id: 'a', start: 0, end: 4 }, { id: 'c', start: 8, end: 18 }]).beats).toEqual([{ loop: 'music' }, { loop: 'music' }]);
  });
});

describe('the video’s Bed in a Presentation', () => {
  /** Web Audio, as far as the track needs it: it only remembers when what is to play. */
  function fakeAudio() {
    const sources: { start?: number; stop?: number; speed?: number; gains: [number, number][] }[] = [];
    const param = () => ({ value: 1, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
    let gains: [number, number][] = [];
    const context = {
      currentTime: 0,
      createGain: () => ({ gain: { ...param(), linearRampToValueAtTime: ((to) => (value: number, at: number) => to.push([value, at]))(gains) }, connect: (to: unknown) => to, disconnect() {} }),
      createBufferSource: () => {
        const times: (typeof sources)[number] = { gains: (gains = []) };
        sources.push(times);
        return { playbackRate: { ...param(), setTargetAtTime: (speed: number) => (times.speed = speed) }, connect: (to: unknown) => to, addEventListener() {}, start: (at: number) => (times.start = at), stop: (at = context.currentTime) => (times.stop = at) };
      },
    };
    return { context, sources };
  }
  const pieces = [{ start: 0, from: 0.25, to: 20.25 }, { start: 20, from: 0.25, to: 20.25 }];

  it('goes from one piece to the next, and is silent soon after a Pause, also just before the next piece', async () => {
    const { context, sources } = fakeAudio();
    const shelf = new Shelf(() => Promise.resolve({} as AudioBuffer));
    shelf.keep(['0', '1']);
    await new Promise((done) => setTimeout(done));
    const track = new Track(context as unknown as AudioContext, {} as AudioNode, { track: pieces } as never, shelf);
    track.follow(0);
    context.currentTime = 19;
    track.follow(19);
    expect(sources).toHaveLength(2);
    expect(sources[1]!.start).toBeCloseTo(20, 1);
    context.currentTime = 19.5;
    track.stop();
    expect(track.playing).toBe(false);
    expect(sources[0]!.stop).toBeLessThan(20);
    expect(sources[1]!.stop).toBeLessThan(sources[1]!.start!);
  });

  it('ends at its own pitch, and goes out from as loud as it has become', async () => {
    const { context, sources } = fakeAudio();
    const shelf = new Shelf(() => Promise.resolve({} as AudioBuffer));
    shelf.keep(['0', '1']);
    await new Promise((done) => setTimeout(done));
    const track = new Track(context as unknown as AudioContext, {} as AudioNode, { track: pieces } as never, shelf);
    track.follow(3);
    context.currentTime = 1;
    track.follow(4.1);
    expect(sources[0]!.speed).toBe(1.01);
    track.follow();
    expect(sources[0]!.speed).toBe(1);
    // Comes in over 0.3 s, and is stopped after a third of them.
    track.stop();
    context.currentTime = 5;
    track.follow(7);
    context.currentTime = 5.1;
    track.stop();
    expect(sources[1]!.gains[1]![0]).toBeCloseTo(1 / 3);
    expect(sources[1]!.gains.at(-1)![0]).toBe(0);
  });

  it('goes on while the clock waits for a late voice, and goes back to it once at most', async () => {
    const { context, sources } = fakeAudio();
    const shelf = new Shelf(() => Promise.resolve({} as AudioBuffer));
    shelf.keep(['0', '1']);
    await new Promise((done) => setTimeout(done));
    const track = new Track(context as unknown as AudioContext, {} as AudioNode, { track: pieces } as never, shelf);
    for (let i = 0; i < 90; i++) [context.currentTime] = [i / 60, track.follow(3)];
    expect(sources).toHaveLength(1);
    for (let i = 0; i < 60; i++) [context.currentTime] = [1.5 + i / 60, track.follow(3 + i / 60)];
    expect(sources).toHaveLength(2);
  });
});
