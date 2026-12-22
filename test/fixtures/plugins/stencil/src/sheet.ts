import { defineComponent, z } from 'etoki';

export const SheetModel = z
  .object({
    /** A text file, relative to the Model: `#` is ink, `.` is paper. */
    file: z.string(),
    ink: z.string().default('#000000'),
  })
  .strict();

export type Sheet = z.infer<typeof SheetModel>;

/** What Components get once the Sheet is prepared. */
export interface PreparedSheet {
  image: string;
  columns: number;
  rows: number;
}

/** The sheet, stretched over its whole area. */
export const sheet = defineComponent<Record<string, never>>({
  type: 'sheet',
  params: z.object({}).strict() as z.ZodType<Record<string, never>>,
  actions: ['appear', 'hide'],
  picture: ({ area, model }) => ({ box: area, data: { image: (model as PreparedSheet).image } }),
  draw: () => ({ kind: 'group', children: [] }),
});
