/** The `3d/assembly` Model: as an author writes it, and as Components get it once prepared. */
import { TONES, z } from 'etoki';
import { MaterialSchema } from './materials.ts';

/** How a Part is called in Cues: an id as everywhere in Etoki. */
const PART_ID = /^[a-z][a-z0-9-]*$/;

/** What is kept of a Part in the prepared Assembly. */
const Keep = z.enum(['all', 'shell', 'none'], 'expected all, shell (only what can be seen from outside the Part) or none (left out)');

const AXES = ['x', 'y', 'z', '+x', '+y', '+z', '-x', '-y', '-z'] as const;

/** What an author corrects of how a Part comes apart. What is left out stays as Etoki works it out. */
const Correction = z
  .object({
    axis: z.enum(AXES, 'expected x, y or z, or one way along it, e.g. -x (x is to the right, y up, z to the front)').optional().describe('The axis it moves along: x to the right, y up, z to the front; "-x" is to the left'),
    distance: z.number().positive('expected more than 0; for the other way, write e.g. "axis: -x", and to keep the Part in place "explode: false"').optional().describe('How far it goes; 1 is the longest side of the Assembly'),
    order: z.number().int('expected a whole number, 1 or more').min(1, 'expected 1 or more; 1 leaves first').optional().describe('Its turn: 1 leaves first and returns last'),
  })
  .strict();
export type Correction = z.infer<typeof Correction>;

const TONE = `expected a tone: a whole number from 1 to ${TONES}, whose colour the Style decides`;

const PartModel = z
  .object({
    from: z.array(z.string().min(1)).min(1, 'name at least one shape, e.g. ["Motor", "Gear*"]').describe('Names in the file; * matches any text, "Frame/*" is what is directly inside Frame, and "/Screw*" only what is at the top of the file. Everything under a name goes with it'),
    label: z.string().min(1).optional().describe('How the Part is called on screen; its id by default'),
    material: MaterialSchema.optional().describe('What the whole Part is made of; as in the file by default'),
    tone: z.number().int(TONE).min(1, TONE).max(TONES, TONE).optional().describe('In a project with a Style: the colour of the Part by number, which the Style decides. Parts without one are then drawn quietly; if no Part has one, they get them in turn'),
    keep: Keep.optional().describe('"shell" keeps only what can be seen from outside the Part on its own, "none" leaves it out of everything; the Assembly\'s `keep` by default'),
    explode: z
      .custom<unknown>((value) => value === false || (typeof value === 'object' && value !== null), 'expected what to correct, e.g. { axis: x, distance: 1.5, order: 2 }, or false to keep the Part in place')
      // Not a union, whose errors do not say what is wrong.
      .transform((value, ctx): Correction | false => {
        if (value === false) return false;
        const { success, data, error } = Correction.safeParse(value);
        if (success) return data;
        for (const { path, message } of error.issues) ctx.addIssue({ code: 'custom', path, message });
        return z.NEVER;
      })
      .optional()
      .describe('How it comes apart, where Etoki should do otherwise; false keeps it in place'),
  })
  .strict();

const ViewModel = z
  .object({
    from: z
      .tuple([z.number(), z.number(), z.number()])
      .refine((from) => from.some((x) => x !== 0), 'give a direction to look from, e.g. [0, 0.2, 1] for the front, a little from above')
      .describe('Where the camera stands, seen from what it looks at: x to the right, y up, z to the front. Only the direction counts; the distance follows from the size'),
    look: z.union([z.string(), z.array(z.string()).min(1)]).optional().describe('What it shows: a Part, by its id, or a list of Parts together; the whole Assembly by default'),
  })
  .strict();

const DETAILS = ['low', 'medium', 'high'] as const;
export type Detail = (typeof DETAILS)[number];

export const isStep = (file: string): boolean => /\.(step|stp)$/i.test(file);
/** A TypeScript file that builds the Parts: code, not a file of CAD. */
export const isCode = (file: string): boolean => /\.ts$/i.test(file);
/** Whatever comes out of CAD, drawn or exported, whose z is up and whose curves are triangulated here. */
export const isCad = (file: string): boolean => isStep(file) || isCode(file);

export const AssemblyModel = z
  .object({
    file: z
      .string()
      .regex(/\.(glb|step|stp|ts)$/i, 'expected a .glb, .step, .stp or .ts file, relative to the Model file; export the product as binary glTF (GLB), or as STEP from a CAD tool, or write the Parts as code in a .ts file')
      .describe('The product, a GLB or STEP file, or a TypeScript file that builds the Parts, relative to the Model file'),
    detail: z.enum(DETAILS).optional().describe('How closely the triangles of a STEP file or of Parts written as code follow its curved surfaces, relative to the size of the Assembly; "medium" by default. Less detail makes the output smaller'),
    up: z.enum(['y', 'z']).optional().describe('The axis of the file that points up: by default z in a STEP file or code and y in a GLB'),
    keep: Keep.default('all').describe('For Parts that do not say otherwise, and for shapes that no Part claims; with "shell" those become one Part, "rest", whose Shell is taken as a whole'),
    look: z.enum(['styled', 'original'], 'expected styled (drawn in the project\'s Style) or original (its own materials and colours)').optional().describe('In a project with a Style: "styled" draws the product in it, "original" keeps the materials and colours it has in the file. By default `theme.products` in etoki.yaml decides for all products'),
    perspective: z.boolean('expected true or false; false shows Parts at different depths at the same size').optional().describe('false: a camera without perspective, so that Parts at different depths come out at the same size; true by default'),
    parts: z
      .record(z.string(), PartModel)
      .default({})
      .superRefine((parts, ctx) => {
        for (const id of Object.keys(parts)) {
          if (!PART_ID.test(id)) ctx.addIssue({ code: 'custom', path: [id], message: 'Cues name a Part by this, so use lowercase letters, digits and dashes, starting with a letter (e.g. "gear-box")' });
        }
      })
      .describe('The Parts by id. Shapes that none of them claims are grouped by the outermost names in the file'),
    views: z
      .record(z.string(), ViewModel)
      .default({})
      .superRefine((views, ctx) => {
        for (const id of Object.keys(views)) {
          if (!PART_ID.test(id)) ctx.addIssue({ code: 'custom', path: [id], message: 'Cues name a view by this, so use lowercase letters, digits and dashes, starting with a letter (e.g. "front-left")' });
        }
      })
      .describe('Places for the camera, by the name that Cues give: {device view front}'),
  })
  .strict()
  .refine(({ file, detail }) => detail === undefined || isCad(file), { path: ['detail'], message: 'only for STEP files and Parts written as code; a GLB holds triangles already, so set the detail where it is exported' });

/** The Model as written. */
export type AssemblyFile = z.infer<typeof AssemblyModel>;

export type Vec3 = [number, number, number];
/** A turn: x, y, z, w, as in glTF. */
export type Quaternion = [number, number, number, number];

/** A box along the axes of the Assembly. */
export interface Box3 {
  min: Vec3;
  max: Vec3;
}

export interface PreparedPart {
  /** Its id, which Cues name it by. */
  name: string;
  /** How it is called on screen. */
  label: string;
  /** Its colour in a Style, by number. */
  tone?: number;
  /** Where the Part is while the Assembly is closed. */
  box: Box3;
  /** Where its surface is within that, as a few boxes: what is between them is empty. */
  surface: Box3[];
  /** Its outermost points, all around: enough to know how far it reaches in any direction, however it is turned. Only for Parts that a Movement turns. */
  outermost?: Vec3[];
  /** Points on its surface, spread over all of it: the boxes hold some empty space too. */
  points: Vec3[];
  /** The middle of its box is on or behind its surface from every side, as in a block, and not in a frame or an L. */
  filled?: true;
  /** Whether it bends what is seen through it, which is slow to draw. */
  refracts?: true;
  /** It has the material glow: a lamp, or a beam of light. */
  glows?: true;
  /** Whether only its Shell is kept: it cannot be opened or seen into. */
  shell?: true;
  /** The Shell it is inside, unseen while the Assembly is closed. */
  inside?: string;
  /** How many triangles it has in the prepared file. */
  triangles: number;
  /** Where it goes when the Assembly opens; null if it is kept in place. */
  open: Opening | null;
  /** Its largest flat face, where a picture can be drawn on it; null if it has none. */
  face: Face | null;
}

/**
 * A rectangle around a flat face of a Part, as the closed Assembly has it. A picture drawn on it
 * has its top towards `normal × right` and is seen from the side `normal` points to.
 */
export interface Face {
  centre: Vec3;
  /** Out of the Part. */
  normal: Vec3;
  /** Along the face, to the right as seen from in front of it. */
  right: Vec3;
  /** Width along `right`, height upwards. */
  size: [number, number];
}

export interface Opening {
  /** How far the Part goes from its place in the closed Assembly. */
  offset: Vec3;
  /** Its turn: 1 is the first to leave and the last to return. */
  order: number;
}

/**
 * The Model once prepared: plain data, the same in Node and in the page. Lengths are in
 * Assembly units: its longest side is 1 and its centre the origin, whatever the file's units. Y is up.
 */
export interface PreparedAssembly {
  /** The prepared GLB. Its scene has one node per Part, under the Part's id. */
  file: string;
  /** What the Model says about being drawn in the project's Style. */
  look?: 'styled' | 'original';
  /** The camera has none. */
  perspective?: false;
  parts: PreparedPart[];
  views: Record<string, AssemblyFile['views'][string]>;
  /** How many turns it takes to open; no Part's `order` is higher. */
  steps: number;
  /** The Movements its file carries, by the ids that Cues name them by; absent when there are none. */
  movements?: Record<string, Movement | BrokenMovement>;
}

/** A named motion of the Parts, which starts where the closed Assembly has them. */
export interface Movement {
  /** In seconds, as the file has it. */
  length: number;
  /** The Parts that it moves, by id. */
  parts: Record<string, PartMotion>;
}

/** An animation in the file that cannot be played, and why, written for the author. */
export interface BrokenMovement {
  problem: string;
}

/** How a Part moves: where it is at some times, and evenly from each to the next. */
export interface PartMotion {
  /** The point of the closed Part that it turns and grows around: `places` says where that goes. */
  about: Vec3;
  /** The axes that `sizes` are along, as a turn; those of the Assembly by default. */
  axes?: Quaternion;
  /** In seconds from the start, which is the first. */
  times: number[];
  places: Vec3[];
  /** Against how the closed Assembly has it; absent if it never turns. */
  turns?: Quaternion[];
  /** 1 is as large as in the closed Assembly; absent if it keeps its size. */
  sizes?: Vec3[];
}

/** What the prepared GLB is called. */
export const ASSEMBLY_FILE = 'assembly.glb';
