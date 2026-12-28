/** When Footage's sound starts, stops and is put right, on a clock that the test moves. */
import { beforeEach, describe, expect, it } from 'vitest';
import { soundPlayer } from '../src/picture/file-sound.ts';

let context: { state: string; currentTime: number };
/** What was started: where in the file, when on the context's clock, and when it was stopped. */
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
const player = () => soundPlayer({ duration: 30 } as AudioBuffer, 1, () => context as unknown as AudioContext);

describe("Footage's sound", () => {
  it('starts once where the clock is, and is left alone while it keeps up', () => {
    const sound = player();
    for (let i = 0; i < 120; i++) {
      // The Beat's clock is a little uneven.
      sound.follow(1 + i / 60 + (i % 2) * 0.03);
      context.currentTime += 1 / 60;
    }
    expect(started).toEqual([{ from: 1, at: 10 }]);
    expect(speeds).toEqual([]);
  });

  it('catches up without a jump when the clock waits for a voice that starts late, as on a phone', () => {
    const sound = player();
    let clock = 0;
    let furthest = 0;
    let stands = 0;
    for (let i = 0; i < 60 * 29; i++) {
      sound.follow(clock);
      furthest = Math.max(furthest, stands - clock);
      context.currentTime += 1 / 60;
      stands += (speeds.at(-1) ?? 1) / 60;
      // A tenth slower, until it has waited 0.27 s, the most it does.
      clock += (i < 162 ? 0.9 : 1) / 60;
    }
    expect(started).toHaveLength(1);
    expect(speeds).toEqual([0.99, 1]);
    expect(furthest).toBeGreaterThan(0.22);
    expect(Math.abs(stands - clock)).toBeLessThan(0.02);
  });

  it('starts again where the clock is once it is too far from it', () => {
    const sound = player();
    sound.follow(1);
    context.currentTime = 10.5;
    sound.follow(1.1);
    expect(started.map((s) => [s.from, s.at])).toEqual([[1, 10], [1.1, 10.5]]);
    expect(started[0]!.until).toBeCloseTo(10.5, 1);
    expect(started[1]!.until).toBeUndefined();
  });

  it('is silent while the browser allows no sound, and comes in where the clock is once it does', () => {
    context.state = 'suspended';
    const sound = player();
    sound.follow(1);
    expect(started).toEqual([]);
    context.state = 'running';
    sound.follow(2.5);
    expect(started).toEqual([{ from: 2.5, at: 10 }]);
    // A call comes in, and ends.
    context.state = 'interrupted';
    sound.follow(2.6);
    expect(started[0]!.until).toBeDefined();
    context.state = 'running';
    sound.follow(2.7);
    expect(started.map((s) => s.from)).toEqual([2.5, 2.7]);
  });

  it('stops, and can play the same again', () => {
    const sound = player();
    sound.follow(1);
    sound.stop();
    sound.stop();
    expect(started[0]!.until).toBeCloseTo(10, 1);
    sound.follow(1);
    expect(started).toHaveLength(2);
  });

  it('plays nothing after its end', () => {
    player().follow(30);
    expect(started).toEqual([]);
  });
});
