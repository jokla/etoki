import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toVtt } from '../src/captions/vtt.ts';
import { loadScript, ScriptError } from '../src/script/load.ts';
import { compileTimeline } from '../src/timing/compile.ts';
import { readingSpeedTimer, type WordTimer } from '../src/timing/word-timer.ts';

/** Every word lasts exactly one second, back to back, so expected times are easy to read. */
const oneSecondPerWord: WordTimer = {
  time: (words) => words.map((text, i) => ({ text, start: i, end: i + 1 })),
};

function timeline(beatsYaml: string, timer: WordTimer = oneSecondPerWord) {
  const script = loadScript(`
etoki: 1
title: Test
timing: { hold: 1s }
chapters:
  - id: one
    beats:
${beatsYaml}
`);
  return compileTimeline(script, timer);
}

describe('compileTimeline', () => {
  it('fires a Cue at the start of the word after it', () => {
    const t = timeline(`
      - id: a
        say: Frames go to the {detector pulse} detector.`);
    const beat = t.chapters[0]!.beats[0]!;
    expect(beat.cues).toEqual([{ target: 'detector', action: 'pulse', args: [], time: 4, beatId: 'a' }]);
    expect(beat.caption).toBe('Frames go to the detector.');
  });

  it('applies Cue offsets', () => {
    const t = timeline(`
      - id: a
        say: One {x pulse +0.5s} two {y pulse -250ms} three.`);
    expect(t.chapters[0]!.beats[0]!.cues.map((c) => c.time)).toEqual([1.5, 1.75]);
  });

  it('holds the settled frame after the narration, then starts the next Beat', () => {
    const t = timeline(`
      - id: a
        say: One two.
      - id: b
        say: Three.
        hold: 2.5s`);
    const [a, b] = t.chapters[0]!.beats;
    expect(a).toMatchObject({ start: 0, narrationEnd: 2, end: 3 });
    expect(b).toMatchObject({ start: 3, narrationEnd: 4, end: 6.5 });
    expect(b!.words[0]).toEqual({ text: 'Three.', start: 3, end: 4 });
    expect(t.duration).toBe(6.5);
  });

  it('uses a fixed duration for a Beat without narration', () => {
    const t = timeline(`
      - id: a
        duration: 4s`);
    expect(t.chapters[0]!.beats[0]).toMatchObject({ start: 0, end: 4, words: [], caption: '' });
  });

  it('collects every problem instead of stopping at the first', () => {
    let error: unknown;
    try {
      timeline(`
      - id: a
        say: Too long for its duration.
        duration: 1s
      - id: b
        say: Late {x pulse +9s} cue.
      - id: c
        say: Broken {x} cue.`);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ScriptError);
    const problems = (error as ScriptError).problems.join('\n');
    expect(problems).toMatch(/beat "a": duration 1s is shorter than its narration/);
    expect(problems).toMatch(/beat "b": Cue \{x pulse \+9s\} would fire .* outside the Beat/);
    expect(problems).toMatch(/beat "c": Cue \{x\} needs a target and an action/);
  });

  it('names Snapshots after the Beat unless given a name', () => {
    const t = timeline(`
      - id: a
        say: One.
        snapshot: true
      - id: b
        say: Two.
        snapshot: overview`);
    expect(t.chapters[0]!.beats.map((b) => b.snapshot)).toEqual(['a', 'overview']);
  });

  it('is deterministic for the month-one example', () => {
    const text = readFileSync(new URL('../examples/frame-scheduling/scripts/frame-scheduling.yaml', import.meta.url), 'utf8');
    const first = JSON.stringify(compileTimeline(loadScript(text)));
    const second = JSON.stringify(compileTimeline(loadScript(text)));
    expect(first).toBe(second);
    const parsed = JSON.parse(first);
    expect(parsed.duration).toBeGreaterThan(30);
    expect(parsed.duration).toBeLessThan(90);
  });
});

describe('readingSpeedTimer', () => {
  it('gives an average word 60 / wordsPerMinute seconds and pauses at punctuation', () => {
    const [a, b, c] = readingSpeedTimer({ wordsPerMinute: 150 }).time(['house', 'stops.', 'There']);
    expect(a).toEqual({ text: 'house', start: 0, end: 0.4 });
    expect(b!.start).toBe(0.4);
    expect(c!.start).toBeCloseTo(b!.end + 0.4, 3);
  });
});

describe('toVtt', () => {
  it('writes one caption per sentence with exact timestamps', () => {
    const t = timeline(`
      - id: a
        say: One two. Three.`);
    expect(toVtt(t)).toBe(['WEBVTT', '', '00:00:00.000 --> 00:00:02.000', 'One two.', '', '00:00:02.000 --> 00:00:03.000', 'Three.', ''].join('\n'));
  });

  it('splits long sentences', () => {
    const t = timeline(`
      - id: a
        say: aaaa bbbb cccc dddd`);
    const captions = toVtt(t, { maxChars: 9 }).split('\n').filter((l) => /^[a-d ]+$/.test(l));
    expect(captions).toEqual(['aaaa bbbb', 'cccc dddd']);
  });
});
