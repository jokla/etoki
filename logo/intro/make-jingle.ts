/**
 * Writes sounds/jingle.wav: the jingle of Etoki, played by Etoki's own instruments (all CC0), and a few sounds of the sea
 * that are calculated here. Its notes are on the moments of the logo's movement (../src/movement.mjs), which begins at 0.5 s.
 *   npx esbuild logo/intro/make-jingle.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/make-jingle.mjs && node dist/make-jingle.mjs
 */
import { writeFileSync } from 'node:fs';
import { playBed } from '../../src/sound/bed.ts';
import type { Note } from '../../src/sound/compose.ts';
import { butterworth, filter, limit, mixInto, panGains, random, RATE, rise, samplesIn, setLoudness, silence, type Stereo } from '../../src/sound/dsp.ts';
import { ensureLibrary } from '../../src/sound/library.ts';
import { DRUMS, parseNotes } from '../../src/sound/notation.ts';
import { encodeWav } from '../../src/sound/recording.ts';
import { recordingsFor, ScoreSchema } from '../../src/sound/score.ts';

const SECONDS = 6.4;
/** When the movement begins, and what happens in it: the ball leaves, goes through the porthole, and lands on the i, where it bounces. */
const STARTS = 0.5;
const [LEAVES, HITS, LANDS] = [0.44, 1.36, 2.56].map((t) => STARTS + t) as [number, number, number];
/** From the porthole to the i are three beats, and the bounce is on the swung half of the next. */
const BEAT = (LANDS - HITS) / 3;
const SWUNG = (2 / 3) * BEAT;
/** The name of Etoki in three notes: the ball lands, bounces, and the title comes. */
const TITLE = LANDS + 2 * BEAT;

const score = ScoreSchema.parse({
  'etoki-score': 1, name: 'jingle', description: 'The jingle of Etoki.', bpm: 60 / BEAT, key: 'F major',
  reverb: { seconds: 1.5, lowpass: 5200, wet: 0.2 },
  instruments: [
    { id: 'bass', sound: 'double-bass', role: 'bass', level: -20, touch: 1.3 },
    { id: 'piano', sound: 'jazz-piano', role: 'chords', level: -23, pan: -0.15, touch: 1.3 },
    { id: 'vibes', sound: 'vibraphone', role: 'lead', level: -19, pan: 0.1, touch: 1.3 },
    { id: 'harp', sound: 'harp', role: 'arp', level: -27, pan: 0.3 },
    { id: 'strings', sound: 'strings', role: 'pad', level: -27, pan: -0.1, lowpass: 4200 },
    { id: 'drums', sound: 'jazz-drums', role: 'percussion', level: -27, width: 0.8, touch: 1.3 },
  ],
  sections: { all: { moods: ['bright'], bars: 1, chords: ['F69'], tracks: { bass: { velocity: 60, motif: ['F1:4'] } } } },
});

const notes: Note[] = [];
const play = (instrument: string, pitches: string, start: number, length: number, velocity: number) => {
  for (const { pitch } of parseNotes(pitches).notes) notes.push({ instrument, pitch, velocity, start, end: start + length });
};
const drum = (name: string, start: number, velocity: number) => notes.push({ instrument: 'drums', pitch: DRUMS[name]!, velocity, start, end: start + 0.5 });
const at = (beats: number) => HITS + beats * BEAT;

// Under way: a few steps while the parts look about.
play('bass', 'F2', at(-2), 0.35, 62); play('bass', 'A2', at(-1), 0.35, 66);
play('vibes', 'A4', at(-1), 0.3, 58); play('vibes', 'C5', at(-1) + SWUNG, 0.3, 62);
// The ball goes through the porthole, and the letters fly.
play('bass', 'D2', at(0), 0.75, 84); play('bass', 'G1', at(2), 0.36, 74);
play('piano', 'F3+A3+C4+E4', at(0), 0.5, 66); play('piano', 'F3+A3+B3+E4', at(1) + SWUNG, 0.25, 62);
play('vibes', 'D5', at(0), 0.3, 78); play('vibes', 'F5', at(0) + SWUNG, 0.3, 70); play('vibes', 'E5', at(1), 0.3, 72); play('vibes', 'D5', at(1) + SWUNG, 0.3, 68);
play('strings', 'F4+A4+C5', at(0.25), 2.6 * BEAT, 58);
// The letters rock into place one after another: e, t, o, k, i.
['C5', 'D5', 'F5', 'G5', 'A5'].forEach((note, i) => play('vibes', note, STARTS + 2.26 + 0.06 * i, 0.4, 60 + 3 * i));
// Its name.
play('vibes', 'D6+F5', LANDS, 0.7, 92); play('vibes', 'C6+E5', LANDS + SWUNG, 0.6, 80); play('vibes', 'G6+A5', TITLE, 2.2, 98);
play('piano', 'Bb3+D4+F4+A4', LANDS, 0.5, 76); play('piano', 'Bb3+D4+E4+A4', at(4), 0.3, 66); play('piano', 'A3+C4+D4+G4', TITLE, 2.3, 80);
play('bass', 'Bb1', LANDS, 0.38, 88); play('bass', 'C2', at(4), 0.38, 84); play('bass', 'F1', TITLE, 2.2, 92);
play('strings', 'F4+A4+D5', LANDS, 2 * BEAT, 66); play('strings', 'F4+A4+C5+G5', TITLE, 1.5, 70);
['C5', 'D5', 'F5', 'G5', 'A5', 'C6', 'D6', 'F6'].forEach((note, i) => play('harp', note, at(4) + 0.05 * i, 1.4, 54 + 4 * i));
// The band, on brushes.
for (let b = 0; b < 5; b++) { drum('ride', at(b), 46 + 4 * b); if (b % 2 === 1) { drum('ride', at(b) + SWUNG, 38); drum('hh-pedal', at(b), 50); } }
drum('kick', at(0), 62); drum('snare', at(2), 48); drum('kick', LANDS, 74); drum('snare', at(4) + SWUNG, 56); drum('kick', TITLE, 78); drum('ride', TITLE, 66); drum('crash', TITLE, 46);

/** Something calculated: a wave for so many seconds, to the left or right. */
const sea = silence(samplesIn(SECONDS));
const add = (start: number, seconds: number, pan: number, wave: (t: number) => number) => {
  const [left, right] = panGains(pan);
  for (let i = 0; i < samplesIn(seconds); i++) {
    const x = wave(i / RATE) * rise((seconds - i / RATE) / 0.03);
    sea[0][samplesIn(start) + i]! += x * left;
    sea[1][samplesIn(start) + i]! += x * right;
  }
};
/** What a bubble does: a tone that rises as it gets smaller. */
const bubble = (start: number, from: number, to: number, seconds: number, level: number, pan: number) => {
  let turns = 0;
  add(start, seconds, pan, (t) => {
    turns += (from * (to / from) ** (t / seconds)) / RATE;
    return level * Math.sin(2 * Math.PI * turns) * Math.min(1, t / 0.004) * Math.exp((-3.2 * t) / seconds);
  });
};
/** The sonar of a small submarine, in the key of the tune: a high C and its echoes. */
const ping = (start: number, level: number) => {
  for (const [late, share, pan] of [[0, 1, 0], [0.19, 0.3, -0.5], [0.38, 0.13, 0.5], [0.57, 0.06, -0.4]] as const) {
    add(start + late, 0.9, pan, (t) => level * share * Math.min(1, t / 0.006) * Math.exp(-t / 0.2) * (Math.sin(2 * Math.PI * 1046.5 * t) + 0.25 * Math.sin(2 * Math.PI * 2093 * t) * Math.exp(-t / 0.05)));
  }
};
ping(0.06, 0.2);
for (const [late, from, pan] of [[0.28, 420, -0.4], [0.17, 560, 0.35], [0.08, 500, -0.1]] as const) bubble(LEAVES - late, from, from * 1.7, 0.07, 0.09, pan);
bubble(LEAVES, 330, 1250, 0.13, 0.34, 0.1);
// The hull, hit: round and low.
add(HITS, 1.1, 0, (t) => Math.min(1, t / 0.003) * (0.3 * Math.sin(2 * Math.PI * 73.42 * t) * Math.exp(-t / 0.32) + 0.1 * Math.sin(2 * Math.PI * 220 * t) * Math.exp(-t / 0.16) + 0.05 * Math.sin(2 * Math.PI * 587.3 * t) * Math.exp(-t / 0.08)));
bubble(LANDS, 620, 1900, 0.06, 0.16, 0.2);
bubble(LANDS + 0.27, 700, 2100, 0.05, 0.08, 0.2);
ping(TITLE + 2 * BEAT, 0.07);
// The letters on their way, as water that rushes past.
const rush = silence(samplesIn(1.5));
const next = random(7);
for (const side of rush) for (let i = 0; i < side.length; i++) side[i] = (next() - 0.5) * rise(i / RATE / 0.9) * rise((1.5 - i / RATE) / 0.55);
for (const side of rush) filter(side, [...butterworth('high', 2, 500), ...butterworth('low', 2, 2600)]);
mixInto(sea, rush, samplesIn(HITS - 0.1), 0.05);

const sound: Stereo = await playBed(score, { notes, controls: [] }, await ensureLibrary(recordingsFor(score), console.log), SECONDS);
mixInto(sound, sea);
for (const side of sound) for (let i = 0; i < side.length; i++) side[i]! *= rise((SECONDS - i / RATE) / 1.1);
setLoudness(sound, -17);
limit(sound);
writeFileSync('logo/intro/sounds/jingle.wav', encodeWav(sound));
