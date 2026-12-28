import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

export type Mp4Result = { ok: true; duration: number; sound?: true; soundBegins?: number } | { ok: false; problem: string };

/** Names of the video formats an MP4 often holds, for the author; others are named by their code. */
const FORMATS: Record<string, string> = { hvc1: 'H.265 (HEVC)', hev1: 'H.265 (HEVC)', av01: 'AV1', vp09: 'VP9', mp4v: 'MPEG-4 Part 2', apcn: 'ProRes', apch: 'ProRes' };

/** An index larger than this is not one. */
const MAX_INDEX = 256 * 1024 * 1024;

/**
 * The length of an MP4's video in seconds, whether it has sound, and where in it that begins if not at its start, from its index (the `moov` box) alone, so that a
 * project loads quickly and without a decoder however long its recordings are. `problem`
 * completes a sentence about the file ("is not an MP4 file").
 */
export function readMp4(file: string): Mp4Result {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const read = (offset: number, length: number) => {
      const buffer = Buffer.alloc(Math.max(0, Math.min(length, size - offset)));
      return buffer.subarray(0, readSync(fd, buffer, 0, buffer.length, offset));
    };
    for (let offset = 0, first = true; offset < size; first = false) {
      const box = header(read(offset, 16), 0, size - offset);
      if (box === undefined || (first && box.type !== 'ftyp')) return { ok: false, problem: 'is not an MP4 file' };
      if (box.type === 'moov') return box.size > MAX_INDEX ? { ok: false, problem: 'is damaged' } : videoIn(read(offset + box.head, box.size - box.head));
      offset += box.size;
    }
    return { ok: false, problem: 'has no index, so it is damaged or its recording was cut off' };
  } catch (error) {
    // The index points outside itself.
    if (error instanceof RangeError) return { ok: false, problem: 'is damaged' };
    throw error;
  } finally {
    closeSync(fd);
  }
}

interface BoxHeader {
  type: string;
  /** Bytes of the header, and of the whole box. */
  head: number;
  size: number;
}

function header(bytes: Buffer, at: number, left: number): BoxHeader | undefined {
  if (bytes.length < at + 8) return undefined;
  const short = bytes.readUInt32BE(at);
  const type = bytes.toString('latin1', at + 4, at + 8);
  if (short === 1 && bytes.length < at + 16) return undefined;
  // 1: a 64-bit size follows; 0: the box runs to the end.
  const [head, size] = short === 1 ? [16, Number(bytes.readBigUInt64BE(at + 8))] : [8, short === 0 ? left : short];
  return size < head || size > left ? undefined : { type, head, size };
}

/** The contents of every box of a type directly inside `bytes`. */
function boxes(bytes: Buffer, type: string): Buffer[] {
  const found: Buffer[] = [];
  for (let at = 0; at < bytes.length; ) {
    const box = header(bytes, at, bytes.length - at);
    if (box === undefined) break;
    if (box.type === type) found.push(bytes.subarray(at + box.head, at + box.size));
    at += box.size;
  }
  return found;
}

const inside = (bytes: Buffer, ...path: string[]): Buffer | undefined => path.reduce<Buffer | undefined>((b, type) => (b === undefined ? undefined : boxes(b, type)[0]), bytes);

/** A header box's units per second and its length in them. */
function clock(box: Buffer): { timescale: number; duration: number } {
  return box[0] === 1 ? { timescale: box.readUInt32BE(20), duration: Number(box.readBigUInt64BE(24)) } : { timescale: box.readUInt32BE(12), duration: box.readUInt32BE(16) };
}

function videoIn(moov: Buffer): Mp4Result {
  const ofKind = (kind: string) => boxes(moov, 'trak').find((t) => inside(t, 'mdia', 'hdlr')?.toString('latin1', 8, 12) === kind);
  const track = ofKind('vide');
  if (track === undefined) return { ok: false, problem: 'has no video in it' };
  const format = inside(track, 'mdia', 'minf', 'stbl', 'stsd')?.toString('latin1', 12, 16) ?? '';
  if (format !== 'avc1' && format !== 'avc3') return { ok: false, problem: `holds ${FORMATS[format] ?? `"${format}"`} video` };
  const mdhd = inside(track, 'mdia', 'mdhd');
  const mvhd = inside(moov, 'mvhd');
  if (mdhd === undefined || mvhd === undefined) return { ok: false, problem: 'is damaged' };
  // Trimming a video without re-encoding it only changes its edit list, so that comes first.
  const media = clock(mdhd);
  const edited = editedLength(inside(track, 'edts', 'elst')) / clock(mvhd).timescale;
  const duration = edited > 0 ? edited : media.duration / media.timescale;
  if (boxes(moov, 'mvex').length > 0 || !(duration > 0)) return { ok: false, problem: 'is a fragmented MP4, whose length is not in its index' };
  const sound = ofKind('soun');
  // Browsers leave out this wait when they decode the sound by itself.
  const begins = emptyStart(inside(sound ?? Buffer.alloc(0), 'edts', 'elst')) / clock(mvhd).timescale;
  return { ok: true, duration, ...(sound !== undefined ? { sound: true } : {}), ...(begins > 0 ? { soundBegins: begins } : {}) };
}

/** A track's edit list: how long each stretch lasts, in the movie's units, and whether the track has nothing in it. Empty without one. */
function edits(elst: Buffer | undefined): { length: number; empty: boolean }[] {
  if (elst === undefined) return [];
  const wide = elst[0] === 1;
  return Array.from({ length: elst.readUInt32BE(4) }, (_, i) => {
    const at = 8 + i * (wide ? 20 : 12);
    return wide ? { length: Number(elst.readBigUInt64BE(at)), empty: elst.readBigInt64BE(at + 8) === -1n } : { length: elst.readUInt32BE(at), empty: elst.readInt32BE(at + 4) === -1 };
  });
}

const total = (list: { length: number }[]) => list.reduce((sum, { length }) => sum + length, 0);
const editedLength = (elst: Buffer | undefined) => total(edits(elst));

/** How long a track waits before it begins, in the movie's units. */
function emptyStart(elst: Buffer | undefined): number {
  const list = edits(elst);
  const first = list.findIndex(({ empty }) => !empty);
  return total(list.slice(0, Math.max(0, first)));
}
