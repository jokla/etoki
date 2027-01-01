/** `sound` in a project: what it may say, when the Bed plays, which Sound effects there are, and that nothing changes without it. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { encodeWav } from '../src/sound/recording.ts';
import { readingSpeedTimer, type WordTimer } from '../src/timing/word-timer.ts';
import { silence } from '../src/sound/dsp.ts';
import { problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-sound-project-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const SCRIPT = `
etoki: 1
title: Sound
stage:
  - { id: a, component: callout, area: { height: 0.3 }, params: { text: First } }
  - { id: b, component: callout, area: { y: 0.35, height: 0.3 }, params: { text: Second } }
  - { id: c, component: callout, area: { y: 0.7, height: 0.3 }, params: { text: Third } }
chapters:
  - id: one
    beats:
      - { id: first, say: "Here is {a appear} the first of all of our notes, and it stays for a while." }
  - id: two
    beats:
      - { id: second, say: "And {b appear} here is {c appear} the rest of them, one after the other." }
`;
let count = 0;
const project = (settings: string, script = SCRIPT, files: Record<string, string | Uint8Array> = {}) => writeProject(join(work, String(++count)), { script, settings, files });
const edit = (...pairs: [string, string][]) => pairs.reduce((text, [a, b]) => {
  expect(text).toContain(a);
  return text.replace(a, b);
}, SCRIPT);
const heard = (script: string) => loadProject(script).sound!.effects.map((e) => `${e.beatId} ${e.effect}`);
/** With a voice, whose timing is only guessed here: nothing in this file needs the voice model. */
const VOICE = 'voice: { name: af_heart }\n';
const BED = `${VOICE}sound: { bed: { score: analog-synth-pulse } }`;
const EFFECTS = `${VOICE}sound: { effects: { engine: sfz } }`;

describe('without sound in etoki.yaml', () => {
  it('hints and sound Cues change nothing', () => {
    const plain = loadProject(project(''));
    const hinted = loadProject(project('', edit(['  - id: two\n', '  - id: two\n    music: { mood: bright }\n'], ['id: second,', 'id: second, music: { density: silent, reveal: big },'], ['And {b appear}', 'And {sound pop} {b appear}'])));
    expect(plain.sound).toBeUndefined();
    expect(hinted.sound).toBeUndefined();
    const { chapters: a, ...restA } = plain.timeline;
    const { chapters: b, ...restB } = hinted.timeline;
    expect(restB).toEqual(restA);
    expect(b.map((c) => c.beats.map(({ sounds: _, ...beat }) => beat))).toEqual(a.map((c) => c.beats));
    expect(hinted.scene.timeline.duration).toBe(plain.scene.timeline.duration);
  });

  it('they are still checked', () => {
    expect(problemsOf(project('', edit(['And {b appear}', 'And {sound pops} {b appear}']))).join()).toMatch(/Sound effect "pops".*"pop"/);
    expect(problemsOf(project('', edit(['And {b appear}', 'And {sound pop loud} {b appear}']))).join()).toMatch(/sound pop/);
    expect(problemsOf(project('', edit(['  - id: two\n', '  - id: two\n    music: { mood: gloomy }\n']))).join()).toMatch(/calm, curious, tense, bright, lively, resolve/);
  });
});

describe('a Bed', () => {
  it('lands after the last word, and holds the last Beat until it is silent', () => {
    const plain = loadProject(project('')).timeline;
    const { sound, timeline } = loadProject(project(BED));
    const { plan } = sound!.bed!;
    const last = plain.chapters.at(-1)!.beats.at(-1)!.words.at(-1)!.end;
    expect(plan.cadence).toBeCloseTo(last + 0.25, 3);
    expect(timeline.duration).toBeCloseTo(plan.silent + 0.4, 3);
    expect(timeline.duration).toBeGreaterThan(plain.duration);
    expect(timeline.chapters.at(-1)!.beats.at(-1)!.end).toBe(timeline.duration);
    expect(timeline.chapters[0]).toEqual(plain.chapters[0]);
  });

  it('lands after the last Beat when there is no voice, for the words are only read', () => {
    const plain = loadProject(project('')).timeline;
    const { plan } = loadProject(project(BED.replace(VOICE, ''))).sound!.bed!;
    expect(plan.speech).toEqual([]);
    expect(plan.cadence).toBeCloseTo(plain.duration + 0.25, 3);
  });

  it('takes its mood from the Chapter, and from a Beat on that has its own', () => {
    const { sound, timeline } = loadProject(project(BED, edit(['  - id: two\n', '  - id: two\n    music: { section: starlight }\n'])));
    expect(sound!.bed!.plan.moods[1]).toMatchObject({ section: 'starlight', start: timeline.chapters[1]!.start });
    const beat = loadProject(project(BED, edit(['id: second,', 'id: second, music: { mood: lively, reveal: big },']))).sound!.bed!.plan;
    expect(beat.moods.at(-1)).toMatchObject({ id: 'second', mood: 'lively' });
  });

  it('leads up to the first word of a Beat that is a reveal, and says when there is no time to', () => {
    const { sound, timeline, advice } = loadProject(project(BED, edit(['id: second,', 'id: second, music: { reveal: medium },'])));
    const word = timeline.chapters[1]!.beats[0]!.words[0]!.start;
    if (word >= 4) expect(sound!.bed!.plan.reveals).toEqual([{ at: word, id: 'second', size: 'medium' }]);
    else expect(advice.join()).toMatch(/"second": music\.reveal does nothing here/);
    // A silent Beat that opens the explainer is no music that could lead up to anything.
    const logo = loadProject(project(BED, edit(['      - { id: first,', '      - { id: logo, say: "{c appear}", duration: 6s, music: { density: silent } }\n      - { id: first, music: { reveal: big },'])));
    expect(logo.sound!.bed!.plan.reveals).toEqual([]);
    expect(logo.advice.join()).toMatch(/"first": music\.reveal does nothing here, for less than 4 s of music/);
    expect(problemsOf(project(BED, edit(['id: second,', 'id: second, music: { reveal: huge },']))).join()).toMatch(/"small", "medium" or "big"/);
  });

  it('tells what is wrong with its settings', () => {
    const wrong = (bed: string) => problemsOf(project(`sound: { bed: ${bed} }`, SCRIPT, { 'music/bad.yaml': 'etoki-score: 1\nname: bad\n', 'music/song.wav': encodeWav(silence(48000)) })).join('\n');
    expect(wrong('{ score: minimal-pinao }')).toMatch(/did you mean "minimal-piano"/);
    expect(wrong('{ score: music/none.yaml }')).toMatch(/music\/none\.yaml.*not found/);
    expect(wrong('{ score: music/bad.yaml }')).toMatch(/music\/bad\.yaml: bpm/);
    expect(wrong('{ file: music/song.mp3 }')).toMatch(/ffmpeg/);
    expect(wrong('{ score: minimal-piano, file: music/song.wav }')).toMatch(/score.*file|file.*score/);
    expect(wrong('{ score: minimal-piano, key: A minor }')).toMatch(/major key/);
    expect(wrong('{ file: music/song.wav }')).toBe('');
    expect(problemsOf(project(BED, edit(['  - id: two\n', '  - id: two\n    music: { section: starlihgt }\n']))).join()).toMatch(/did you mean "starlight"/);
  });
});

describe('finished music', () => {
  it('that cannot be played is a problem before anything is made', () => {
    const with_ = (bytes: Uint8Array) => problemsOf(project('sound: { bed: { file: music.wav } }', SCRIPT, { 'music.wav': bytes })).join();
    const good = encodeWav(silence(48000));
    const eight = Buffer.from(good);
    eight.writeUInt16LE(8, 34);
    expect(with_(good)).toBe('');
    expect(with_(eight)).toMatch(/sound\.bed\.file: "music\.wav" cannot be read: it is not plain PCM.*8 bits.*ffmpeg/);
    expect(with_(good.slice(0, 44))).toMatch(/no sound in it/);
    expect(with_(new Uint8Array([1, 2, 3, 4]))).toMatch(/not a WAV file/);
  });
});

describe('Sound effects', () => {
  it('are only those the Script asks for', () => {
    expect(heard(project(EFFECTS))).toEqual([]);
    const asked = edit(['And {b appear}', 'And {b appear} {sound success}']);
    expect(heard(project(EFFECTS, asked))).toEqual(['second success']);
    expect(heard(project('sound: { effects: { engine: none } }', asked))).toEqual([]);
    expect(problemsOf(project('sound: { effects: { auto: true } }')).join()).toMatch(/auto/);
  });

  it('begin exactly on their Cue, also in the middle of a word, and as many as the Script likes', () => {
    const { sound, timeline, advice } = loadProject(project(EFFECTS, edit(['And {b appear} here is', '{sound pop} And {b appear} {sound success} here {sound tick +0.05s} {sound tick +0.15s} is'])));
    const cue = timeline.chapters[1]!.beats[0]!.cues.find((c) => c.target === 'b')!;
    const [, success, first, second] = sound!.effects;
    expect(sound!.effects.map((e) => e.effect)).toEqual(['pop', 'success', 'tick', 'tick']);
    expect(success!.time).toBe(cue.time);
    expect(second!.time - first!.time).toBeCloseTo(0.1, 3);
    expect(advice.join()).not.toMatch(/sound/i);
  });

  it('begin with what they are written beside, also where that comes at another time than its word', () => {
    // Without a transition it is there from the first frame, before the first word.
    const read = readingSpeedTimer({ wordsPerMinute: 150 });
    const timer: WordTimer = { time: (words) => read.time(words).map((w) => ({ ...w, start: w.start + 0.4, end: w.end + 0.4 })) };
    const opening = loadProject(project(EFFECTS, edit(['Here is {a appear}', '{a appear 0s} {sound pop} Here is'])), { timer });
    expect(opening.timeline.chapters[0]!.beats[0]!.words[0]!.start).toBe(0.4);
    expect(opening.sound!.effects[0]!.time).toBe(0);
    // By itself it opens the video too, with a length or without.
    for (const cue of ['{sound typing}', '{sound typing 2s}']) expect(loadProject(project(EFFECTS, edit(['Here is {a appear}', `${cue} Here is {a appear}`])), { timer }).sound!.effects[0]!.time, cue).toBe(0);
    // It waits until the picture before it is gone.
    const cleared = loadProject(project(EFFECTS, edit(['And {b appear}', 'And {all hide 0.5s} {b appear} {sound pop}'])));
    const cue = cleared.timeline.chapters[1]!.beats[0]!.cues.find((c) => c.target === 'b')!;
    expect(cleared.sound!.effects[0]!.time).toBeCloseTo(cue.time + 0.5, 3);
  });

  it('play where the music is silent, for the Script asks', () => {
    const settings = `${VOICE}sound: { bed: { score: analog-synth-pulse }, effects: { engine: sfz } }`;
    expect(heard(project(settings, edit(['id: second,', 'id: second, music: { density: silent },'], ['And {b appear}', 'And {b appear} {sound latch}'])))).toEqual(['second latch']);
  });

  it('are left out, with advice, where the calculated engine has none', () => {
    const { sound, advice } = loadProject(project('sound: { effects: { engine: modal } }', edit(['And {b appear}', 'And {sound shutter} {b appear}'])));
    expect(sound!.effects.map((e) => e.effect)).not.toContain('shutter');
    expect(advice.join()).toMatch(/\{sound shutter\} is not heard/);
  });

  it('follow the key of the Bed when they have one', () => {
    const script = edit(['And {b appear}', 'And {sound success} {b appear}']);
    const semitones = (bed: string) => loadProject(project(`sound: { bed: ${bed}, effects: {} }`, script)).sound!.effects[0]!.semitones;
    expect(semitones('{ score: minimal-piano }')).toBe(2);
    expect(semitones('{ score: minimal-piano, key: C major }')).toBe(0);
  });
});
