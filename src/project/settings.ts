import { z } from 'zod';
import { VOICE_NAMES } from '../voice/voices.ts';

const colour = (fallback: string) =>
  z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, { error: 'expected a hex colour such as "#2457d6"' }).default(fallback);

/** Style, colours and font of every frame. With a Style, the other fields are for what should differ from it. */
export const ThemeSchema = z
  .object({
    /** A Style that Etoki ships, by name, or a style file relative to the project folder. Without one, frames are drawn plainly in the colours below. */
    style: z.string().min(1).optional(),
    /** `styled` lets a Style decide how products are drawn; `original` keeps the look of their files. */
    products: z.enum(['styled', 'original'], { error: 'must be "styled" (drawn in the Style) or "original" (as their files have them)' }).optional(),
    background: colour('#ffffff'),
    /** Main colour for text and outlines. */
    ink: colour('#1f2a44'),
    /** Fill of cards and boxes. */
    surface: colour('#eef2f8'),
    /** Emphasis colour. */
    accent: colour('#2457d6'),
    /** Colour of things that are wrong, such as overlapping work on a timeline. */
    warning: colour('#d1452c'),
    /** Caption text colour. */
    caption: colour('#1f2a44'),
    /** "Inter" (embedded) or a font file (.woff2, .woff, .ttf) relative to the project folder, embedded into every frame. */
    font: z.string().min(1).regex(/^[^"<>&;{}()]+$/, { error: 'expected "Inter" or a font file such as "fonts/brand.woff2"' }).default('Inter'),
  })
  .strict()
  .superRefine((theme, ctx) => {
    if (theme.products !== undefined && theme.style === undefined) ctx.addIssue({ code: 'custom', path: ['products'], message: 'it says how a Style draws products, so give theme a "style" too, or leave this out: without a Style products keep the look of their files' });
  });

export const OutputSchema = z
  .object({
    width: z.number().int().min(16).max(7680).default(1920),
    height: z.number().int().min(16).max(4320).default(1080),
    fps: z.number().int().min(1).max(120).default(30),
    /** `software` gives the same bytes on every machine; `gpu` is faster but not reproducible elsewhere. */
    renderer: z.enum(['software', 'gpu'], { error: 'must be "software" (the same bytes everywhere) or "gpu" (faster, uses the graphics card)' }).default('software'),
  })
  .strict();

/**
 * The narration voice. Present (even empty) makes the project voiced: every Beat is
 * spoken locally and the voice's word timings replace the reading-speed estimate.
 */
export const VoiceSchema = z
  .object({
    /** A Kokoro voice id. */
    name: z
      .string()
      .default('af_heart')
      .refine((name) => (VOICE_NAMES as readonly string[]).includes(name), {
        error: (issue) => `unknown voice ${JSON.stringify(issue.input)}; choose one of: ${VOICE_NAMES.join(', ')}`,
      }),
    /** 1 is the voice's natural pace. */
    speed: z.number({ error: 'must be a number between 0.5 and 2' }).min(0.5, { error: 'must be between 0.5 and 2' }).max(2, { error: 'must be between 0.5 and 2' }).default(1),
    /** The voice follows the moods that the Script gives its music (`music: { mood: calm }`): calmer, livelier, slower or faster. */
    moods: z.boolean({ error: 'must be true or false' }).default(false),
    /**
     * Words the voice says wrongly: a word as written to what to say instead, plain words
     * (`cube control`) or Kokoro phonemes between slashes (`/kjˈub kəntɹˈOl/`).
     */
    pronounce: z
      .record(
        z.string(),
        z.string().refine((said) => said.trim().replace(/^\/(.*)\/$/s, '$1').trim() !== '', {
          error: 'the pronunciation is empty; say what the voice should say instead, as words or as phonemes between slashes',
        }),
      )
      // A key with a space could never match: narration is matched one word at a time.
      .superRefine((pronounce, ctx) => {
        for (const word of Object.keys(pronounce).filter((w) => /\s/.test(w))) {
          ctx.addIssue({ code: 'custom', message: `the pronounced word ${JSON.stringify(word)} contains a space; keys are single words, as written in the narration` });
        }
      })
      .default({}),
  })
  .strict();

/** Quiet music under the explainer. */
export const BedSchema = z
  .object({
    /** A Score that Etoki ships, by name, a Plugin's (`acme/morning`), or a Score file relative to the project folder. */
    score: z.string().min(1).optional(),
    /** Finished music instead of a Score: a WAV file relative to the project folder, or a Plugin's (`acme/theme`). */
    file: z.string().min(1).optional(),
    /** Play the Score in this key, such as "E major"; as it is written by default. With `file`, the key it is in, for the Sound effects. */
    key: z.string().min(1).default('auto'),
  })
  .strict()
  .refine((bed) => (bed.score === undefined) !== (bed.file === undefined), { message: 'give the Bed a "score" (a Score by name or file) or a "file" (a WAV file), one of them' });

export const EffectsSchema = z
  .object({
    /** `sfz` plays recordings, `modal` calculates most of them, `none` plays no Sound effects. Only `{sound …}` in the Script asks for one. */
    engine: z.enum(['sfz', 'modal', 'none'], { error: 'must be "sfz" (recorded), "modal" (calculated) or "none"' }).default('sfz'),
    /** Another sound in the place of one of Etoki's, in every Script: one of the project (`sounds/<name>.wav`) or of a Plugin (`acme/chime`). */
    replace: z.record(z.string(), z.string().min(1)).optional(),
  })
  .strict();

/** Present (even empty) makes the project's sound mixed: the voice gets its loudness, and a Bed and Sound effects play when asked for. */
export const SoundSchema = z.object({ bed: BedSchema.optional(), effects: EffectsSchema.optional() }).strict();

/** The Presentation's file. */
export const PresentationSchema = z
  .object({
    /** `embedded` keeps the Presentation one file; `files` writes its videos next to it, for videos too big to embed. */
    footage: z.enum(['embedded', 'files'], { error: 'must be "embedded" (one HTML file) or "files" (videos in a folder next to it)' }).default('embedded'),
  })
  .strict();

/** The project settings file, `etoki.yaml`, at the root of a user's project. */
export const ProjectSettingsSchema = z
  .object({
    etoki: z.literal(1, { error: 'set "etoki: 1" (the project settings format version)' }),
    /** Plugins by local path, git URL or npm name (loaded from ticket 06 on). */
    plugins: z.array(z.string().min(1)).default([]),
    theme: ThemeSchema.default(ThemeSchema.parse({})),
    output: OutputSchema.default(OutputSchema.parse({})),
    voice: VoiceSchema.optional(),
    sound: SoundSchema.optional(),
    presentation: PresentationSchema.default(PresentationSchema.parse({})),
  })
  .strict();

export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;
export type ThemeSettings = z.infer<typeof ThemeSchema>;
/** The colours and the font family that Components draw with. */
export type Theme = Omit<ThemeSettings, 'style' | 'products'>;
export type OutputSettings = z.infer<typeof OutputSchema>;
export type VoiceSettings = z.infer<typeof VoiceSchema>;
export type SoundSettings = z.infer<typeof SoundSchema>;
export type BedSettings = z.infer<typeof BedSchema>;

export const SETTINGS_FILE = 'etoki.yaml';
