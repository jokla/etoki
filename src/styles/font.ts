/**
 * Reads how wide a font's letters are from its file (.ttf, .otf, .woff, .woff2), so that text is laid
 * out by its real width, the same in Node and in the browser. Only what that takes is read: which
 * glyph a letter is (`cmap`) and how far each glyph moves on (`hmtx`).
 */
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import type { Letters } from './style.ts';

/** Tables a WOFF2 file names by number (WOFF 2.0, section 4.1). */
const KNOWN = 'cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
  .split(' ')
  .map((tag) => tag.replace('_', ' '));

type Tables = Map<string, Buffer>;

/** The width of each of `letters` that the font has, as a share of its size. Throws when the file is not a font it can read. */
export function lettersOf(font: Buffer, letters: Iterable<string>): Letters {
  const tables = tablesOf(font);
  const table = (tag: string) => {
    const found = tables.get(tag);
    if (found === undefined) throw new Error(`it has no "${tag}" table`);
    return found;
  };
  const unitsPerEm = table('head').readUInt16BE(18);
  const metrics = table('hhea').readUInt16BE(34);
  const { data: hmtx, step } = table('hmtx').length >= metrics * 4 ? { data: table('hmtx'), step: 4 } : { data: table('hmtx').subarray(1), step: 2 };
  const glyphOf = glyphs(table('cmap'));
  const out: Record<string, number> = {};
  for (const letter of new Set(letters)) {
    const glyph = glyphOf(letter.codePointAt(0)!);
    if (glyph !== 0) out[letter] = Math.round((hmtx.readUInt16BE(Math.min(glyph, metrics - 1) * step) / unitsPerEm) * 1000) / 1000;
  }
  return out;
}

function tablesOf(font: Buffer): Tables {
  const kind = font.toString('latin1', 0, 4);
  if (kind === 'wOF2') return woff2(font);
  if (kind === 'wOFF') return woff(font);
  if (kind === 'ttcf') throw new Error('it is a collection of fonts; name a file with one');
  if (kind !== 'OTTO' && kind !== 'true' && font.readUInt32BE(0) !== 0x00010000) throw new Error('it is not a font file');
  return new Map(
    Array.from({ length: font.readUInt16BE(4) }, (_, i) => {
      const at = 12 + 16 * i;
      const start = font.readUInt32BE(at + 8);
      return [font.toString('latin1', at, at + 4), font.subarray(start, start + font.readUInt32BE(at + 12))];
    }),
  );
}

function woff(font: Buffer): Tables {
  return new Map(
    Array.from({ length: font.readUInt16BE(12) }, (_, i) => {
      const at = 44 + 20 * i;
      const [start, packed, full] = [4, 8, 12].map((offset) => font.readUInt32BE(at + offset)) as [number, number, number];
      const data = font.subarray(start, start + packed);
      return [font.toString('latin1', at, at + 4), packed < full ? inflateSync(data) : data];
    }),
  );
}

function woff2(font: Buffer): Tables {
  if (font.toString('latin1', 4, 8) === 'ttcf') throw new Error('it is a collection of fonts; name a file with one');
  let at = 48;
  const number = () => {
    for (let value = 0; ; ) {
      const byte = font[at++]!;
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
  };
  const entries = Array.from({ length: font.readUInt16BE(12) }, () => {
    const flags = font[at++]!;
    const tag = (flags & 63) === 63 ? font.toString('latin1', at, (at += 4)) : KNOWN[flags & 63]!;
    const full = number();
    // `glyf` and `loca` are changed unless version 3 says not; the others only when a version says so.
    const changed = tag === 'glyf' || tag === 'loca' ? flags >> 6 !== 3 : flags >> 6 !== 0;
    return { tag, length: changed ? number() : full };
  });
  const data = brotliDecompressSync(font.subarray(at, at + font.readUInt32BE(20)));
  let start = 0;
  return new Map(entries.map(({ tag, length }) => [tag, data.subarray(start, (start += length))]));
}

/** Gives the glyph for a code point, 0 when the font has none. Formats 4 and 12, which are what fonts for Unicode use. */
function glyphs(cmap: Buffer): (code: number) => number {
  const subtables = Array.from({ length: cmap.readUInt16BE(2) }, (_, i) => cmap.subarray(cmap.readUInt32BE(4 + 8 * i + 4)));
  const wide = subtables.find((t) => t.readUInt16BE(0) === 12);
  if (wide !== undefined) {
    const groups = Array.from({ length: wide.readUInt32BE(12) }, (_, i) => [0, 4, 8].map((o) => wide.readUInt32BE(16 + 12 * i + o)) as [number, number, number]);
    return (code) => {
      const group = groups.find(([from, to]) => code >= from && code <= to);
      return group === undefined ? 0 : group[2] + code - group[0];
    };
  }
  const table = subtables.find((t) => t.readUInt16BE(0) === 4);
  if (table === undefined) throw new Error('it does not say which letters it has in a way that is understood');
  const segments = table.readUInt16BE(6) / 2;
  const read = (list: number, i: number) => table.readUInt16BE(14 + list * 2 * segments + (list > 0 ? 2 : 0) + 2 * i);
  return (code) => {
    for (let i = 0; i < segments; i++) {
      if (code > read(0, i)) continue;
      const from = read(1, i);
      if (code < from) return 0;
      const [delta, offset] = [read(2, i), read(3, i)];
      if (offset === 0) return (code + delta) & 0xffff;
      const glyph = table.readUInt16BE(14 + 6 * segments + 2 + 2 * i + offset + 2 * (code - from));
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
    return 0;
  };
}
