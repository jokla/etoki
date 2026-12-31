/** Scores: what they may say, the notes that come of them, and what is found wrong with those. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { compose, keyHeard, transposition } from '../src/sound/compose.ts';
import { lintBed } from '../src/sound/lint.ts';
import { midiTracks, writeMidi } from '../src/sound/midi.ts';
import { parseChord, parseKey, parseNotes, voice } from '../src/sound/notation.ts';
import type { BedPlan } from '../src/sound/plan.ts';
import { readScore } from '../src/sound/project.ts';
import { starterScoreFile, starterScores, type Score } from '../src/sound/score.ts';

const plan: BedPlan = {
  speech: [{ start: 0.2, end: 14 }, { start: 16, end: 38 }],
  pauses: [{ start: 14, end: 16 }],
  silences: [{ start: 14.5, end: 16 }],
  chapters: [{ id: 'a', start: 0, end: 16, mood: 'calm' }, { id: 'b', start: 16, end: 38.5, mood: 'bright' }],
  dense: [{ start: 20, end: 26 }],
  lastWord: 38, cadence: 38.25, fadeStart: 40.25, silent: 41.75, end: 42.15,
};
const read = (text: string): { score?: Score | undefined; problems: string[] } => {
  const problems: string[] = [];
  return { score: readScore(text, 'music/test.yaml', problems), problems };
};
const starter = (name: string) => read(readFileSync(starterScoreFile(name), 'utf8')).score!;

const SMALL = `
etoki-score: 1
name: small
bpm: 120
key: C major
instruments:
  - { id: piano, sound: piano, role: lead, level: -24 }
sections:
  only:
    moods: [calm]
    bars: 1
    chords: [C]
    tracks:
      piano: { velocity: 60, motif: ["C4+E4:2", ".:1", "G4@50:1"] }
cadence:
  chords: [G7, C]
`;

describe('notation', () => {
  it('reads notes, chords and keys', () => {
    expect(parseNotes('D4@50:2')).toEqual({ notes: [{ pitch: 62, velocity: 50 }], beats: 2 });
    expect(parseNotes('.:1').notes).toEqual([]);
    expect(parseKey('A minor')).toEqual({ tonic: 9, mode: 'minor' });
    expect(parseKey('none')).toBeUndefined();
    expect(voice(parseChord('Am7'), 4, 'close').map((p) => p % 12).sort((a, b) => a - b)).toEqual([0, 4, 7, 9]);
    for (const wrong of ['H4', 'C4@200', 'C4:0']) expect(() => parseNotes(wrong), wrong).toThrow();
    expect(() => parseChord('Cmysterious')).toThrow();
  });
});

describe('a Score', () => {
  it('plays its bars up to the cadence and lands on the last chord', () => {
    const { score, problems } = read(SMALL);
    expect(problems).toEqual([]);
    const { notes } = compose(score!, { ...plan, silences: [] });
    const first = notes.filter((n) => n.start < 1.9);
    expect(first.map((n) => n.pitch).sort()).toEqual([60, 64, 67]);
    expect(notes.filter((n) => Math.abs(n.start - plan.cadence) < 0.05).length).toBeGreaterThan(1);
    expect(notes.every((n) => n.end <= plan.silent && n.end > n.start)).toBe(true);
  });

  it('is told what is wrong with it, and where', () => {
    const wrong = (from: string, to: string) => {
      expect(SMALL).toContain(from);
      return read(SMALL.replace(from, to)).problems.join('\n');
    };
    expect(wrong('sound: piano', 'sound: kazoo')).toMatch(/instruments\.0\.sound: .*kazoo/);
    expect(wrong('".:1", ', '')).toMatch(/motif/);
    expect(wrong('chords: [C]', 'chords: [Cwrong]')).toMatch(/Cwrong/);
    expect(wrong('      piano: {', '      cello: {')).toMatch(/cello/);
    expect(wrong('bpm: 120', 'bpm: 900')).toMatch(/bpm/);
    expect(wrong('name: small', 'name: small\ntempo: 3')).toMatch(/tempo/);
  });

  it('is played in another key by the shortest way, percussion left alone', () => {
    const score = starter('minimal-piano');
    expect(score.key).toBe('D major');
    expect(transposition(score, 'E major')).toBe(2);
    expect(transposition(score, 'C major')).toBe(-2);
    expect(keyHeard(score, 'E major')).toEqual({ tonic: 4, mode: 'major' });
    const [as, up] = [compose(score, plan), compose(score, plan, 2)];
    expect(up.notes.map((n) => n.pitch - 2)).toEqual(as.notes.map((n) => n.pitch));
    const jazz = starter('acoustic-jazz');
    const drums = (t: number) => compose(jazz, plan, t).notes.filter((n) => n.instrument === 'drums').map((n) => n.pitch);
    expect(drums(3)).toEqual(drums(0));
  });
});

describe('the starter Scores', () => {
  it('are the four', () => expect(starterScores()).toEqual(['acoustic-jazz', 'analog-synth-pulse', 'cinematic-orchestral', 'minimal-piano']));

  it.each(['acoustic-jazz', 'analog-synth-pulse', 'cinematic-orchestral', 'minimal-piano'])('%s gives the same notes each time, none in a silence, and nothing to complain about', (name) => {
    const score = starter(name);
    const composition = compose(score, plan);
    expect(compose(score, plan)).toEqual(composition);
    expect(composition.notes.length).toBeGreaterThan(50);
    for (const { start, end } of plan.silences) expect(composition.notes.filter((n) => n.start < end - 0.02 && n.end > start)).toEqual([]);
    expect(composition.notes.every((n) => n.end <= plan.silent)).toBe(true);
    expect(lintBed(score, composition, plan)).toEqual({ problems: [], advice: [] });
  });

  it('are standard MIDI files', () => {
    const score = starter('acoustic-jazz');
    const midi = Buffer.from(writeMidi(score.bpm, 4, midiTracks(score.instruments), compose(score, plan)));
    expect(midi.toString('latin1', 0, 4)).toBe('MThd');
    expect(midi.readUInt16BE(8)).toBe(1);
    expect(midi.readUInt16BE(10)).toBe(score.instruments.length + 1);
    let at = 14;
    for (let track = 0; track <= score.instruments.length; track++) {
      expect(midi.toString('latin1', at, at + 4)).toBe('MTrk');
      at += 8 + midi.readUInt32BE(at + 4);
    }
    expect(at).toBe(midi.length);
  });
});

describe('the check of the notes', () => {
  const instrument = { id: 'piano', sound: 'piano', role: 'lead' };
  const lint = (notes: { pitch: number; velocity?: number; start: number; end: number; instrument?: string }[], instruments: object[] = [instrument]) =>
    lintBed({ bpm: 120, instruments } as unknown as Score, { notes: notes.map((n, i) => ({ instrument: 'piano', velocity: 50 + (i % 20), ...n })), controls: [] }, plan);
  const each = (count: number, note: (i: number) => { pitch: number; velocity?: number }, seconds = 0.5) => Array.from({ length: count }, (_, i) => ({ ...note(i), start: i * 0.5, end: i * 0.5 + seconds }));
  const scale = [60, 62, 64, 65, 67, 69, 71, 72];

  it('stops at a note that the instrument does not have', () => {
    expect(lint([{ pitch: 40, start: 0, end: 1, instrument: 'flute' }], [{ id: 'flute', sound: 'flute', role: 'lead' }]).problems.join()).toMatch(/flute.*E2/);
  });

  it('finds what does not sound good, and says what to do', () => {
    const melody = (i: number) => ({ pitch: scale[i % 8]! });
    expect(lint(each(40, melody)).advice).toEqual([]);
    expect(lint(each(40, (i) => ({ ...melody(i), velocity: 64 }))).advice.join()).toMatch(/equally loud/);
    expect(lint(each(40, () => ({ pitch: 60 }))).advice.join()).toMatch(/one note/);
    expect(lint(each(48, (i) => ({ pitch: 40 + ((i * 7) % 12) + (i % 2) * 24 }))).advice.join()).toMatch(/at random/);
    expect(lint(each(20, (i) => ({ pitch: 33 + (i % 2) * 2 }), 1)).advice.join()).toMatch(/rumble/);
    expect(lint(each(60, (i) => ({ ...melody(i), pitch: scale[i % 8]! + 7, velocity: 100 + (i % 9) }), 0.5)).advice.join()).toMatch(/cover the voice/);
  });

  it('counts a semitone between two instruments, not one within a chord', () => {
    const clash = (second: string) => each(20, () => ({ pitch: 71 })).flatMap((n) => [n, { ...n, pitch: 72, instrument: second }]);
    const two = [instrument, { id: 'bell', sound: 'analog-bell', role: 'lead' }];
    expect(lint(clash('bell'), two).advice.join()).toMatch(/semitone apart/);
    expect(lint(clash('piano'), two).advice.join()).not.toMatch(/semitone apart/);
  });
});
