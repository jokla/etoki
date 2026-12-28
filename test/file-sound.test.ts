/** When Footage's sound starts, stops and is put right, on a clock that the test moves. */
import { beforeEach, describe, expect, it } from 'vitest';
import { soundPlayer } from '../src/picture/file-sound.ts';

let context: { state: string; currentTime: number; outputLatency?: number };
/** What was started: where in the sound, when on the context's clock, and when it was stopped. */
let started: { from: number; at: number; until?: number }[];
/** The speeds that the sound was then played at. */
let speeds: number[];

const param = () => ({ setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, cancelScheduledValues: () => undefined });
const node = { connect: (to: unknown) => to };
beforeEach(() => {
  started = [];
  speeds = [];
  context = Object.assign({ state: 'running', currentTime: 10, destination: node }, {
    createGain: () => ({ ...node, gain: param() }),
    createBufferSource: () => {
      let run: (typeof started)[0];
      return { ...node, playbackRate: { setValueAtTime: (to: number) => speeds.push(to) }, start: (at: number, from: number) => started.push((run = { at, from })), stop: (at: number) => (run.until = at) };
    },
  });
});
const FRAME = 1 / 60;
const player = (begins = 0) => soundPlayer({ duration: 30 } as AudioBuffer, begins, 1, () => context as unknown as AudioContext);
/** Goes on for so many seconds from `from`, frame by frame, and returns where the clock then is. */
function play(sound: ReturnType<typeof player>, from: number, seconds: number, speed = 1): number {
  let clock = from;
  for (let i = 0; i < Math.round(seconds / FRAME); i++) {
    context.currentTime += FRAME;
    clock += FRAME * speed;
    sound.follow(clock);
  }
  return clock;
}
/** Where the last sound started stands now, at normal speed. */
const stands = () => started.at(-1)!.from + context.currentTime - started.at(-1)!.at;

describe("Footage's sound", () => {
  it('starts once from where the clock was, and is left alone while it keeps up', () => {
    const sound = player();
    for (let i = 0; i < 120; i++) {
      // The Beat's clock is a little uneven, but never goes back.
      sound.follow(1 + i / 60 + (i % 2) * 0.015);
      context.currentTime += FRAME;
    }
    expect(started).toEqual([{ from: 1, at: 10 + FRAME }]);
    expect(speeds).toEqual([]);
  });

  it('waits with the clock for a voice that starts late, however late, and then plays all of it once', () => {
    const sound = player();
    sound.follow(1);
    for (let i = 0; i < 120; i++) {
      context.currentTime += FRAME;
      sound.wait();
      // As when the window changes its size meanwhile.
      if (i % 20 === 0) sound.follow(1);
    }
    expect(started).toEqual([]);
    play(sound, 1, 2);
    expect(started).toHaveLength(1);
    expect(started[0]!.from).toBe(1);
    expect(started[0]!.at).toBeCloseTo(12 + FRAME, 5);
  });

  it('waits for the voice again when the Beat is played over again', () => {
    const sound = player();
    sound.follow(1);
    play(sound, 1, 2);
    sound.follow(1);
    expect(started[0]!.until).toBeDefined();
    context.currentTime += 1;
    sound.wait();
    expect(started).toHaveLength(1);
    play(sound, 1, 0.5);
    expect(started).toHaveLength(2);
    expect(started[1]!.from).toBe(1);
  });

  it('plays nothing twice when the voice stops for a while in the middle', () => {
    const sound = player();
    sound.follow(1);
    const clock = play(sound, 1, 1);
    for (let i = 0; i < 90; i++) {
      context.currentTime += FRAME;
      sound.wait();
    }
    expect(started).toHaveLength(1);
    const heardTo = started[0]!.from + started[0]!.until! - started[0]!.at;
    // It went on for a moment, but not for all of the wait.
    expect(heardTo - clock).toBeGreaterThan(0.28);
    expect(heardTo - clock).toBeLessThan(0.36);
    play(sound, clock, 1);
    expect(started).toHaveLength(2);
    expect(started[1]!.from).toBeGreaterThanOrEqual(heardTo - 0.01);
    expect(started[1]!.from).toBeLessThan(heardTo + 0.03);
  });

  it('catches up without a jump when the clock goes slowly to stay with the voice, as on a phone', () => {
    const sound = player();
    let clock = 0;
    let furthest = 0;
    let at = 0;
    for (let i = 0; i < 60 * 29; i++) {
      sound.follow(clock);
      if (started.length > 0) furthest = Math.max(furthest, at - clock);
      context.currentTime += FRAME;
      if (started.length > 0) at += (speeds.at(-1) ?? 1) * FRAME;
      // A tenth slower, until it has waited 0.27 s, the most it does.
      clock += (i < 162 ? 0.9 : 1) * FRAME;
    }
    expect(started).toHaveLength(1);
    expect(speeds).toEqual([0.99, 1]);
    expect(furthest).toBeGreaterThan(0.2);
    expect(Math.abs(at - clock)).toBeLessThan(0.03);
  });

  it('goes on where the clock is once that is too far ahead', () => {
    const sound = player();
    sound.follow(1);
    play(sound, 1, 0.5);
    sound.follow(3);
    expect(started).toHaveLength(2);
    expect(started[0]!.until).toBeDefined();
    expect(started[1]!.from).toBeCloseTo(3, 5);
  });

  it('is in step where the loudspeaker is late, as over Bluetooth, and keeps its beginning where that is hardly late', () => {
    context.outputLatency = 0.25;
    const slow = player();
    slow.follow(1);
    const clock = play(slow, 1, 1);
    expect(started).toHaveLength(1);
    expect(stands() - 0.25).toBeCloseTo(clock, 5);
    started = [];
    context.outputLatency = 0.04;
    const quick = player();
    quick.follow(1);
    play(quick, 1, 0.1);
    expect(started).toMatchObject([{ from: 1 }]);
  });

  it('comes in later where it begins later in the file', () => {
    const early = player(0.5);
    early.follow(0);
    play(early, 0, 0.1);
    // Set for when it begins, half a second after the clock moves on from 0.
    expect(started).toHaveLength(1);
    expect(started[0]!.from).toBe(0);
    expect(started[0]!.at).toBeCloseTo(10 + FRAME + 0.5, 5);
    const late = player(0.5);
    late.follow(2);
    play(late, 2, 0.1);
    expect(started[1]!.from).toBeCloseTo(1.5, 5);
  });

  it('is silent while the browser allows no sound, and comes in where the clock is once it does', () => {
    context.state = 'suspended';
    const sound = player();
    sound.follow(1);
    let clock = play(sound, 1, 1);
    expect(started).toEqual([]);
    context.state = 'running';
    clock = play(sound, clock, 0.5);
    expect(started).toHaveLength(1);
    expect(started[0]!.from).toBeCloseTo(2, 1);
    // A call comes in, and ends.
    context.state = 'interrupted';
    clock = play(sound, clock, 0.2);
    expect(started[0]!.until).toBeDefined();
    context.state = 'running';
    play(sound, clock, 0.5);
    expect(started).toHaveLength(2);
    expect(started[1]!.from).toBeCloseTo(clock, 1);
  });

  it('stops, and can play the same again', () => {
    const sound = player();
    sound.follow(1);
    play(sound, 1, 0.5);
    sound.stop();
    sound.stop();
    expect(started[0]!.until).toBeCloseTo(10.5, 1);
    sound.follow(1);
    play(sound, 1, 0.5);
    expect(started.map((s) => s.from)).toEqual([1, 1]);
  });

  it('plays nothing after its end', () => {
    const sound = player();
    sound.follow(30.2);
    play(sound, 30.2, 0.5);
    expect(started).toEqual([]);
  });
});
