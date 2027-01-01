import { z } from 'zod';
import { MOODS, REVEALS } from '../sound/names.ts';

/** Readable identifiers used for Chapters, Beats, Snapshots and Cue targets. */
export const Id = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'use lowercase letters, digits and dashes, starting with a letter (e.g. "frame-router")');

/** A length of time written as "1.5s" or "300ms". */
export const Duration = z
  .string()
  .regex(/^\d+(\.\d+)?(ms|s)$/, 'write a duration such as "1.5s" or "300ms"');

/** A Component type: a core one ("callout") or a Plugin's ("plugin-name/type"). */
export const ComponentType = z
  .string()
  .regex(/^([a-z0-9][a-z0-9-]*\/)?[a-z][a-z0-9-]*$/, 'write a core Component type such as "callout" or a Plugin one as "plugin-name/type"');

const fraction = (fallback: number) => z.number().min(0).max(1).default(fallback);

/**
 * The region of the stage (the frame above the caption band) an instance lays out in, as
 * fractions of the stage: `{ x: 0.5, width: 0.5 }` is the right half. Default: the whole stage.
 */
export const AreaSchema = z
  .object({ x: fraction(0), y: fraction(0), width: fraction(1), height: fraction(1) })
  .strict()
  .refine((a) => a.x + a.width <= 1 + 1e-9, { message: 'x + width must be at most 1, so the area stays on the stage' })
  .refine((a) => a.y + a.height <= 1 + 1e-9, { message: 'y + height must be at most 1, so the area stays on the stage' })
  .refine((a) => a.width > 0 && a.height > 0, { message: 'width and height must be more than 0' });

export type Area = z.infer<typeof AreaSchema>;

/** The place every instance has: its own area. `{logo move home}` brings it back. */
export const HOME = 'home';

/** One Component instance on the stage. */
export const StageInstanceSchema = z
  .object({
    id: Id,
    component: ComponentType,
    /** Name of the Model (a key of `models`) this instance draws, if any. */
    model: Id.optional(),
    /** Parameters passed to the Component. */
    params: z.record(z.string(), z.unknown()).default({}),
    /** Where on the stage the instance lays out, as fractions of the stage; the whole stage by default, none with `on`. */
    area: AreaSchema.optional(),
    /** Other places on the stage, by name, that a Cue can move the instance to: `{logo move corner}`. It goes there whole, as large as fits. `home` is its own area. */
    places: z.record(Id, AreaSchema).optional(),
    /** Draw the instance's picture on an element of another instance that offers a surface, such as a Part, instead of in an area: "device.monitor". */
    on: z
      .string()
      .regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/, 'name an element of another instance, written instance.element, e.g. "device.monitor"')
      .optional(),
    /** With `on`: how far to turn the picture clockwise on its surface, in degrees. */
    turn: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)], { error: 'turn in steps of 90: 0, 90, 180 or 270 (degrees, clockwise)' }).optional(),
    /** Elements start hidden unless the instance is declared visible; `{<instance> appear}` shows the instance with every element. */
    visible: z.boolean().default(false),
  })
  .strict()
  .refine((i) => i.on === undefined || i.area === undefined, { path: ['area'], message: 'an instance drawn "on" another one has no area of its own; leave out one of them' })
  .refine((i) => i.on === undefined || i.places === undefined, { path: ['places'], message: 'an instance drawn "on" another one goes where that goes; leave out one of them' })
  .refine((i) => i.places?.[HOME] === undefined, { path: ['places', HOME], message: `"${HOME}" is always the instance's own area; choose another name` })
  .refine((i) => i.turn === undefined || i.on !== undefined, { path: ['turn'], message: 'only turns a picture drawn "on" another instance; to turn one in an area, turn the video itself' })
  // The whole stage, unless the instance is drawn on another one.
  .transform((i) => (i.on === undefined && i.area === undefined ? { ...i, area: { x: 0, y: 0, width: 1, height: 1 } } : i));

const feeling = {
  mood: z.enum(MOODS, { error: `must be one of: ${MOODS.join(', ')}` }).optional(),
  /** A section of the project's Score by name, instead of the first with the mood. */
  section: z.string().min(1).optional(),
};

/** What a Chapter's Bed should feel like. Read and checked, but without effect, in a project without a Bed. */
export const ChapterMusicSchema = z.object(feeling).strict();

export const BeatMusicSchema = z
  .object({
    /** How much of the Bed plays under this Beat: as its narration allows, less, all of it, or nothing. */
    density: z.enum(['auto', 'sparse', 'full', 'silent'], { error: 'must be "auto", "sparse", "full" or "silent"' }).optional(),
    /** The Beat answers what was asked before it: the Bed leads up to its first word, and is all there on it. */
    reveal: z.enum(REVEALS, { error: 'must be "small", "medium" or "big"' }).optional(),
    /** In the place of the Chapter's, from this Beat to the next one that has its own, or the Chapter's end. */
    ...feeling,
  })
  .strict();

/** How a Beat is spoken. Read and checked, but without effect, in a project without a voice. */
export const BeatVoiceSchema = z
  .object({
    /** The feeling in the voice, by the names of the Bed's moods. */
    mood: z.enum(MOODS, { error: `must be one of: ${MOODS.join(', ')}` }).optional(),
    /** Against the project's speed: 1.1 is a tenth faster. */
    speed: z.number({ error: 'must be a number between 0.5 and 2' }).min(0.5, { error: 'must be between 0.5 and 2' }).max(2, { error: 'must be between 0.5 and 2' }).optional(),
  })
  .strict();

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
    music: BeatMusicSchema.optional(),
    voice: BeatVoiceSchema.optional(),
  })
  .strict()
  .refine((b) => (b.say !== undefined && b.say.trim() !== '') || b.duration !== undefined, {
    message: 'a Beat needs narration ("say") or a fixed "duration"',
  });

export const ChapterSchema = z
  .object({
    id: Id,
    title: z.string().optional(),
    music: ChapterMusicSchema.optional(),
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
    /** The Models this Script tells a story about: a name mapped to a Model file path, relative to the Script. */
    models: z
      .record(Id, z.string().min(1), {
        error: (issue) =>
          issue.code === 'invalid_type' && issue.expected === 'record'
            ? 'write "models" as a map from a name to a Model file, e.g. "pipeline: ../models/pipeline.yaml"'
            : issue.code === 'invalid_key'
              ? 'a model name must use lowercase letters, digits and dashes, starting with a letter (e.g. "pipeline")'
              : undefined,
      })
      .default({}),
    /** Script-wide stage: the Component instances that tell the story. */
    stage: z.array(StageInstanceSchema).default([]),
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
    script.stage.forEach((instance, si) => {
      const previous = seen.get(instance.id);
      if (previous) {
        ctx.addIssue({ code: 'custom', path: ['stage', si, 'id'], message: `Stage instance id "${instance.id}" is already used by a ${previous}; ids must be unique in a Script` });
      } else {
        seen.set(instance.id, 'Stage instance');
      }
      if (instance.model !== undefined && !(instance.model in script.models)) {
        const known = Object.keys(script.models);
        ctx.addIssue({
          code: 'custom',
          path: ['stage', si, 'model'],
          message: `no model named "${instance.model}" in "models"${known.length > 0 ? ` (declared: ${known.join(', ')})` : '; declare it under "models" first'}`,
        });
      }
    });
  });

export type Script = z.infer<typeof ScriptSchema>;
export type Chapter = z.infer<typeof ChapterSchema>;
export type StageInstance = z.infer<typeof StageInstanceSchema>;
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
