import { z } from 'zod';

/** Colours and font of every frame. */
export const ThemeSchema = z
  .object({
    background: z.string().default('#ffffff'),
    /** Main colour for text and outlines. */
    ink: z.string().default('#1f2a44'),
    /** Fill of cards and boxes. */
    surface: z.string().default('#eef2f8'),
    /** Emphasis colour. */
    accent: z.string().default('#2457d6'),
    /** Caption text colour. */
    caption: z.string().default('#1f2a44'),
    /** Font family; Inter is embedded, any other must be installed where frames are rasterised. */
    font: z.string().default('Inter'),
  })
  .strict();

export const OutputSchema = z
  .object({
    width: z.number().int().min(16).max(7680).default(1920),
    height: z.number().int().min(16).max(4320).default(1080),
    fps: z.number().int().min(1).max(120).default(30),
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
  })
  .strict();

export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;
export type Theme = z.infer<typeof ThemeSchema>;
export type OutputSettings = z.infer<typeof OutputSchema>;

export const SETTINGS_FILE = 'etoki.yaml';
