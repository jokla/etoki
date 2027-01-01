/** Scores: what they may say, the notes that come of them, and what is found wrong with those. */
import { endingFrom } from '../src/sound/ending.ts';
import { MOODS } from '../src/sound/names.ts';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { layBars } from '../src/sound/bars.ts';
import { compose, keyHeard, sectionFor, transposition } from '../src/sound/compose.ts';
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
  reveals: [], last: 32, moods: [{ id: 'a', start: 0, end: 16, mood: 'calm' }, { id: 'b', start: 16, end: 38.5, mood: 'bright' }],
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

  it('begins with its first bar after a silence that opens the explainer', () => {
    const score = read(SMALL).score!;
    const at = (silences: BedPlan['silences']) => compose(score, { ...plan, silences }).notes.filter((n) => n.start < 1.9 + (silences[0]?.end ?? 0));
    const [late, now] = [at([{ start: 0, end: 3.3 }]), at([])];
    expect(late.map((n) => n.pitch)).toEqual(now.map((n) => n.pitch));
    late.forEach((n, i) => expect(Math.abs(n.start - 3.3 - now[i]!.start)).toBeLessThan(0.02));
  });

  it('is told what is wrong with it, and where', () => {
    const wrong = (from: string, to: string) => {
      expect(SMALL).toContain(from);
      return read(SMALL.replace(from, to)).problems.join('\n');
    };
    expect(wrong('sound: piano', 'sound: kazoo')).toMatch(/instruments\.0\.sound: .*kazoo/);
    expect(wrong('".:1", ', '')).toMatch(/motif/);
    expect(wrong('chords: [C]', 'chords: [Cwrong]')).toMatch(/Cwrong/);
    expect(wrong('"G4@50:1"', '"H4@50:1"')).toMatch(/^music\/test\.yaml: sections\.only\.tracks\.piano\.motif\.2: cannot read the note "H4"[^\n]*$/);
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

describe('a Score at its limits', () => {
  const spoken: BedPlan = { ...plan, silences: [], pauses: [], dense: [], speech: [{ start: 0, end: 38 }] };
  /** Loud notes, a fifth apart: one below the voice's pitches, one among them. */
  const loud = read(SMALL.replace('"C4+E4:2", ".:1", "G4@50:1"', '"A3@110:2", "E4@110:2"')).score!;
  const bars = (score: Score, transpose: number, by = spoken) => compose(score, by, transpose).notes.filter((n) => n.start < by.cadence - 8);

  it('makes room for the voice where its notes are heard, not where they are written', () => {
    for (const transpose of [0, 6, -5]) {
      for (const { pitch, velocity } of bars(loud, transpose)) expect(velocity > 80, `${pitch} at ${velocity}`).toBe(pitch < 62 || pitch > 82);
    }
    const when = (transpose: number) => bars(loud, transpose).map((n) => n.start);
    expect(when(6)).toEqual(when(0));
  });

  it('stays within what MIDI can write in every key', () => {
    const high = read(SMALL.replace('sound: piano, role: lead', 'sound: midi, program: 98, role: lead').replace('"C4+E4:2"', '"G9+C-1:2"')).score!;
    for (const transpose of [-5, 0, 6]) {
      const notes = bars(high, transpose);
      expect(notes.every((n) => n.pitch >= 0 && n.pitch <= 127)).toBe(true);
      expect(new Set(notes.map((n) => n.pitch % 12))).toEqual(new Set([7, 0, 7].map((c) => (c + transpose + 12) % 12)));
    }
  });

  it('plays what is left of an ending that would begin before the explainer', () => {
    const short: BedPlan = { ...spoken, speech: [{ start: 0, end: 1 }], reveals: [], last: 0, moods: [{ id: 'a', start: 0, end: 1.5, mood: 'calm' }], lastWord: 1, cadence: 1.25, fadeStart: 3.25, silent: 4.75, end: 5.15 };
    const long = read(SMALL.replace('chords: [G7, C]', 'chords: [G7, C]\n  tracks: { piano: ["C4:2", "D4:2", "E4:2", "F4"] }')).score!;
    const notes = compose(long, short).notes;
    expect(notes.every((n) => n.start >= 0 && n.end > n.start)).toBe(true);
    // The first is over before the explainer begins, the second sounds already, and the last lands where it should.
    expect(notes.map((n) => n.pitch)).toEqual([62, 64, 65]);
    expect(notes.map((n) => n.start)).toEqual([0, 0.25, 1.25]);
  });

  it('lets a flourish be heard, or says that it comes too late', () => {
    const flourish = (note: string) => read(SMALL.replace('chords: [G7, C]', `chords: [G7, C]\n  decaySeconds: 1.5\n  flourish: { instrument: piano, notes: ["${note}"] }`));
    const { score } = flourish('C7+1s');
    const last = compose(score!, { ...spoken, silent: spoken.cadence + 1.5 }).notes.find((n) => n.pitch === 96)!;
    expect(last.start).toBe(39.25);
    expect(last.end - last.start).toBeGreaterThan(0.3);
    expect(flourish('C7+1.2s').problems.join()).toMatch(/flourish\.notes\.0: "C7\+1\.2s" comes too late.*1 s after that chord at the latest, or raise "decaySeconds"/);
    expect(flourish('H7').problems.join()).toMatch(/flourish\.notes\.0: /);
  });
});

describe('where the story turns', () => {
  const turning: BedPlan = {
    ...plan, pauses: [], silences: [], dense: [], speech: [{ start: 0.2, end: 50 }], last: 44, reveals: [],
    moods: [{ id: 'a', start: 0, end: 17.3, mood: 'calm' }, { id: 'b', start: 17.3, end: 35.1, mood: 'tense' }, { id: 'c', start: 35.1, end: 52, mood: 'lively' }], lastWord: 50, cadence: 50.25, fadeStart: 52.25, silent: 53.75, end: 54.15,
  };
  const jazz = starter('acoustic-jazz');
  const grid = (by: BedPlan) => layBars(by, { beat: 60 / jazz.bpm, perBar: 4, lead: 4, sectionOf: (mood) => sectionFor(jazz, mood) });

  it('a bar begins, at nearly the same tempo', () => {
    const { bars } = grid(turning);
    for (const at of [0, 17.3, 35.1, 44]) expect(bars.some((b) => Math.abs(b.start - at) < 1e-6), `${at} s`).toBe(true);
    for (const { beat } of bars) expect(Math.abs(beat / (60 / jazz.bpm) - 1)).toBeLessThan(0.05);
    expect(bars.find((b) => b.start === 17.3)).toMatchObject({ section: 'side-street', inSection: 0 });
    // The last Beat begins a bar, and the section goes on.
    expect(bars.find((b) => Math.abs(b.start - 44) < 1e-6)!.inSection).toBeGreaterThan(0);
  });

  it('a mood that a Score does not have is played by the one next to it', () => {
    const sections = { first: { moods: ['calm'] }, second: { moods: ['bright'] } };
    expect(sectionFor({ sections } as never, { mood: 'lively' })).toBe('second');
    expect(sectionFor({ sections } as never, { mood: 'tense' })).toBe('first');
  });

  it('leads up to a reveal that changes the mood too, or is the last Beat, also where its first word is its very start', () => {
    const led = (reveal: { at: number; id: string }, by = turning) => grid({ ...by, reveals: [{ ...reveal, size: 'big' }] }).stretches.filter((s) => s.leadsTo !== undefined).map((s) => s.end);
    expect(led({ at: 35.1, id: 'c' })).toEqual([35.1]);
    expect(led({ at: 35.5, id: 'c' })).toEqual([35.5]);
    expect(led({ at: 44, id: 'last' })).toEqual([44]);
    expect(led({ at: 44.2, id: 'last' })).toEqual([44.2]);
  });

  it.each(starterScores())('a big reveal of %s begins no sooner than the music, or than the part that it ends', (name) => {
    const score = starter(name);
    const beat = 60 / score.bpm;
    const early = compose(score, { ...turning, reveals: [{ at: 4.5, id: 'early', size: 'big' }] });
    expect(Math.min(...early.notes.map((n) => n.start), ...early.controls.map((c) => c.time))).toBeGreaterThanOrEqual(0);
    // Not all at once, as if what had no room had been pushed to the beginning.
    expect(early.notes.filter((n) => n.start < 0.1).length).toBeLessThan(12);
    for (const beats of [4, 5, 6, 7]) {
      const from = 20;
      const at = from + beats * beat;
      const moods: BedPlan['moods'] = [{ id: 'a', start: 0, end: from, mood: 'calm' }, { id: 'b', start: from, end: at, mood: 'tense' }, { id: 'c', start: at, end: 52, mood: 'lively' }];
      const notes = (reveals: BedPlan['reveals']) => compose(score, { ...turning, moods, reveals }).notes.filter((n) => n.start < from - 0.05).map(({ instrument, pitch, start }) => `${instrument} ${pitch} ${start}`);
      expect(notes([{ at, id: 'c', size: 'big' }]), `${beats} beats`).toEqual(notes([]));
      expect(compose(score, { ...turning, moods, reveals: [{ at, id: 'c', size: 'big' }] }).notes.filter((n) => n.start >= from - 0.05 && n.start < at - 0.05).length).toBeGreaterThan(beats);
    }
  });

  const word = 35.5;
  const before = (name: string, size: 'small' | 'medium' | 'big', from: number, to = 0) => {
    const score = starter(name);
    const beat = 60 / score.bpm;
    const all = compose(score, { ...turning, reveals: [{ at: word, id: 'c', size }] });
    expect(lintBed(score, all, turning)).toEqual({ problems: [], advice: [] });
    return all.notes.filter((n) => n.start > word - from * beat - 0.1 && n.start < word - to * beat - 0.1);
  };

  it.each(['acoustic-jazz', 'tiny-planets', 'sunny-trio', 'warm-groove'])('a small reveal of %s leaves bass and drums alone, little by little', (name) => {
    expect([...new Set(before(name, 'small', 4).map((n) => n.instrument))].sort()).toEqual(['bass', 'drums']);
    const others = (from: number, to: number) => before(name, 'small', from, to).filter((n) => n.instrument !== 'bass' && n.instrument !== 'drums');
    const loud = (notes: typeof others extends (...a: never) => infer R ? R : never) => notes.reduce((sum, n) => sum + n.velocity, 0);
    expect(loud(others(10, 5))).toBeLessThan(loud(others(21, 16)));
  });

  it('a medium one holds one chord, struck four beats before the word', () => {
    const four = (4 * 60) / jazz.bpm;
    const notes = before('acoustic-jazz', 'medium', 5).filter((n) => n.start > word - four * 1.01);
    expect(Math.max(...notes.map((n) => n.start)) - Math.min(...notes.map((n) => n.start))).toBeLessThan(0.3);
    expect(Math.min(...notes.map((n) => n.end))).toBeGreaterThan(word - 0.1);
  });

  it('a big one grows, and a jazz band does that without a roll or a swell', () => {
    for (const name of ['acoustic-jazz', 'tiny-planets']) {
      const bass = before(name, 'big', 7.9).filter((n) => n.instrument === 'bass');
      expect(new Set(bass.map((n) => n.pitch)).size).toBe(1);
      expect(bass.at(-1)!.velocity).toBeGreaterThan(bass[0]!.velocity + 15);
    }
    expect(before('acoustic-jazz', 'big', 8).filter((n) => n.instrument === 'drums' && n.pitch === 49)).toEqual([]);
    // The ride on every second beat: on each it seemed to hurry.
    expect(before('acoustic-jazz', 'big', 4).filter((n) => n.pitch === 51 && n.instrument === 'drums')).toHaveLength(2);
  });
});

describe('the way home', () => {
  const home: BedPlan = {
    ...plan, pauses: [], silences: [], dense: [], speech: [{ start: 0.2, end: 60 }], last: 40, reveals: [],
    moods: [{ id: 'a', start: 0, end: 40, mood: 'lively' }, { id: 'b', start: 40, end: 62, mood: 'resolve' }], lastWord: 60, cadence: 60.25, fadeStart: 62.65, silent: 64.15, end: 64.55,
  };
  const force = (score: Score, from: number, to: number) => compose(score, home).notes.filter((n) => n.start >= from && n.start < to).reduce((sum, n) => sum + n.velocity, 0) / (to - from);

  it.each(starterScores())('%s goes from a full band to its last chord without a sudden step', (name) => {
    const score = starter(name);
    expect(force(score, 37, 40)).toBeLessThan(force(score, 20, 34) * 1.02);
    expect(force(score, 52, 56)).toBeLessThan(force(score, 20, 34) * 0.75);
    expect(force(score, 56, 60)).toBeLessThan(force(score, 42, 50) * 1.1);
    // Nobody stops: something is played in every bar until the end.
    const starts = compose(score, home).notes.map((n) => n.start).filter((t) => t <= 60.3).sort((a, b) => a - b);
    expect(Math.max(...starts.slice(1).map((t, i) => t - starts[i]!))).toBeLessThan((4 * 60) / score.bpm);
  });

  it('fits whole and half bars at a steady tempo before the closing chords, however long the last words are', () => {
    for (let seconds = 6; seconds < 30; seconds += 0.13) {
      const { beats, beat, slowing } = endingFrom(40, 40 + seconds, { lead: 4, beat: 0.6, perBar: 4 });
      expect(beats % 2, `${seconds} s`).toBe(0);
      expect(Math.abs(beat / 0.6 - 1)).toBeLessThan(0.075);
      // The closing chords begin with the beat after the last bar.
      expect(slowing.lands - 4 * beat).toBeCloseTo(40 + beats * beat);
      expect(slowing.played(slowing.lands)).toBeCloseTo(40 + seconds);
    }
  });

  it('slows down over the closing chords alone', () => {
    const { beat, slowing } = endingFrom(40, 60.25, { lead: 4, beat: 0.5, perBar: 4 });
    const at = Array.from({ length: 9 }, (_, i) => slowing.played(slowing.lands - (8 - i) * beat));
    const gaps = at.slice(1).map((t, i) => t - at[i]!);
    for (const gap of gaps.slice(0, 4)) expect(gap).toBeCloseTo(beat);
    expect(gaps.slice(4)).toEqual([...gaps.slice(4)].sort((a, b) => a - b));
    // A very short explainer has no room for it.
    expect(endingFrom(0, 1, { lead: 4, beat: 0.5, perBar: 4 })).toMatchObject({ beats: 0, slowing: { lands: 1 } });
  });
});

describe('the starter Scores', () => {
  const STARTERS = ['acoustic-jazz', 'analog-synth-pulse', 'cinematic-orchestral', 'minimal-piano', 'sunny-trio', 'tiny-planets', 'warm-groove'];
  it('are these', () => expect(starterScores()).toEqual(STARTERS));

  it.each(STARTERS)('%s has a section of its own for every mood', (name) => {
    const score = starter(name);
    expect(new Set(MOODS.map((mood) => sectionFor(score, { mood }))).size).toBe(MOODS.length);
  });

  it.each(STARTERS)('%s gives the same notes each time, none in a silence, and nothing to complain about', (name) => {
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
