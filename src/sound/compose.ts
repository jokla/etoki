/** Lays a Score over a plan: the notes of the whole Bed, the same every time. */
import { createHash } from 'node:crypto';
import { random } from './dsp.ts';
import { isKit } from './instruments.ts';
import { bassNote, DRUMS, parseChord, parseKey, parseNotes, semitonesTo, voice, type Key } from './notation.ts';
import { playPattern, type Hit } from './patterns.ts';
import type { Mood } from './names.ts';
import { layBars, type Stretch } from './bars.ts';
import { slowed, windDown, SETTLES, WINDS_DOWN, type Slowing } from './ending.ts';
import { leadUp } from './lead.ts';
import { tidy, type BedPlan, type Span } from './plan.ts';
import { beatsPerBar, parseFlourish, SHORTEST_FLOURISH, type Score, type ScoreInstrument, type ScoreTrack } from './score.ts';

export interface Note {
  /** The Score's instrument that plays it. */
  instrument: string;
  pitch: number;
  velocity: number;
  start: number;
  end: number;
}

/** A pedal (64) or expression (11) value of an instrument, as MIDI has them. */
export interface Control {
  instrument: string;
  control: 64 | 11;
  value: number;
  time: number;
}

export interface Composition {
  notes: Note[];
  controls: Control[];
}

const within = (spans: readonly Span[], time: number): boolean => spans.some((s) => time >= s.start && time < s.end);
/** The most of a note's velocity where the voice is, between these pitches, while someone speaks. */
const VOICE_PITCHES: readonly [number, number] = [62, 82];
const LOUD_FOR_VOICE = 80;

/** Semitones to play a Score higher for a project's key; the key must have been checked (`keyProblem`). */
export function transposition(score: Score, key: string | undefined): number {
  const [from, to] = [parseKey(score.key), key === undefined || key === 'auto' ? undefined : parseKey(key)];
  return from === undefined || to === undefined ? 0 : semitonesTo(from.tonic, to.tonic);
}

/** The key a Bed is heard in. */
export function keyHeard(score: Score, key: string | undefined): Key | undefined {
  const own = parseKey(score.key);
  return own && { ...own, tonic: (((own.tonic + transposition(score, key)) % 12) + 12) % 12 };
}

export function compose(score: Score, plan: BedPlan, transpose = 0): Composition {
  const composer = new Composer(score, plan, transpose);
  composer.bars();
  composer.reveals();
  composer.settle();
  composer.cadence();
  composer.slowDown();
  return composer.finish();
}

/** What stands in for a mood that a Score has no section for. */
const NEXT_TO: Partial<Record<Mood, Mood>> = { lively: 'bright' };

/** The section that is heard for a mood: the one the Script names, else the first with that mood, or one close to it, else the first. */
export function sectionFor({ sections }: Score, { section, mood }: { section?: string; mood: Mood }): string {
  const names = Object.keys(sections);
  return section ?? [mood, NEXT_TO[mood]].flatMap((m) => names.find((name) => m !== undefined && sections[name]!.moods.includes(m)) ?? [])[0] ?? names[0]!;
}

class Composer {
  readonly #score: Score;
  readonly #plan: BedPlan;
  readonly #transpose: number;
  #notes: Note[] = [];
  #controls: Control[] = [];
  #stretches: Stretch[] = [];
  readonly #random: () => number;
  readonly #beat: number;
  /** Beats from the first closing chord to the last. */
  readonly #lead: number;
  /** When the cadence begins and the bars end, before the ending is slowed down; so are the two below. */
  #turn = 0;
  #lands = 0;
  #silent = 0;
  /** Seconds of a beat in the closing chords. */
  #pace = 0;
  #slowing: Slowing = { lands: 0, played: (time) => time };

  constructor(score: Score, plan: BedPlan, transpose: number) {
    this.#score = score;
    this.#plan = plan;
    this.#transpose = transpose;
    this.#beat = 60 / score.bpm;
    // Seeded by the Score itself, so that its small unevennesses are always the same ones.
    this.#random = random(createHash('sha256').update(`${score.name}|${score.bpm}|${score.key}|${score.meter}`).digest().readUInt32LE(0));
    const { chords, beats, tracks } = score.cadence;
    const before = Object.values(tracks).map((track) => track.slice(0, -1).reduce((sum, token) => sum + parseNotes(token).beats, 0));
    this.#lead = Math.max(chords === undefined ? 2 : Math.max(1, (chords.length - 1) * beats), ...before);
  }

  #add(instrument: ScoreInstrument, pitch: number, velocity: number, start: number, end: number): void {
    // In a very short explainer an ending can begin before the explainer does: what is left of it is played.
    this.#notes.push({ instrument: instrument.id, pitch: this.#heard(instrument, pitch), velocity: Math.max(1, Math.min(127, Math.round(velocity))), start: tidy(Math.max(0, start)), end: tidy(end) });
  }

  /** A written pitch in the key that the project asks for. MIDI ends at 0 and 127, so what goes past that is played in the nearest octave that has it. */
  #heard(instrument: ScoreInstrument, pitch: number): number {
    let heard = isKit(instrument.sound) ? pitch : pitch + this.#transpose;
    while (heard > 127) heard -= 12;
    while (heard < 0) heard += 12;
    return heard;
  }

  #control(instrument: ScoreInstrument, control: Control['control'], value: number, time: number): void {
    this.#controls.push({ instrument: instrument.id, control, value, time: tidy(Math.max(0, time)) });
  }

  bars(): void {
    const { sections, instruments, meter } = this.#score;
    const beats = beatsPerBar(meter);
    const { bars, stretches, ending } = layBars(this.#plan, { beat: this.#beat, perBar: beats, lead: this.#lead, sectionOf: (mood) => sectionFor(this.#score, mood) });
    this.#stretches = stretches;
    this.#pace = ending.beat;
    this.#slowing = ending.slowing;
    this.#lands = ending.slowing.lands;
    this.#silent = this.#plan.silent - (this.#plan.cadence - this.#lands);
    this.#turn = Math.max(0, this.#lands - this.#lead * this.#pace);
    for (const [bar, line] of bars.entries()) {
      const { start, beat } = line;
      const length = line.beats * beat;
      const section = sections[line.section]!;
      const inSection = line.inSection % section.bars;
      const chord = section.chords && parseChord(section.chords[inSection % section.chords.length]!);
      for (const instrument of instruments) {
        const track = section.tracks[instrument.id];
        if (track === undefined) continue;
        const dense = instrument.thinOnDenseBeat !== false && within(this.#plan.dense, start + length / 2);
        if (dense && instrument.thinOnDenseBeat === 'rest') continue;
        this.#express(instrument, start, length);
        const hits: { hit: Hit; given?: number }[] = track.motif !== undefined ? motifBar(track.motif, inSection * beats, line.beats) : playPattern(track.pattern!, { chord, octave: track.octave, voicing: track.voicing, beats: line.beats, inSection, inBed: bar }).map((hit) => ({ hit }));
        const progress = section.bars > 1 ? inSection / (section.bars - 1) : 0.5;
        const speaking = instrument.role === 'lead' && within(this.#plan.speech, start + length / 2);
        const velocity = Math.max(24, track.velocity - (speaking ? 8 : 0) - (dense ? 12 : 0));
        for (const { hit, given } of hits) this.#play(instrument, track, hit, given ?? velocity + hit[3], { start, beat, dense, progress });
      }
    }
  }

  #express(instrument: ScoreInstrument, start: number, length: number): void {
    const { expression, pedal } = instrument;
    if (expression !== 'none') {
      for (let s = 0; s < 8; s++) this.#control(instrument, 11, Math.round(expression === 'arch' ? 78 + 34 * Math.sin((Math.PI * s) / 8) : 72 + 5 * s), start + (s / 8) * length);
    }
    if (pedal && start < this.#turn - 0.1) {
      if (start > 0) this.#control(instrument, 64, 0, start - 0.04);
      this.#control(instrument, 64, 110, start + 0.04);
    }
  }

  /** One note as someone would play it: a few milliseconds and a little force off, softer where the voice is. */
  #play(instrument: ScoreInstrument, track: ScoreTrack, [pitch, at, beats]: Hit, wanted: number, bar: { start: number; beat: number; dense: boolean; progress: number }): void {
    const next = this.#random;
    if (bar.dense && at % 1 !== 0 && next() > 0.45) return;
    const offbeat = Math.abs((at % 1) - 0.5) < 0.05;
    const swung = this.#score.swing > 0 && offbeat ? this.#score.swing - 0.5 : 0;
    const start = Math.max(0, bar.start + (at + swung) * bar.beat + (next() - 0.5) * 0.012);
    const end = Math.min(this.#turn, start + Math.max(0.08, beats * bar.beat * 0.94));
    if (start >= this.#turn - 0.02 || end <= start + 0.03) return;
    const ramp = track.dynamicsRamp === 'flat' ? 0 : Math.round((track.dynamicsRamp === 'crescendo' ? 1 : -1) * (bar.progress - 0.5) * 14);
    const accent = at === 0 ? 4 : at % 1 > 0.1 ? -4 : 0;
    const force = next();
    let velocity = Math.max(18, Math.min(115, wanted + accent + ramp + Math.round((force - 0.5) * 10)));
    const covers = (at: number) => instrument.role !== 'percussion' && velocity > LOUD_FOR_VOICE && at >= VOICE_PITCHES[0] && at <= VOICE_PITCHES[1] && within(this.#plan.speech, start);
    // What is written decides whether chance is asked again, so that in another key everything else stays as it is.
    const softer = covers(pitch) ? next() : force;
    if (covers(this.#heard(instrument, pitch))) velocity = 74 + Math.round((softer - 0.5) * 8);
    this.#add(instrument, pitch, velocity, start, end);
  }

  /** What comes before a reveal is played towards it. */
  reveals(): void {
    if (!this.#stretches.some((s) => s.leadsTo !== undefined)) return;
    const up = this.#transpose;
    const kits = new Set(this.#score.instruments.filter((i) => isKit(i.sound)).map((i) => i.id));
    const moved = (notes: readonly Note[], by: number) => notes.map((n) => (kits.has(n.instrument) ? n : { ...n, pitch: n.pitch + by }));
    const { notes, controls } = leadUp(this.#score, { notes: moved(this.#notes, -up), controls: this.#controls }, this.#stretches, this.#random);
    this.#notes = moved(notes, up).map((n) => ({ ...n, start: tidy(n.start), end: tidy(n.end) }));
    this.#controls = controls.map((c) => ({ ...c, time: tidy(c.time) }));
  }

  /** What comes before the ending leads into it. */
  settle(): void {
    const { moods, reveals } = this.#plan;
    const beat = this.#beat;
    const home = moods.find(({ mood }, i) => i > 0 && mood === 'resolve' && moods[i - 1]!.mood !== 'resolve');
    if (home !== undefined && !reveals.some(({ id }) => id === home.id)) this.#notes = windDown(this.#score, this.#notes, { at: home.start, beats: SETTLES, beat, share: 0.5 }, this.#random);
    // Where the last part is only a few bars long, it has settled already, and must not be empty before the closing chords.
    const since = home === undefined || home.start >= this.#turn ? WINDS_DOWN : (this.#turn - home.start) / beat;
    this.#notes = windDown(this.#score, this.#notes, { at: this.#turn, beats: Math.min(WINDS_DOWN, since), beat, share: since < WINDS_DOWN ? 0.4 : 0.7 }, this.#random);
  }

  slowDown(): void {
    const { notes, controls } = slowed(this.#notes, this.#controls, this.#slowing);
    this.#notes = notes.map((n) => ({ ...n, start: tidy(n.start), end: tidy(n.end) }));
    this.#controls = controls.map((c) => ({ ...c, time: tidy(c.time) }));
  }

  /** The ending: the last chord lands at the plan's cadence, and rings until the Bed is silent. */
  cadence(): void {
    const { instruments, cadence } = this.#score;
    const [lands, silent] = [this.#lands, this.#silent];
    const rings = silent - 0.3;
    const chords = cadence.chords?.map(parseChord);
    const own = (i: ScoreInstrument) => cadence.tracks[i.id];
    for (const instrument of instruments) {
      const track = own(instrument);
      if (track !== undefined) this.#cadenceTrack(instrument, track.map(parseNotes), rings);
      else if (chords !== undefined) this.#cadenceChords(instrument, chords, rings);
    }
    if (chords === undefined) {
      // Percussion alone: a pickup and a last hit.
      const drum = instruments.find((i) => i.role === 'percussion') ?? instruments[0]!;
      const kit = isKit(drum.sound);
      if (own(drum) === undefined) {
        this.#add(drum, kit ? DRUMS['tom-mid']! : 50, Math.max(40, cadence.velocity - 14), lands - 0.28, lands - 0.05);
        this.#add(drum, kit ? DRUMS.kick! : 45, cadence.velocity, lands, rings);
      }
      const pitched = instruments.find((i) => !isKit(i.sound) && i !== drum);
      if (pitched !== undefined && own(pitched) === undefined) this.#add(pitched, 62, cadence.velocity, lands, rings);
    }
    if (cadence.flourish !== undefined) {
      const instrument = instruments.find((i) => i.id === cadence.flourish!.instrument)!;
      for (const { notes, after } of cadence.flourish.notes.map(parseFlourish)) {
        for (const note of notes) this.#add(instrument, note.pitch, note.velocity ?? cadence.velocity, lands + after, Math.max(silent - 1, lands + after + SHORTEST_FLOURISH));
      }
    }
  }

  #cadencePedal(instrument: ScoreInstrument, starts: readonly number[]): void {
    if (!instrument.pedal) return;
    for (const start of starts) {
      this.#control(instrument, 64, 0, start - 0.04);
      this.#control(instrument, 64, 112, start + 0.03);
    }
    this.#control(instrument, 64, 0, this.#silent - 0.25);
  }

  #cadenceTrack(instrument: ScoreInstrument, tokens: ReturnType<typeof parseNotes>[], rings: number): void {
    const lands = this.#lands;
    let start = lands - tokens.slice(0, -1).reduce((sum, t) => sum + t.beats, 0) * this.#pace;
    const starts: number[] = [];
    tokens.forEach(({ notes, beats }, i) => {
      const last = i === tokens.length - 1;
      starts.push(start);
      // A chord is rolled a little, from the bottom.
      notes.forEach((note, n) => this.#add(instrument, note.pitch, note.velocity ?? this.#score.cadence.velocity, start + n * 0.012, last ? rings : start + beats * this.#pace - 0.05));
      start += beats * this.#pace;
    });
    this.#cadencePedal(instrument, starts);
  }

  #cadenceChords(instrument: ScoreInstrument, chords: ReturnType<typeof parseChord>[], rings: number): void {
    const { velocity, beats } = this.#score.cadence;
    const lands = this.#lands;
    if (isKit(instrument.sound)) return this.#add(instrument, DRUMS.ride!, Math.max(36, velocity - 16), lands, rings);
    const octave = instrument.role === 'bass' ? 2 : instrument.role === 'pad' ? 3 : 4;
    const starts = chords.map((_, i) => Math.max(0, lands - (chords.length - 1 - i) * beats * this.#pace));
    chords.forEach((chord, i) => {
      const last = i === chords.length - 1;
      if (instrument.role === 'percussion' && !last) return;
      const notes = instrument.role === 'bass' ? [bassNote(chord)] : instrument.role === 'percussion' ? [Math.max(38, bassNote(chord))] : voice(chord, octave, 'open');
      for (const pitch of last ? notes : notes.slice(0, 3)) this.#add(instrument, pitch, last ? velocity : velocity - (instrument.role === 'bass' ? 6 : 8), starts[i]!, last ? rings : starts[i + 1]! - 0.04);
    });
    this.#cadencePedal(instrument, starts);
  }

  /** Take out what would sound in a silence, and end each note before the same one is struck again. */
  finish(): Composition {
    const { silences, silent } = this.#plan;
    const order = new Map(this.#score.instruments.map((i, n) => [i.id, n]));
    const kept: Note[] = [];
    for (const note of this.#notes) {
      if (silences.some((s) => note.start >= s.start - 0.02 && note.start < s.end - 0.01)) continue;
      let end = Math.min(note.end, silent - 0.15);
      for (const s of silences) if (note.start < s.start) end = Math.min(end, end > s.start - 0.05 ? s.start - 0.05 : end);
      if (end > note.start + 0.03) kept.push({ ...note, end: tidy(end) });
    }
    kept.sort((a, b) => order.get(a.instrument)! - order.get(b.instrument)! || a.pitch - b.pitch || a.start - b.start);
    const notes: Note[] = [];
    for (const note of kept) {
      const last = notes.at(-1);
      if (last?.instrument === note.instrument && last.pitch === note.pitch && last.end > note.start - 0.015) {
        last.end = tidy(Math.max(last.start + 0.025, note.start - 0.015));
        if (note.start <= last.start + 0.025) continue;
      }
      notes.push(note);
    }
    notes.sort((a, b) => a.start - b.start || order.get(a.instrument)! - order.get(b.instrument)! || a.pitch - b.pitch);

    const down = (c: Control) => c.control === 64 && c.value > 0;
    const controls = this.#controls.filter((c) => !down(c) || (c.time < silent - 0.25 && !silences.some((s) => c.time >= s.start - 0.08 && c.time <= s.end)));
    for (const { id, pedal } of this.#score.instruments) {
      if (!pedal) continue;
      for (const time of [...silences.map((s) => tidy(Math.max(0, s.start - 0.05))), tidy(silent - 0.2)]) controls.push({ instrument: id, control: 64, value: 0, time });
    }
    controls.sort((a, b) => a.time - b.time || a.value - b.value);
    return { notes, controls };
  }
}

/** The notes of a motif that are struck in one of its bars. A note ends with its bar. */
function motifBar(motif: readonly string[], from: number, beats: number): { hit: Hit; given?: number }[] {
  const hits: { hit: Hit; given?: number }[] = [];
  let at = -from;
  for (const token of motif) {
    const parsed = parseNotes(token);
    if (at >= -1e-4 && at < beats - 1e-4) {
      // Thirds of a beat add up to nearly whole ones.
      const place = Math.round(at * 1e4) / 1e4;
      for (const { pitch, velocity } of parsed.notes) hits.push({ hit: [pitch, place, Math.min(parsed.beats, beats - place), 0], ...(velocity !== undefined ? { given: velocity } : {}) });
    }
    at += parsed.beats;
  }
  return hits;
}
