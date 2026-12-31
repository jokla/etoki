/** Writing notes as a Standard MIDI file (format 1, 480 ticks to a beat). */
import type { Composition } from './compose.ts';
import { isKit } from './instruments.ts';

export interface MidiTrack {
  id: string;
  /** From 0; 9 is for drums. */
  channel: number;
  program: number;
  pan?: number;
}

const TICKS = 480;

/** The channel of each instrument of a Score, drums on the tenth as General MIDI has them. */
export function midiTracks(instruments: readonly { id: string; sound: string; program?: number | undefined; pan: number }[]): MidiTrack[] {
  let next = 0;
  return instruments.map(({ id, sound, program = GM_NEAREST[sound] ?? 0, pan }) => {
    if (isKit(sound)) return { id, channel: 9, program: 0, pan };
    if (next === 9) next++;
    return { id, channel: next++, program, pan };
  });
}

/** What comes nearest to Etoki's own sounds in General MIDI, so that the file can be listened to elsewhere. */
const GM_NEAREST: Readonly<Record<string, number>> = { cellos: 42, strings: 48, flute: 73, horn: 60, harp: 46, vibraphone: 11, 'double-bass': 32, 'analog-bass': 38, 'analog-arp': 81, 'analog-pad': 90, 'analog-bell': 80 };

export function writeMidi(bpm: number, beatsPerBar: number, tracks: readonly MidiTrack[], { notes, controls }: Composition): Uint8Array {
  const tick = (seconds: number) => Math.max(0, Math.round((seconds * bpm * TICKS) / 60));
  const tempo = Math.round(60_000_000 / bpm);
  const chunks = [chunk([{ tick: 0, data: [0xff, 0x51, 3, tempo >> 16, (tempo >> 8) & 0xff, tempo & 0xff] }, { tick: 0, data: [0xff, 0x58, 4, beatsPerBar, 2, 24, 8] }])];
  for (const { id, channel, program, pan = 0 } of tracks) {
    const name = [...Buffer.from(id)];
    const events: MidiEvent[] = [
      { tick: 0, data: [0xff, 0x03, name.length, ...name] },
      { tick: 0, data: [0xc0 | channel, program] },
      { tick: 0, data: [0xb0 | channel, 10, Math.round(64 + pan * 63)] },
      ...controls.filter((c) => c.instrument === id).map((c) => ({ tick: tick(c.time), data: [0xb0 | channel, c.control, c.value] })),
      ...notes.filter((n) => n.instrument === id).flatMap((n) => {
        const start = tick(n.start);
        return [
          { tick: start, data: [0x90 | channel, n.pitch, n.velocity] },
          { tick: Math.max(start + 12, tick(n.end)), data: [0x80 | channel, n.pitch, 0] },
        ];
      }),
    ];
    chunks.push(chunk(events));
  }
  const header = Buffer.from('MThd\0\0\0\x06\0\x01\0\0\0\0', 'latin1');
  header.writeUInt16BE(chunks.length, 10);
  header.writeUInt16BE(TICKS, 12);
  return Buffer.concat([header, ...chunks]);
}

interface MidiEvent {
  tick: number;
  data: number[];
}

function chunk(events: MidiEvent[]): Buffer {
  // A note ends before another begins at the same tick.
  const order = ({ data }: MidiEvent) => ((data[0]! & 0xf0) === 0x90 ? 1 : 0);
  events.sort((a, b) => a.tick - b.tick || order(a) - order(b));
  const body: number[] = [];
  let last = 0;
  for (const { tick, data } of events) {
    body.push(...variable(tick - last), ...data);
    last = tick;
  }
  body.push(0, 0xff, 0x2f, 0);
  const head = Buffer.from('MTrk\0\0\0\0', 'latin1');
  head.writeUInt32BE(body.length, 4);
  return Buffer.concat([head, Buffer.from(body)]);
}

/** A number in as many bytes as it needs, seven bits in each. */
function variable(value: number): number[] {
  const bytes = [value & 0x7f];
  for (let rest = value >> 7; rest > 0; rest >>= 7) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
}
