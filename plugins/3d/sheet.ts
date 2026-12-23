import { definePrepare } from 'etoki';
import { isCad, type AssemblyFile } from './src/model.ts';
import { after } from './src/pose.ts';
import { movementsOf } from './src/prepare/movements.ts';
import { everyPart } from './src/prepare/parts.ts';
import { readAssemblyFile } from './src/prepare/read.ts';
import { toUnitSize } from './src/prepare/size.ts';
import { movementsText, sheetEntries, sheetText, type SheetEntry } from './src/sheet/entries.ts';
import { layoutSheet } from './src/sheet/layout.ts';
import { drawPage } from './src/sheet/page.ts';

/** The Part sheet of a Model: its pages as pictures, and the list that goes with them as text. Run by `etoki parts`, and cached like preparing. */
export default definePrepare<AssemblyFile>(async ({ model, source, openPage }) => {
  const { document, shapes, stood } = await readAssemblyFile(model, source);
  // A GLB's lengths are the file's own, metres by glTF's rule. CAD comes through the kernel in metres too, but its authors work in millimetres.
  const cad = isCad(model.file);
  const unit = cad ? 'mm' : 'm';
  const entries = sheetEntries(shapes, model).map((entry) => (cad ? { ...entry, size: entry.size.map((length) => length * 1000) as SheetEntry['size'] } : entry));
  const pages = layoutSheet(entries, model.file.split('/').pop()!, unit);
  // Last, for this sizes the shapes. As when preparing: a Part that is left out does not move.
  const kept = everyPart(shapes, model).filter((part) => !part.leftOut);
  const movements = kept.length === 0 ? undefined : movementsOf(document, kept, after(toUnitSize(kept), stood));
  const text = [sheetText(entries, unit), ...(movements === undefined ? [] : [movementsText(movements)])].join('\n\n');
  const page = await openPage();
  const files: Record<string, Uint8Array> = {};
  for (const [i, drawn] of pages.entries()) files[i === 0 ? 'part-sheet.png' : `part-sheet-${i + 1}.png`] = await drawPage(page, drawn);
  return { data: { text, pages: Object.keys(files) }, files };
});
