import { z } from 'zod';

/** Readable identifiers used for Chapters, Beats, Snapshots and Cue targets. */
export const Id = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'use lowercase letters, digits and dashes, starting with a letter (e.g. "frame-router")');

/** A length of time written as "1.5s" or "300ms". */
export const Duration = z
  .string()
  .regex(/^\d+(\.\d+)?(ms|s)$/, 'write a duration such as "1.5s" or "300ms"');

export const BeatSchema = z
  .object({
    id: Id,
    /** Narration with inline Cues, e.g. "Frames go to the {detector pulse} detector." */
    say: z.string().optional(),
    /** How long the settled frame stays on screen after the narration ends. */
    hold: Duration.optional(),
    /** Fixed length for the whole Beat; required when there is no narration. */
    duration: Duration.optional(),
    /** Export the settled frame at the end of this Beat as a Snapshot (true = named after the Beat). */
    snapshot: z.union([z.boolean(), Id]).optional(),
  })
  .strict()
  .refine((b) => (b.say !== undefined && b.say.trim() !== '') || b.duration !== undefined, {
    message: 'a Beat needs narration ("say") or a fixed "duration"',
  });

export const ChapterSchema = z
  .object({
    id: Id,
    title: z.string().optional(),
    beats: z.array(BeatSchema).min(1, 'a Chapter needs at least one Beat'),
  })
  .strict();

export const TimingSchema = z
  .object({
    /** Reading speed used to estimate word timings when there is no voice. */
    wordsPerMinute: z.number().min(60).max(300).default(150),
    /** Default hold after each Beat's narration. */
    hold: Duration.default('1s'),
  })
  .strict();

export const ScriptSchema = z
  .object({
    etoki: z.literal(1, { error: 'set "etoki: 1" (the Script format version)' }),
    title: z.string().min(1),
    /** Paths of the Models this Script tells a story about, relative to the Script. */
    models: z.array(z.string()).default([]),
    timing: TimingSchema.default({ wordsPerMinute: 150, hold: '1s' }),
    chapters: z.array(ChapterSchema).min(1, 'a Script needs at least one Chapter'),
  })
  .strict()
  .superRefine((script, ctx) => {
    const seen = new Map<string, string>();
    script.chapters.forEach((chapter, ci) => {
      const check = (id: string, path: (string | number)[], what: string) => {
        const previous = seen.get(id);
        if (previous) {
          ctx.addIssue({ code: 'custom', path, message: `${what} id "${id}" is already used by a ${previous}; ids must be unique in a Script` });
        } else {
          seen.set(id, what);
        }
      };
      check(chapter.id, ['chapters', ci, 'id'], 'Chapter');
      chapter.beats.forEach((beat, bi) => {
        check(beat.id, ['chapters', ci, 'beats', bi, 'id'], 'Beat');
        if (typeof beat.snapshot === 'string') {
          check(beat.snapshot, ['chapters', ci, 'beats', bi, 'snapshot'], 'Snapshot');
        }
      });
    });
  });

export type Script = z.infer<typeof ScriptSchema>;
export type Chapter = z.infer<typeof ChapterSchema>;
export type Beat = z.infer<typeof BeatSchema>;

/** JSON Schema for editors and the Director. */
export function scriptJsonSchema(): unknown {
  return z.toJSONSchema(ScriptSchema, { io: 'input' });
}

/** Parse "1.5s" / "300ms" / "+0.3s" / "-200ms" into seconds. */
export function parseDuration(text: string): number {
  const match = /^([+-]?)(\d+(?:\.\d+)?)(ms|s)$/.exec(text);
  if (!match) throw new Error(`"${text}" is not a duration; write something like "1.5s" or "300ms"`);
  const [, sign, value, unit] = match;
  const seconds = Number(value) / (unit === 'ms' ? 1000 : 1);
  return sign === '-' ? -seconds : seconds;
}
