import { readFileSync } from 'node:fs';
import { definePrepare } from 'etoki';
import type { PreparedSheet, Sheet } from './src/sheet.ts';

/** Turns the text into a PNG, one pixel per character, with a page of Etoki's browser. */
export default definePrepare<Sheet>(async ({ model, source, openPage }) => {
  const rows = readFileSync(source(model.file), 'utf8').trim().split('\n');
  const columns = rows[0]!.length;
  const odd = rows.findIndex((row) => row.length !== columns);
  if (odd >= 0) throw new Error(`${model.file}: line ${odd + 1} is ${rows[odd]!.length} characters long, and the first one ${columns}; make every line as long`);
  const page = await openPage();
  const png = await page.evaluate(
    ([rows, ink]) => {
      const canvas = document.createElement('canvas');
      canvas.width = rows[0]!.length;
      canvas.height = rows.length;
      const ctx = canvas.getContext('2d')!;
      rows.forEach((row, y) =>
        [...row].forEach((c, x) => {
          ctx.fillStyle = c === '#' ? ink : '#ffffff';
          ctx.fillRect(x, y, 1, 1);
        }),
      );
      return canvas.toDataURL('image/png').split(',')[1]!;
    },
    [rows, model.ink] as const,
  );
  const data: PreparedSheet = { image: 'sheet.png', columns, rows: rows.length };
  return { data, files: { 'sheet.png': Buffer.from(png, 'base64') } };
});
