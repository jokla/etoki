/** The Presentation, without a browser: stepping through a Script is a pure function of position. */
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { animationEnds, frameRenderer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { DEFAULT_TRANSITION } from '../src/stage/state.ts';
import { loadProject } from '../src/project/load.ts';
import { autoplay, autoplayTurned, back, current as view, currentCue, holdLeft, jumpToBeat, playLength, jumpToChapter, next, playPause, progress, start, tick } from '../src/presentation/player.ts';

const project = loadProject(join(import.meta.dirname, 'fixtures/two-beats/scripts/two-beats.yaml'));
const twoBeats = project.timeline;
const fps = project.settings.output.fps;
const [first, second] = twoBeats.chapters.flatMap((c) => c.beats);
const current = (timeline: typeof twoBeats, position: Parameters<typeof view>[1]) => view(timeline, position, fps);
const ends = animationEnds(project.scene);
/** Captions off: a Beat settles when its animation ends. */
const pacing = { ends, captions: false };

describe('Presentation stepping', () => {
  it('starts ready on the first Beat, showing the frame before it plays', () => {
    expect(current(twoBeats, start())).toMatchObject({ beatId: 'first', phase: 'ready', time: first!.start });
  });

  it('plays a Beat on the first Next, then holds on its settled frame on the second', () => {
    const playing = next(twoBeats, start());
    expect(current(twoBeats, playing).phase).toBe('playing');
    const settled = next(twoBeats, playing);
    expect(current(twoBeats, settled)).toMatchObject({ beatId: 'first', phase: 'settled', time: settledTime(first!, fps) });
  });

  it('moves to the following Beat on Next from a settled frame, and stops after the last', () => {
    const settledFirst = next(twoBeats, next(twoBeats, start()));
    expect(current(twoBeats, next(twoBeats, settledFirst))).toMatchObject({ beatId: 'second', phase: 'playing' });
    const end = next(twoBeats, next(twoBeats, next(twoBeats, settledFirst)));
    expect(next(twoBeats, end)).toEqual(end);
    expect(current(twoBeats, end)).toMatchObject({ beatId: 'second', phase: 'settled', time: settledTime(second!, fps) });
  });

  it('plays on with the clock and settles as soon as the last animation has ended', () => {
    const playing = next(twoBeats, start());
    const midway = tick(twoBeats, playing, 0.1, pacing);
    const view = current(twoBeats, midway);
    expect(view.phase).toBe('playing');
    expect(view.time).toBeCloseTo(first!.start + 0.1, 6);
    const lastEnds = ends.get('first')! - first!.start;
    expect(lastEnds).toBeLessThan(first!.end - first!.start);
    expect(current(twoBeats, tick(twoBeats, playing, lastEnds - 0.01, pacing)).phase).toBe('playing');
    expect(current(twoBeats, tick(twoBeats, playing, lastEnds, pacing))).toMatchObject({ phase: 'settled', time: settledTime(first!, fps) });
  });

  it('with captions shown, plays on to the end of the narration so the karaoke highlight finishes, then skips the hold', () => {
    const captioned = { ends, captions: true };
    expect(ends.get('first')!).toBeLessThan(first!.narrationEnd);
    expect(playLength(twoBeats, start(), captioned)).toBeCloseTo(first!.narrationEnd - first!.start, 6);
    expect(first!.narrationEnd).toBeLessThan(first!.end);
    const playing = next(twoBeats, start());
    expect(tick(twoBeats, playing, first!.narrationEnd - first!.start - 0.01, captioned).phase).toBe('playing');
    expect(tick(twoBeats, playing, first!.narrationEnd - first!.start, captioned).phase).toBe('settled');
  });

  it('with the voice on, plays on to the end of the narration even without captions, so the speech is never cut', () => {
    const voiced = { ends, captions: false, voice: true };
    expect(playLength(twoBeats, start(), voiced)).toBeCloseTo(first!.narrationEnd - first!.start, 6);
    const playing = next(twoBeats, start());
    expect(tick(twoBeats, playing, first!.narrationEnd - first!.start - 0.01, voiced).phase).toBe('playing');
    expect(tick(twoBeats, playing, first!.narrationEnd - first!.start, voiced).phase).toBe('settled');
  });

  it('settles a Beat with no animation at once, and one whose animation runs past it at its end', () => {
    const playing = next(twoBeats, start());
    expect(tick(twoBeats, playing, 0, { ends: new Map([['first', first!.start]]), captions: false }).phase).toBe('settled');
    const long = { ends: new Map([['first', first!.end + 5]]), captions: false };
    expect(tick(twoBeats, playing, first!.end - first!.start - 0.01, long).phase).toBe('playing');
    expect(tick(twoBeats, playing, first!.end - first!.start, long).phase).toBe('settled');
  });

  it('steps Back to the previous Beat settled frame, or to the very start from the first Beat', () => {
    const inSecond = next(twoBeats, next(twoBeats, next(twoBeats, start())));
    expect(current(twoBeats, back(twoBeats, inSecond))).toMatchObject({ beatId: 'first', phase: 'settled' });
    expect(current(twoBeats, back(twoBeats, next(twoBeats, start())))).toMatchObject({ beatId: 'first', phase: 'ready' });
  });

  it("holds a Beat on the video's settled frame, before the next Beat's first-word Cue fires", () => {
    const settled = current(twoBeats, next(twoBeats, next(twoBeats, start())));
    expect(second!.cues[0]!.time).toBe(second!.start);
    expect(settled.time).toBeLessThan(second!.start);
    const svg = frameRenderer(project.scene)(settled.time);
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml') as unknown as Document;
    expect(doc.querySelector('[data-etoki-id="second-note"]')?.getAttribute('data-etoki-visibility')).toBe('hidden');
  });

  it("shows the Beat's last caption, fully coloured, on its settled frame, even when its animation ends early", () => {
    const settled = current(twoBeats, next(twoBeats, next(twoBeats, start())));
    const doc = new DOMParser().parseFromString(frameRenderer(project.scene)(settled.time), 'image/svg+xml') as unknown as Document;
    expect(doc.querySelector('[data-etoki-role="caption-band"]')!.textContent).toBe(first!.caption);
    expect([...doc.querySelectorAll('[data-etoki-role="spoken-word"]')].map((w) => w.textContent).join(' ')).toBe(first!.caption);
  });

  it('jumps to a Chapter, ready at its first Beat', () => {
    expect(current(twoBeats, jumpToChapter(twoBeats, 'closing', start()))).toMatchObject({ beatId: 'second', phase: 'ready', time: second!.start });
  });

  it('jumps to a Beat, ready to play it; an unknown Beat leaves the position alone', () => {
    expect(current(twoBeats, jumpToBeat(twoBeats, 'second', start()))).toMatchObject({ beatId: 'second', phase: 'ready' });
    const playing = next(twoBeats, start());
    expect(jumpToBeat(twoBeats, 'missing', playing)).toEqual(playing);
  });
});

describe('Presentation Pause', () => {
  const playing = tick(twoBeats, next(twoBeats, start()), 0.1, pacing);
  const paused = playPause(twoBeats, playing)!;

  it('stops the clock in the middle of a Beat, and continues from the same moment', () => {
    expect(paused).toMatchObject({ beat: 0, phase: 'playing', paused: true, elapsed: playing.elapsed });
    expect(tick(twoBeats, paused, 100, pacing)).toEqual(paused);
    expect(autoplay(twoBeats, paused, 100, pacing)).toEqual(paused);
    expect(current(twoBeats, paused)).toEqual(current(twoBeats, playing));
    const continued = playPause(twoBeats, paused)!;
    expect(continued).toEqual(playing);
    expect(tick(twoBeats, continued, 0.1, pacing).elapsed).toBeCloseTo(0.2, 6);
  });

  it('has nothing to pause before and after a Beat, so that Space or a tap steps on', () => {
    expect(playPause(twoBeats, start())).toBeUndefined();
    expect(playPause(twoBeats, next(twoBeats, playing))).toBeUndefined();
  });

  it('cannot pause at the end of the last Beat, which has no wait, nor of any Beat with Autoplay off', () => {
    const last = next(twoBeats, next(twoBeats, next(twoBeats, next(twoBeats, start()))));
    expect(playPause(twoBeats, last, true)).toBeUndefined();
    expect(playPause(twoBeats, next(twoBeats, playing))).toBeUndefined();
  });

  it('is ended by turning Autoplay on; turning it off ends only the Pause of a wait', () => {
    const waited = playPause(twoBeats, next(twoBeats, playing), true)!;
    expect(autoplayTurned(paused, true)).toEqual(playing);
    expect(autoplayTurned(paused, false)).toEqual(paused);
    expect(autoplayTurned(waited, false)).toEqual(next(twoBeats, playing));
  });

  it('is ended by Next, which settles the Beat, by Back, Home and by the jumps', () => {
    for (const to of [next(twoBeats, paused), back(twoBeats, paused), start(), jumpToBeat(twoBeats, 'second', paused), jumpToChapter(twoBeats, 'closing', paused)]) expect(to.paused).toBeFalsy();
    expect(next(twoBeats, paused).phase).toBe('settled');
  });

  it('pauses Autoplay\u2019s wait, and continues it with the same seconds left', () => {
    const waiting = autoplay(twoBeats, next(twoBeats, playing), 0.5, pacing);
    const waited = playPause(twoBeats, waiting, true)!;
    expect(waited).toMatchObject({ beat: 0, phase: 'settled', paused: true });
    expect(autoplay(twoBeats, waited, 100, pacing)).toEqual(waited);
    const continued = playPause(twoBeats, waited, true)!;
    expect(continued).toEqual(waiting);
    expect(holdLeft(twoBeats, continued)).toBeCloseTo(first!.end - first!.narrationEnd - 0.5, 6);
  });
});

describe('Presentation autoplay', () => {
  it('plays a ready Beat, settles it when its animation ends, holds for the rest of its length, then plays the next', () => {
    const playing = autoplay(twoBeats, start(), 0, pacing);
    expect(playing).toMatchObject({ beat: 0, phase: 'playing' });
    const settled = autoplay(twoBeats, playing, ends.get('first')! - first!.start, pacing);
    expect(settled.phase).toBe('settled');
    const length = first!.end - first!.start;
    expect(holdLeft(twoBeats, settled)).toBeCloseTo(length - (ends.get('first')! - first!.start), 6);
    const holding = autoplay(twoBeats, settled, holdLeft(twoBeats, settled) - 0.01, pacing);
    expect(current(twoBeats, holding)).toMatchObject({ beatId: 'first', phase: 'settled' });
    expect(current(twoBeats, autoplay(twoBeats, holding, 0.01, pacing))).toMatchObject({ beatId: 'second', phase: 'playing' });
  });

  it("waits only the Beat's hold after one that was skipped, or gone back to before Autoplay was turned on", () => {
    const hold = first!.end - first!.narrationEnd;
    const playing = next(twoBeats, start());
    const skipped = next(twoBeats, playing);
    const backed = back(twoBeats, next(twoBeats, skipped));
    for (const settled of [skipped, backed]) expect(holdLeft(twoBeats, settled)).toBeCloseTo(hold, 6);
    // Skipped with less than that left, it waits no longer for it.
    const late = next(twoBeats, { ...playing, elapsed: first!.end - first!.start - hold / 2 });
    expect(holdLeft(twoBeats, late)).toBeCloseTo(hold / 2, 6);
  });

  it('plays the Beat before again with Back, and stays on the last Beat', () => {
    const inSecond = next(twoBeats, next(twoBeats, next(twoBeats, start())));
    // Back plays the Beat before again: its settled frame would stand still and silent for as long as the Beat is.
    for (const from of [inSecond, playPause(twoBeats, inSecond, true)!]) {
      const again = back(twoBeats, from, true);
      expect(again).toEqual({ beat: 0, phase: 'ready', elapsed: 0 });
      expect(autoplay(twoBeats, again, 0.1, pacing)).toEqual({ beat: 0, phase: 'playing', elapsed: 0 });
    }
    const backed = back(twoBeats, inSecond);
    const last = next(twoBeats, next(twoBeats, backed));
    expect(current(twoBeats, last)).toMatchObject({ beatId: 'second', phase: 'settled' });
    expect(current(twoBeats, autoplay(twoBeats, last, 100, pacing))).toMatchObject({ beatId: 'second', phase: 'settled' });
  });
});

describe('Presentation progress', () => {
  it('asks to play, counts the Cues still to come while animating, then says what Next does', () => {
    expect(progress(twoBeats, start())).toEqual({ step: 'play', cues: 1, fired: 0 });
    const playing = next(twoBeats, start());
    expect(progress(twoBeats, playing)).toEqual({ step: 'wait', cues: 1, fired: 0 });
    const cueAt = first!.cues[0]!.time - first!.start;
    expect(progress(twoBeats, tick(twoBeats, playing, cueAt, pacing))).toEqual({ step: 'wait', cues: 1, fired: 1 });
    const settled = next(twoBeats, playing);
    expect(progress(twoBeats, settled)).toEqual({ step: 'next', cues: 1, fired: 1 });
    expect(progress(twoBeats, next(twoBeats, next(twoBeats, settled))).step).toBe('end');
  });
});

describe('Beat animation ends', () => {
  it('end a transition after the last Cue of each Beat', () => {
    expect(ends.get('first')).toBeCloseTo(first!.cues[0]!.time + DEFAULT_TRANSITION, 6);
    expect(ends.get('second')).toBeCloseTo(second!.cues[0]!.time + DEFAULT_TRANSITION, 6);
  });

  it("last as long as a Component says, such as a timeline's play over its clock range", () => {
    const example = loadProject(join(import.meta.dirname, '../examples/frame-scheduling/scripts/frame-scheduling.yaml'));
    const beat = example.timeline.chapters.flatMap((c) => c.beats).find((b) => b.id === 'first-frame')!;
    const play = beat.cues.find((c) => c.action === 'play')!;
    // 0 ms..16.7 ms at the example's time scale of 60: about one second of video.
    expect(animationEnds(example.scene).get('first-frame')).toBeCloseTo(play.time + 0.0167 * 60, 6);
  });
});

describe("Presentation current Cue", () => {
  it("names the last Cue that has fired in the Beat, or none before the first", () => {
    const cue = first!.cues[0]!;
    const view = current(twoBeats, start());
    expect(currentCue(twoBeats, { ...view, time: first!.start })).toBeUndefined();
    expect(currentCue(twoBeats, { ...view, time: cue.time })).toMatchObject({ target: cue.target, action: cue.action });
    expect(currentCue(twoBeats, current(twoBeats, next(twoBeats, next(twoBeats, start()))))).toMatchObject({ target: cue.target });
  });
});
