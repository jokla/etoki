/** `sound` in a project: what it may say, when the Bed plays, which Sound effects there are, and that nothing changes without it. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { encodeWav } from '../src/sound/recording.ts';
import { between } from '../src/sound/place-effects.ts';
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
    const hinted = loadProject(project('', edit(['  - id: two\n', '  - id: two\n    music: { mood: bright, revealSilence: true }\n'], ['id: second,', 'id: second, music: { density: silent },'], ['And {b appear}', 'And {sound pop} {b appear}'])));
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
    expect(problemsOf(project('', edit(['  - id: two\n', '  - id: two\n    music: { mood: gloomy }\n']))).join()).toMatch(/calm, curious, tense, bright, resolve/);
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

  it('is silent where the Script asks for it', () => {
    const { sound, timeline } = loadProject(project(BED, edit(['  - id: two\n', '  - id: two\n    music: { revealSilence: true, section: starlight }\n'])));
    const word = timeline.chapters[1]!.beats[0]!.words[0]!.start;
    expect(sound!.bed!.plan.silences).toEqual([{ start: expect.closeTo(word - 1.5, 3), end: word }]);
    expect(sound!.bed!.plan.chapters[1]!.section).toBe('starlight');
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

describe('Sound effects', () => {
  it('follow what Cues do, and a new Chapter', () => {
    expect(heard(project(EFFECTS))).toEqual(['first pop', 'second transition', 'second pop', 'second pop']);
    expect(heard(project('sound: { effects: { engine: none } }'))).toEqual([]);
    expect(heard(project('sound: { effects: { engine: sfz, auto: false } }', edit(['And {b appear}', 'And {b appear} {sound success}'])))).toEqual(['second success']);
  });

  it('are at most three in a Beat, and what the author wrote comes first', () => {
    const { effects } = loadProject(project(EFFECTS, edit(['And {b appear}', 'And {sound latch} {b appear}']))).sound!;
    const second = effects.filter((e) => e.beatId === 'second');
    expect(second.length).toBeLessThanOrEqual(3);
    expect(second.filter((e) => e.written).map((e) => e.effect)).toEqual(['latch']);
    for (const [i, e] of second.slice(1).entries()) expect(e.time - second[i]!.time).toBeGreaterThanOrEqual(0.25);
  });

  it('do not break the silence before a reveal by themselves', () => {
    const reveal = edit(['  - id: two\n', '  - id: two\n    music: { revealSilence: true }\n']);
    expect(heard(project(`${VOICE}sound: { bed: { score: analog-synth-pulse }, effects: { engine: sfz } }`, reveal))).not.toContain('second transition');
    expect(heard(project(EFFECTS, reveal))).toContain('second transition');
  });

  it('do not play by themselves in a Beat whose music is silent, but do when written', () => {
    const settings = `${VOICE}sound: { bed: { score: analog-synth-pulse }, effects: { engine: sfz } }`;
    expect(heard(project(settings, edit(['id: second,', 'id: second, music: { density: silent },'])))).toEqual(['first pop']);
    expect(heard(project(settings, edit(['id: second,', 'id: second, music: { density: silent },'], ['And {b appear}', 'And {b appear} {sound latch}'])))).toEqual(['first pop', 'second latch']);
  });

  it('are said to be too close only when they are, in whatever order they are written', () => {
    const advice = (text: string) => loadProject(project(EFFECTS, edit(['And {b appear} here', text]))).advice.join();
    expect(advice('And {sound pop +1s} {b appear} here {sound tick}')).not.toContain('blur');
    expect(advice('And {sound pop +0.1s} {b appear} {sound tick} here')).toMatch(/\d+ ms apart/);
    expect(advice('And {sound pop +0.1s} {b appear} {sound tick} here')).not.toMatch(/-\d+ ms apart/);
  });

  it('are left out, with advice, where the calculated engine has none', () => {
    const { sound, advice } = loadProject(project('sound: { effects: { engine: modal } }', edit(['And {b appear}', 'And {sound shutter} {b appear}'])));
    expect(sound!.effects.map((e) => e.effect)).not.toContain('shutter');
    expect(advice.join()).toMatch(/\{sound shutter\} is not heard/);
  });

  it('follow the key of the Bed when they have one', () => {
    const script = edit(['And {b appear}', 'And {sound success} {b appear}']);
    const semitones = (bed: string) => loadProject(project(`sound: { bed: ${bed}, effects: { auto: false } }`, script)).sound!.effects[0]!.semitones;
    expect(semitones('{ score: minimal-piano }')).toBe(2);
    expect(semitones('{ score: minimal-piano, key: C major }')).toBe(0);
  });

  it('move into a gap between two words when one is near', () => {
    const words = [{ start: 0, end: 1 }, { start: 1.2, end: 2 }, { start: 2.01, end: 3 }];
    expect(between(words, 1.05)).toEqual({ time: 1.05, clear: true });
    expect(between(words, 1.2)).toEqual({ time: 1.16, clear: true });
    expect(between(words, 0.97)).toEqual({ time: 1, clear: true });
    // Two words without a gap, and the middle of a word: it stays.
    expect(between(words, 2.005)).toEqual({ time: 2.005, clear: false });
    expect(between(words, 0.5)).toEqual({ time: 0.5, clear: false });
    expect(between(words, 5)).toEqual({ time: 5, clear: true });
  });
});
