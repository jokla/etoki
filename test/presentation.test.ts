/** The Presentation, without a browser: stepping through a Script is a pure function of position. */
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { back, current as view, currentCue, jumpToChapter, next, start, tick } from '../src/presentation/player.ts';

const project = loadProject(join(import.meta.dirname, 'fixtures/two-beats/scripts/two-beats.yaml'));
const twoBeats = project.timeline;
const fps = project.settings.output.fps;
const [first, second] = twoBeats.chapters.flatMap((c) => c.beats);
const current = (timeline: typeof twoBeats, position: Parameters<typeof view>[1]) => view(timeline, position, fps);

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

  it('plays on with the clock and settles when the Beat has run its length', () => {
    const playing = next(twoBeats, start());
    const midway = tick(twoBeats, playing, 0.5);
    const view = current(twoBeats, midway);
    expect(view.phase).toBe('playing');
    expect(view.time).toBeCloseTo(first!.start + 0.5, 6);
    expect(current(twoBeats, tick(twoBeats, midway, 100))).toMatchObject({ phase: 'settled', time: settledTime(first!, fps) });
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

  it('jumps to a Chapter, ready at its first Beat', () => {
    expect(current(twoBeats, jumpToChapter(twoBeats, 'closing', start()))).toMatchObject({ beatId: 'second', phase: 'ready', time: second!.start });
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
