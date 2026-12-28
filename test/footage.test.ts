import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BufferSource, Input, MP4 } from 'mediabunny';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FootageFrame } from '../src/components/footage.ts';
import { animationEnds, frameRenderer, layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { readMp4 } from '../src/project/mp4.ts';
import { ProjectError } from '../src/project/problems.ts';
import { pixelsAt } from './support/pixels.ts';

const fixtures = join(import.meta.dirname, 'fixtures');
const footage = join(fixtures, 'footage/scripts/footage.yaml');
const marks = join(fixtures, 'footage/scripts/marks.yaml');
const states = join(fixtures, 'footage/scripts/states.yaml');
const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-footage-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const cueTime = (script: string, target: string, action: string) =>
  loadProject(script).timeline.chapters.flatMap((c) => c.beats).flatMap((b) => b.cues).find((c) => c.target === target && c.action === action)!.time;
const settled = (script: string, beatId: string) => {
  const project = loadProject(script);
  return settledTime(project.timeline.chapters.flatMap((c) => c.beats).find((b) => b.id === beatId)!, project.scene.output.fps);
};

/** A copy of the fixture project with its footage Script changed. */
function edited(name: string, change: (script: string) => string): string {
  const dir = join(work, name);
  cpSync(join(fixtures, 'footage'), dir, { recursive: true });
  const file = join(dir, 'scripts/footage.yaml');
  writeFileSync(file, change(readFileSync(file, 'utf8')));
  return file;
}
const problemsOf = (script: string): string[] => {
  try {
    loadProject(script);
  } catch (error) {
    if (error instanceof ProjectError) return [...error.problems];
    throw error;
  }
  return [];
};

describe('frame layers', () => {
  const layersAt = (script: string, time: number) => layerRenderer(loadProject(script).scene)(time);
  const picture = (script: string, time: number) => layersAt(script, time).find((l): l is PictureLayer => l.kind === 'picture');

  it('gives a stage without pictures as one layer, the same SVG as the frame function', () => {
    for (const script of ['one-beat/scripts/one-beat.yaml', 'graph/scripts/graph.yaml', 'areas/scripts/areas.yaml']) {
      const { scene } = loadProject(join(fixtures, script));
      for (const time of [0, 0.5, 1.3]) expect(layerRenderer(scene)(time)).toEqual([{ kind: 'svg', svg: frameRenderer(scene)(time) }]);
    }
  });

  it('puts the picture between the background and the shapes listed after it, with the caption band last', () => {
    const layers = layersAt(footage, settled(footage, 'a') - 1);
    expect(layers.map((l) => l.kind)).toEqual(['svg', 'picture', 'svg']);
    const [below, , above] = layers as [{ svg: string }, PictureLayer, { svg: string }];
    expect(below.svg).toContain('fill="#ffffff"');
    expect(below.svg).not.toContain('caption-band');
    expect(below.svg).not.toContain('data-etoki-id="note"');
    expect(above.svg).toContain('data-etoki-id="note"');
    expect(above.svg).toMatch(/data-etoki-role="caption-band".*<text.*<\/g><\/svg>$/);
    // Only the lowest layer has the background, or it would cover the picture.
    expect(above.svg).not.toContain('<rect width="640" height="360"');
  });

  it('keeps shapes listed before the picture under it', () => {
    const script = edited('under', (s) => s.replace(/stage:\n/, 'stage:\n  - { id: under, component: callout, area: { width: 0.5 }, params: { text: Under } }\n').replace('visible: true', 'area: { x: 0.5, width: 0.5 }\n    visible: true'));
    const layers = layersAt(script, 0.1) as [{ svg: string }, PictureLayer, { svg: string }];
    expect(layers[0].svg).toContain('data-etoki-id="under"');
    expect(layers[2].svg).not.toContain('data-etoki-id="under"');
  });

  it('stands on the first frame until the first play, then plays at normal speed, at any time in any order', () => {
    const play = cueTime(footage, 'clip', 'play');
    const { scene } = loadProject(footage);
    const layers = layerRenderer(scene);
    const clipTime = (time: number) => ((layers(time).find((l) => l.kind === 'picture') as PictureLayer).data as FootageFrame).time;
    expect(clipTime(play + 1.5)).toBeCloseTo(1.5, 6);
    expect(clipTime(0)).toBe(0);
    expect(clipTime(play + 0.25)).toBeCloseTo(0.25, 6);
    expect(clipTime(play)).toBe(0);
  });

  it('gives the picture the opacity of appear, hide and dim, and leaves it out while hidden', () => {
    expect(picture(states, settled(states, 'before'))).toBeUndefined();
    expect(picture(states, cueTime(states, 'clip', 'appear') + 0.2)?.opacity).toBeCloseTo(0.5, 6);
    expect(picture(states, settled(states, 'shown'))?.opacity).toBe(1);
    expect(picture(states, settled(states, 'dimmed'))?.opacity).toBeCloseTo(0.3, 6);
    expect(picture(states, settled(states, 'cleared'))?.opacity).toBe(1);
    expect(picture(states, settled(states, 'hidden'))).toBeUndefined();
  });

  it('moves the picture with the camera, inside the stage', () => {
    expect(picture(states, settled(states, 'shown'))).toMatchObject({ box: { x: 320, y: 153, width: 320, height: 153 }, clip: { x: 0, y: 0, width: 640, height: 306 } });
    // Focused with a quarter of its size around it, it fills two thirds of the stage, centred.
    const { box } = picture(states, settled(states, 'focused'))!;
    expect(box.x).toBeCloseTo(640 / 6, 3);
    expect(box.y).toBeCloseTo(306 / 6, 3);
    expect(box.width).toBeCloseTo((640 * 2) / 3, 3);
  });
});

describe('playing to Marks', () => {
  const { scene } = loadProject(marks);
  const layers = layerRenderer(scene);
  const clipTime = (time: number) => ((layers(time).find((l) => l.kind === 'picture') as PictureLayer).data as FootageFrame).time;
  const plays = scene.timeline.chapters[0]!.beats.flatMap((b) => b.cues).map((c) => c.time);

  it('stands at `start`, plays to each Mark at normal speed and freezes there', () => {
    expect(clipTime(0)).toBe(0.5);
    expect(clipTime(plays[0]! + 0.2)).toBeCloseTo(0.7, 6);
    expect(clipTime(plays[0]! + 0.6)).toBe(1);
    expect(clipTime(plays[1]! + 0.2)).toBeCloseTo(1.2, 6);
    expect(clipTime(plays[2]! + 0.1)).toBeCloseTo(1.6, 6);
  });

  it('ends every Beat on a frozen frame', () => {
    expect(['one', 'talk', 'two', 'rest'].map((beat) => clipTime(settled(marks, beat)))).toEqual([1, 1, 1.5, 2]);
  });

  it('carries on from where it stands when a play interrupts another', () => {
    const script = edited('interrupted', (s) => s.replace('file: ../assets/frame-numbers.mp4', 'file: ../assets/frame-numbers.mp4, marks: { half: 1s }').replace('{clip play}', '{clip play half} {clip play +0.5s}'));
    const at = cueTime(script, 'clip', 'play');
    const frames = layerRenderer(loadProject(script).scene);
    const time = (t: number) => ((frames(t).find((l) => l.kind === 'picture') as PictureLayer).data as FootageFrame).time;
    expect(time(at + 0.75)).toBeCloseTo(0.75, 6);
    expect(time(at + 1.4)).toBeCloseTo(1.4, 6);
  });

  it('settles a Beat in the Presentation when its video freezes', () => {
    const ends = animationEnds(scene);
    expect(ends.get('one')).toBeCloseTo(plays[0]! + 0.5, 6);
    expect(ends.get('two')).toBeCloseTo(plays[1]! + 0.5, 6);
    expect(ends.get('rest')).toBeCloseTo(plays[2]! + 0.5, 6);
  });
});

describe('checking Footage', () => {
  /** Problems of the marks Script after replacing some text. */
  const changed = (name: string, ...pairs: [string, string][]) => {
    const dir = join(work, name);
    cpSync(join(fixtures, 'footage'), dir, { recursive: true });
    const file = join(dir, 'scripts/marks.yaml');
    let text = readFileSync(file, 'utf8');
    for (const [from, to] of pairs) {
      expect(text).toContain(from);
      text = text.replace(from, to);
    }
    writeFileSync(file, text);
    return problemsOf(file).map((p) => p.replace('scripts/marks.yaml: ', ''));
  };

  it('suggests the closest Mark for an unknown one', () => {
    expect(changed('typo', ['play second', 'play secnd'])).toEqual(['beat "two": Cue {clip play}: there is no Mark "secnd"; did you mean "second"? (Marks: first, second)']);
    expect(changed('far', ['play second', 'play zebra'])).toEqual(['beat "two": Cue {clip play}: there is no Mark "zebra" (Marks: first, second)']);
    expect(changed('speed', ['play second', 'play second 2s'])).toEqual([expect.stringContaining('it plays at normal speed, so leave out "2s"')]);
  });

  it('says by how much a video plays past its Beat, and that much more hold fixes it', () => {
    const [problem, ...others] = changed('long', ['first: 1s', 'first: 0.6s'], ['second: 1.5s', 'second: 0.7s'], ['title: Marks', 'title: Marks\ntiming: { hold: 0s }']);
    expect(others).toEqual([]);
    expect(problem).toMatch(/^beat "rest": "clip": the video still plays when the Beat ends, for \d(\.\d+)?s more; add that much to the Beat's "hold"/);
    const more = /for ([\d.]+s) more/.exec(problem!)![1]!;
    expect(changed('long-fixed', ['first: 1s', 'first: 0.6s'], ['second: 1.5s', 'second: 0.7s'], ['title: Marks', 'title: Marks\ntiming: { hold: 0s }'], ['the rest."', `the rest.", hold: ${more}`])).toEqual([]);
  });

  it('checks a play at the very end of a Beat against that Beat', () => {
    const hold: [string, string] = ['title: Marks', 'title: Marks\ntiming: { hold: 0s }'];
    const last = changed('at-the-end', hold, ['first: 1s', 'first: 0.6s'], ['second: 1.5s', 'second: 0.7s'], ['And {clip play} the rest.', 'And the rest. {clip play}']);
    expect(last).toEqual([expect.stringMatching(/^beat "rest": "clip": the video still plays when the Beat ends, for 1\.3\d*s more/)]);
    const between = changed('between', hold, ['Play {clip play first} to one.', 'Play to one. {clip play first}'], ['And {clip play} the rest.', 'And the rest.']);
    expect(between[0]).toMatch(/^beat "one": "clip": the video still plays when the Beat ends, for 0\.5\d*s more/);
  });

  it('refuses to go back to an earlier Mark', () => {
    expect(changed('back', ['play second', 'play first'], ['play first', 'play second'])).toEqual(['beat "two": "clip": {play first} goes back: the Mark is at 1s and the video already stands at 1.5s; Footage only plays forwards, so play to a later Mark, or show the earlier moment with a second Footage instance']);
  });

  it('names a Mark or start past the end of the file', () => {
    expect(changed('outside', ['second: 1.5s', 'second: 3s'], ['start: 0.5s', 'start: 2500ms'])).toEqual([
      'stage "clip": params.start: 2500ms is past the end of the video, which is 2s long',
      'stage "clip": params.marks.second: 3s is past the end of the video, which is 2s long',
    ]);
  });

  it('names what is wrong with a file that is not an H.264 MP4, and how to convert it', () => {
    const video = readFileSync(join(fixtures, 'footage/assets/frame-numbers.mp4'));
    const withFile = (name: string, bytes: Uint8Array | string) => {
      const script = edited(name, (s) => s);
      writeFileSync(join(work, name, 'assets/frame-numbers.mp4'), bytes);
      return problemsOf(script);
    };
    expect(withFile('text', 'not a video at all')).toEqual([
      `scripts/footage.yaml: stage "clip": params.file: "../assets/frame-numbers.mp4" is not an MP4 file; Footage must be an MP4 with H.264 video, so convert it, in the Script's folder, with: ffmpeg -i "../assets/frame-numbers.mp4" -c:v libx264 -pix_fmt yuv420p -c:a aac "../assets/frame-numbers-h264.mp4"`,
    ]);
    expect(withFile('empty', '')).toEqual([expect.stringContaining('has no index')]);
    expect(withFile('cut-off', video.subarray(0, 3000))).toEqual([expect.stringMatching(/has no index|is not an MP4/)]);
    expect(withFile('hevc', Buffer.from(video.toString('latin1').replace(/avc1(?=\0)/g, 'hvc1'), 'latin1'))).toEqual([expect.stringContaining('holds H.265 (HEVC) video')]);
  });

  it('reads the same length as the decoder does', async () => {
    const file = join(fixtures, 'footage/assets/frame-numbers.mp4');
    const track = (await new Input({ formats: [MP4], source: new BufferSource(readFileSync(file)) }).getPrimaryVideoTrack())!;
    expect(readMp4(file)).toEqual({ ok: true, duration: await track.computeDuration() });
  });

  it('reads where the sound begins, if that is later than the video', () => {
    const read = (name: string) => readMp4(join(fixtures, 'footage/assets', name));
    expect(read('frame-tones.mp4')).toEqual({ ok: true, duration: 2, sound: true });
    // The encoder puts 1024 samples of silence before the sound.
    expect(read('frame-tones-late.mp4')).toEqual({ ok: true, duration: 2, sound: true, soundBegins: expect.closeTo(0.5 - 1024 / 44100, 2) });
  });

  it('names a file that does not exist, and where it looked', () => {
    const script = edited('missing', (s) => s.replace('frame-numbers', 'nothing'));
    expect(problemsOf(script)).toEqual(['scripts/footage.yaml: stage "clip": params.file: file "../assets/nothing.mp4" not found (looked for assets/nothing.mp4)']);
  });

  it('lets shapes lie over the video but not under it', () => {
    expect(problemsOf(footage)).toEqual([]);
    const script = edited('hidden-note', (s) => {
      const clip = /  - id: clip[\s\S]*?mp4 }\n/.exec(s)![0];
      return s.replace(clip, '').replace('chapters:', `${clip}chapters:`);
    });
    expect(problemsOf(script)).toEqual([expect.stringContaining('"clip" is drawn over "note", which is on screen in the same place; list "note" after "clip" in the stage')]);
  });
});

/** The bundled CLI, end to end, in the pinned browser. */
describe('rendering Footage', () => {
  const render = (script: string, out: string, ...args: string[]) => spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', join(work, out), '--only', 'video,clips', ...args], { encoding: 'utf8' });
  // The 16:9 clip fits the 640 by 306 stage whole: 544 wide, 48 from the left; its 8 columns are 68 wide.
  const columns = Array.from({ length: 8 }, (_, bit) => [48 + 68 * (bit + 0.5), 60] as const);

  beforeAll(() => {
    const result = render(footage, 'first');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  }, 60_000);

  it('shows the expected frame of the clip in every output frame, with the callout over it', async () => {
    const play = cueTime(footage, 'clip', 'play');
    // The callout's card starts at the middle of the stage's lower half; its top left corner area is plain card colour.
    const card = [200, 220] as const;
    const frames = await pixelsAt(join(work, 'first/footage.mp4'), [...columns, card]);
    const shown = frames.map((f) => columns.reduce((n, _, bit) => n + (f[bit]![0] > 127 ? 2 ** bit : 0), 0));
    const expected = frames.map((_, i) => Math.min(59, Math.max(0, Math.floor((i / 30 - play) * 30 + 0.03))));
    expect(shown).toEqual(expected);
    // The clip must have both played and ended, or this proves little.
    expect(expected).toContain(1);
    expect(expected.filter((n) => n === 59).length).toBeGreaterThan(3);
    // #eef2f8, the card's colour, once the note is in.
    const [r, g, b] = frames.at(-1)![columns.length]!;
    expect(Math.abs(r - 0xee) + Math.abs(g - 0xf2) + Math.abs(b - 0xf8)).toBeLessThan(15);
  }, 60_000);

  it('gives byte-identical files on a second render', () => {
    expect(render(footage, 'second').status).toBe(0);
    for (const file of ['footage.mp4', '01-intro.mp4', '01-intro.png']) {
      expect(readFileSync(join(work, 'second', file)).equals(readFileSync(join(work, 'first', file))), file).toBe(true);
    }
  }, 60_000);

  it('shows appear, dim, focus and hide in the pixels', async () => {
    expect(render(states, 'states', '--no-captions').status).toBe(0);
    // The middle of the clip's own area, and the middle of the stage, which only the focused clip reaches.
    const frames = await pixelsAt(join(work, 'states/states.mp4'), [[480, 230], [300, 140]]);
    const grey = (beat: string, point: number) => frames[Math.floor(settled(states, beat) * 30)]![point]![0];
    const near = (value: number, wanted: number) => expect(Math.abs(value - wanted), `${value} is not near ${wanted}`).toBeLessThan(6);
    near(grey('before', 0), 255);
    near(grey('shown', 0), 0);
    near(grey('shown', 1), 255);
    near(grey('dimmed', 0), 255 * 0.7);
    near(grey('cleared', 0), 0);
    near(grey('focused', 1), 0);
    near(grey('hidden', 1), 255);
  }, 60_000);

  it('freezes on each Mark, with `cover` filling the stage', async () => {
    expect(render(marks, 'marks', '--no-captions').status).toBe(0);
    // Filling 640 by 306 with a 16:9 video keeps its full width: 8 columns of 80, from the very edge.
    const frames = await pixelsAt(join(work, 'marks/marks.mp4'), [...Array.from({ length: 8 }, (_, bit) => [80 * (bit + 0.5), 5] as const), [2, 300]]);
    const number = (f: number) => frames[f]!.slice(0, 8).reduce((n, [r], bit) => n + (r > 127 ? 2 ** bit : 0), 0);
    expect(number(0)).toBe(15);
    expect(['one', 'talk', 'two', 'rest'].map((beat) => number(Math.floor(settled(marks, beat) * 30)))).toEqual([30, 30, 45, 59]);
    // Frame 30 is black in its first column, and the background is white.
    expect(frames[Math.floor(settled(marks, 'one') * 30)]![8]![0]).toBeLessThan(20);
  }, 60_000);
});
