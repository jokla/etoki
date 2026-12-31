/** A Score: what a Bed is composed from. A YAML file that knows moods, sections and chords, and nothing of any Script (ADR 0018). */
import { existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { INSTRUMENTS, setsOf, type RecordingSet } from './instruments.ts';
import { MOODS } from './names.ts';
import { parseChord, parseKey, parseNotes } from './notation.ts';
import { PATTERNS, WITHOUT_CHORDS } from './patterns.ts';

/** How loud a Bed is under the voice, in LUFS, unless its Score says otherwise. */
export const BED_LOUDNESS = -26;

/** Text that `read` understands; what it throws is the problem. */
const written = (read: (text: string) => unknown) =>
  z.string().superRefine((text, ctx) => {
    try {
      read(text);
    } catch (error) {
      ctx.addIssue({ code: 'custom', message: (error as Error).message });
    }
  });

/** How long a note of a flourish is heard at least, in seconds. */
export const SHORTEST_FLOURISH = 0.5;

/** What `read` makes of a text, or undefined where `written` has already told what is wrong with it. */
function readable<T>(read: (text: string) => T, text: string): T | undefined {
  try {
    return read(text);
  } catch {
    return undefined;
  }
}

const Notes = z.array(written(parseNotes)).min(1);
const Velocity = z.number().int().min(15).max(120);
const Name = z.string().regex(/^[a-z][a-z0-9_-]*$/, 'use lowercase letters, digits, dashes and underscores, starting with a letter');

const InstrumentSchema = z
  .object({
    id: Name,
    /** What plays it: an instrument of the sampler, an analog voice, or `midi` with a `program`. */
    sound: z.enum(['midi', ...INSTRUMENTS], { error: (issue) => `unknown sound ${JSON.stringify(issue.input)}; choose one of: ${[...INSTRUMENTS, 'midi'].join(', ')}` }),
    /** With `sound: midi`: the General MIDI program, from 0 (piano) to 127. */
    program: z.number().int().min(0).max(127).optional(),
    role: z.enum(['bass', 'arp', 'pad', 'lead', 'chords', 'percussion']),
    /** Its loudness against the other instruments, in LUFS. */
    level: z.number().min(-40).max(-14).default(-24),
    /** -1 is left, 1 is right. */
    pan: z.number().min(-1).max(1).default(0),
    /** Frequencies above this many hertz are taken away. */
    lowpass: z.number().min(200).max(16000).optional(),
    /** 1 keeps the stereo width of its recordings, 0 makes it mono. */
    width: z.number().min(0).max(1).default(1),
    /** How much louder a hard note is than a soft one: 1 follows the velocity, more exaggerates it. */
    touch: z.number().min(0.5).max(2).default(1.15),
    /** On a Beat with dense narration: softer and with fewer offbeats (true), silent (`rest`), or as ever (false). */
    thinOnDenseBeat: z.union([z.boolean(), z.literal('rest')]).default(false),
    /** Hold the piano's pedal down through each chord. */
    pedal: z.boolean().default(false),
    /** Let each bar swell (`swell`) or swell and fall (`arch`). */
    expression: z.enum(['none', 'swell', 'arch']).default('none'),
  })
  .strict()
  .refine((i) => (i.sound === 'midi') === (i.program !== undefined), { path: ['program'], message: '"program" goes with "sound: midi", and only with that' });

const TrackSchema = z
  .object({
    /** One of Etoki's own patterns, played on the section's chords. */
    pattern: z.enum(PATTERNS).optional(),
    /** Or the notes themselves, for all bars of the section: "D4@50:2" is D4 at velocity 50 for two beats, ".:1" a rest, "D3+A3@44:1" two at once. */
    motif: Notes.optional(),
    /** Where the chords of a pattern lie. */
    octave: z.number().int().min(1).max(7).default(4),
    velocity: Velocity.default(68),
    voicing: z.enum(['close', 'open', 'drop2']).default('open'),
    dynamicsRamp: z.enum(['flat', 'crescendo', 'decrescendo']).default('flat'),
  })
  .strict()
  .refine((t) => (t.pattern === undefined) !== (t.motif === undefined), { message: 'give a track a "pattern" or a "motif", one of them' });

const SectionSchema = z
  .object({
    /** Which Chapters get this section, unless they name one. */
    moods: z.array(z.enum(MOODS)).min(1),
    bars: z.number().int().min(1).max(16),
    /** One chord for each bar, from the first again when there are fewer. */
    chords: z.array(written(parseChord)).min(1).optional(),
    /** What each instrument plays, by its id; one that is not named rests. */
    tracks: z.record(z.string(), TrackSchema),
  })
  .strict();

const ReverbSchema = z.union([
  z.enum(['dry', 'studio-warm', 'hall-subtle']),
  z
    .object({
      /** How long the room rings, in seconds. */
      seconds: z.number().min(0.2).max(4),
      /** How bright its walls are, in hertz. */
      lowpass: z.number().min(500).max(12000).default(3600),
      /** How much of it is heard. */
      wet: z.number().min(0).max(0.6).default(0.2),
    })
    .strict(),
]);

const CadenceSchema = z
  .object({
    /** The last chords; the last one lands 0.25 s after the last word. A Score of percussion needs none. */
    chords: z.array(written(parseChord)).min(1).optional(),
    /** Beats that each chord before the last is held for. */
    beats: z.number().min(1).max(8).default(2),
    /** What an instrument plays instead of those chords, by its id: the last token lands with the last chord. `[]` for nothing. */
    tracks: z.record(z.string(), z.array(written(parseNotes))).default({}),
    velocity: Velocity.default(76),
    /** Seconds from the last chord until the Bed is silent. */
    decaySeconds: z.number().min(1.5).max(6).default(3.5),
    /** Notes that one instrument strikes after the last chord lands: "G4@74", "C5@71+0.14s". */
    flourish: z.object({ instrument: z.string(), notes: z.array(written(parseFlourish)).min(1) }).strict().optional(),
    /** How much louder the ending is, in dB. */
    bloom: z.number().min(0).max(6).default(0),
  })
  .strict();

export const ScoreSchema = z
  .object({
    'etoki-score': z.literal(1, { error: 'set "etoki-score: 1" (the Score format version)' }),
    name: Name,
    description: z.string().optional(),
    bpm: z.number().min(50).max(180),
    meter: z.enum(['4/4', '3/4', '6/8']).default('4/4'),
    /** Where the second eighth of a beat falls: 0 for even, about 0.62 for swung. */
    swing: z.union([z.literal(0), z.number().min(0.5).max(0.68)]).default(0),
    /** "D major", "A minor", or "none" for percussion. */
    key: written(parseKey),
    reverb: ReverbSchema.default('studio-warm'),
    /** How loud the Bed is under the voice, in LUFS. The voice is at -16. */
    loudness: z.number().min(-36).max(-20).default(BED_LOUDNESS),
    instruments: z.array(InstrumentSchema).min(1).max(15),
    sections: z.record(Name, SectionSchema),
    cadence: CadenceSchema.default(CadenceSchema.parse({})),
  })
  .strict()
  .superRefine((score, ctx) => {
    const wrong = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    const ids = score.instruments.map((i) => i.id);
    ids.forEach((id, i) => ids.indexOf(id) < i && wrong(['instruments', i, 'id'], `there are two instruments "${id}"; ids must differ`));
    const known = (id: string, path: (string | number)[]) => ids.includes(id) || wrong(path, `no instrument "${id}" (instruments: ${ids.join(', ')})`);
    if (Object.keys(score.sections).length === 0) wrong(['sections'], 'a Score needs at least one section');
    const beats = beatsPerBar(score.meter);
    for (const [name, section] of Object.entries(score.sections)) {
      for (const [id, track] of Object.entries(section.tracks)) {
        const path = ['sections', name, 'tracks', id];
        known(id, path);
        if (track.motif !== undefined) {
          const length = track.motif.reduce((sum, token) => sum + (readable(parseNotes, token)?.beats ?? NaN), 0);
          if (Math.abs(length - section.bars * beats) > 0.01) wrong([...path, 'motif'], `it lasts ${Number(length.toFixed(2))} beats, but the section ${section.bars * beats} (${section.bars} bars of ${beats}); add rests (".:1") or take notes away`);
        }
        if (track.pattern !== undefined && section.chords === undefined && !WITHOUT_CHORDS.has(track.pattern)) wrong([...path, 'pattern'], `"${track.pattern}" plays the section's chords, and it has none; give the section "chords"`);
      }
    }
    for (const id of Object.keys(score.cadence.tracks)) known(id, ['cadence', 'tracks', id]);
    const { flourish, decaySeconds } = score.cadence;
    if (flourish === undefined) return;
    known(flourish.instrument, ['cadence', 'flourish', 'instrument']);
    const latest = decaySeconds - SHORTEST_FLOURISH;
    flourish.notes.forEach((text, i) => {
      if ((readable(parseFlourish, text)?.after ?? 0) > latest + 1e-6) wrong(['cadence', 'flourish', 'notes', i], `"${text}" comes too late to be heard, for the Bed is silent ${decaySeconds} s after the last chord; strike it ${Number(latest.toFixed(2))} s after that chord at the latest, or raise "decaySeconds"`);
    });
  });

/** Print it with `etoki schema score`. */
export const scoreJsonSchema = (): unknown => z.toJSONSchema(ScoreSchema, { io: 'input' });

export type Score = z.infer<typeof ScoreSchema>;
export type ScoreInstrument = Score['instruments'][number];
export type ScoreTrack = z.infer<typeof TrackSchema>;

/** The recordings that a Score's instruments need. */
export const recordingsFor = (score: Score): RecordingSet[] => [...new Set(score.instruments.flatMap((i) => setsOf(i.sound)))];

export const beatsPerBar = (meter: Score['meter']): number => (meter === '4/4' ? 4 : 3);

/** A note of a flourish and when it is struck, in seconds after the last chord. */
export function parseFlourish(text: string): { notes: ReturnType<typeof parseNotes>['notes']; after: number } {
  const [, notes, after] = /^([^:]+?)(?:\+(\d+(?:\.\d+)?)s)?$/.exec(text.trim()) ?? [];
  if (notes === undefined) throw new Error(`cannot read ${JSON.stringify(text)}; write a note and when it is struck, such as "C5@71+0.14s"`);
  return { notes: parseNotes(notes).notes, after: Number(after ?? 0) };
}

export type Room = Exclude<Score['reverb'], string> | undefined;

/** The room a Score is played in; none for `dry`. */
export function roomOf({ reverb }: Score): Room {
  if (reverb === 'dry') return undefined;
  if (reverb === 'studio-warm') return { seconds: 1.25, lowpass: 3800, wet: 0.2 };
  if (reverb === 'hall-subtle') return { seconds: 2.05, lowpass: 3200, wet: 0.3 };
  return reverb;
}

/** Where Etoki's own Scores are: beside this module, or in a build. */
function scoresDir(): string {
  const found = ['./scores', '../../dist/scores'].map((path) => fileURLToPath(new URL(path, import.meta.url))).find(existsSync);
  if (found === undefined) throw new Error('Etoki has no Scores next to it; install it again, or build it with "npm run build"');
  return found;
}

/** The Scores that Etoki ships, by name. */
export const starterScores = (): string[] => readdirSync(scoresDir()).filter((file) => file.endsWith('.yaml')).map((file) => basename(file, '.yaml')).sort();

export const starterScoreFile = (name: string): string => join(scoresDir(), `${name}.yaml`);
