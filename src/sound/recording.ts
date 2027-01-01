/** Reading recordings, WAV and FLAC, into samples at 48 kHz. Node has no decoder, and these two need little of one. */
import { resample } from '../render/mix.ts';
import { RATE, type Stereo } from './dsp.ts';

/** A file that cannot be read; the message says what is wrong with it, without its name. */
export class RecordingError extends Error {}

interface Decoded {
  rate: number;
  channels: Float32Array[];
}

/** The first two channels of a recording; one with a single channel has the same on both sides. */
export function decodeRecording(bytes: Uint8Array): Stereo {
  const kind = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(4, bytes.length)).toString('latin1');
  const read = kind === 'RIFF' ? decodeWav : kind === 'fLaC' ? decodeFlac : undefined;
  if (read === undefined) throw new RecordingError('it is not a WAV file');
  const { rate, channels } = read(bytes);
  if (channels[0]!.length === 0) throw new RecordingError('there is no sound in it');
  const length = Math.round((channels[0]!.length * RATE) / rate);
  const [left, right] = channels.slice(0, 2).map((channel) => (rate === RATE ? channel : resample(channel, rate, RATE, length)));
  return [left!, right ?? left!.slice()];
}

/** Throws the RecordingError that decodeRecording would, without reading every sample of a long WAV. */
export function checkRecording(bytes: Uint8Array): void {
  if (Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(4, bytes.length)).toString('latin1') !== 'RIFF') return void decodeRecording(bytes);
  if (pcmOf(bytes).length === 0) throw new RecordingError('there is no sound in it');
}

function decodeWav(bytes: Uint8Array): Decoded {
  const { rate, channels, length, read } = pcmOf(bytes);
  return { rate, channels: Array.from({ length: channels }, (_, c) => Float32Array.from({ length }, (_, i) => read(i, c))) };
}

interface Pcm {
  rate: number;
  channels: number;
  /** Samples in each channel. */
  length: number;
  read: (sample: number, channel: number) => number;
}

/** Where the samples of a WAV are, and how they are written. */
function pcmOf(bytes: Uint8Array): Pcm {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let format: { kind: number; channels: number; rate: number; bits: number } | undefined;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4));
    // A recorder that was cut off leaves a size that goes past the end.
    const size = Math.min(view.getUint32(at + 4, true), bytes.length - at - 8);
    const start = at + 8;
    if (id === 'fmt ' && size >= 16) {
      const kind = view.getUint16(start, true);
      format = {
        // "Extensible" names the real kind further on.
        kind: kind === 0xfffe && size >= 26 ? view.getUint16(start + 24, true) : kind,
        channels: view.getUint16(start + 2, true),
        rate: view.getUint32(start + 4, true),
        bits: view.getUint16(start + 14, true),
      };
    }
    if (id === 'data' && format !== undefined) return pcmAt(view, start, size, format);
    at = start + size + (size % 2);
  }
  throw new RecordingError('it has no sound in it');
}

function pcmAt(view: DataView, start: number, size: number, { kind, channels, rate, bits }: { kind: number; channels: number; rate: number; bits: number }): Pcm {
  const readers: Record<string, (at: number) => number> = {
    '1:16': (at) => view.getInt16(at, true) / 2 ** 15,
    '1:24': (at) => (view.getUint8(at) | (view.getInt16(at + 1, true) << 8)) / 2 ** 23,
    '1:32': (at) => view.getInt32(at, true) / 2 ** 31,
    '3:32': (at) => view.getFloat32(at, true),
  };
  const read = readers[`${kind}:${bits}`];
  if (read === undefined || channels === 0 || rate < 8000 || rate > 192000) throw new RecordingError(`it is not plain PCM of 16, 24 or 32 bits (format ${kind}, ${bits} bits, ${rate} Hz)`);
  const wide = (bits / 8) * channels;
  return { rate, channels, length: Math.floor(size / wide), read: (sample, channel) => read(start + sample * wide + (channel * bits) / 8) };
}

/** FLAC (RFC 9639), as far as recordings of 16 or 24 bits need it. */
function decodeFlac(bytes: Uint8Array): Decoded {
  let position = 0;
  const bits = (count: number): number => {
    let value = 0;
    while (count > 0) {
      const byte = bytes[position >> 3];
      if (byte === undefined) throw new RecordingError('it ends in the middle');
      const take = Math.min(count, 8 - (position & 7));
      value = value * 2 ** take + ((byte >> (8 - (position & 7) - take)) & (2 ** take - 1));
      position += take;
      count -= take;
    }
    return value;
  };
  const signed = (count: number): number => {
    const value = bits(count);
    return value >= 2 ** (count - 1) ? value - 2 ** count : value;
  };
  const unary = (): number => {
    let zeros = 0;
    while (bits(1) === 0) zeros++;
    return zeros;
  };

  bits(32);
  let [rate, channelCount, depth, total] = [0, 0, 0, 0];
  for (let last = 0; last === 0; ) {
    last = bits(1);
    const kind = bits(7);
    const end = position + 24 + bits(24) * 8;
    if (kind === 0) {
      bits(80);
      rate = bits(20);
      channelCount = bits(3) + 1;
      depth = bits(5) + 1;
      total = bits(36);
    }
    position = end;
  }
  if (channelCount === 0 || rate === 0) throw new RecordingError('it does not say what its sound is like, as a FLAC file has to');
  const channels = Array.from({ length: channelCount }, () => new Float32Array(total));

  const residual = (out: Float64Array, order: number): void => {
    const parameterBits = bits(2) === 0 ? 4 : 5;
    const partitions = 2 ** bits(4);
    for (let p = 0, i = order; p < partitions; p++) {
      const parameter = bits(parameterBits);
      const end = ((p + 1) * out.length) / partitions;
      if (parameter === 2 ** parameterBits - 1) {
        const raw = bits(5);
        for (; i < end; i++) out[i] = raw === 0 ? 0 : signed(raw);
      } else {
        for (; i < end; i++) {
          const value = unary() * 2 ** parameter + bits(parameter);
          out[i] = value % 2 === 0 ? value / 2 : -(value + 1) / 2;
        }
      }
    }
  };
  const FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];
  const subframe = (length: number, width: number): Float64Array => {
    bits(1);
    const kind = bits(6);
    const wasted = bits(1) === 1 ? unary() + 1 : 0;
    const size = width - wasted;
    const out = new Float64Array(length);
    if (kind === 0) out.fill(signed(size));
    else if (kind === 1) for (let i = 0; i < length; i++) out[i] = signed(size);
    else if ((kind >= 8 && kind <= 12) || kind >= 32) {
      const order = kind >= 32 ? kind - 31 : kind - 8;
      for (let i = 0; i < order; i++) out[i] = signed(size);
      let weights: number[] = FIXED[order] ?? [];
      let shift = 0;
      if (kind >= 32) {
        const precision = bits(4) + 1;
        shift = signed(5);
        weights = Array.from({ length: order }, () => signed(precision));
      }
      residual(out, order);
      for (let i = order; i < length; i++) {
        let sum = 0;
        for (let w = 0; w < order; w++) sum += weights[w]! * out[i - 1 - w]!;
        out[i]! += Math.floor(sum / 2 ** shift);
      }
    } else throw new RecordingError('its FLAC frames are damaged');
    if (wasted > 0) for (let i = 0; i < length; i++) out[i]! *= 2 ** wasted;
    return out;
  };

  for (let done = 0; done < total; ) {
    if (bits(14) !== 0x3ffe) throw new RecordingError('its FLAC frames are damaged');
    bits(2);
    const [sizeCode, rateCode, layout] = [bits(4), bits(4), bits(4)];
    bits(4);
    // The frame's number, written like a UTF-8 character.
    for (let more = Math.clz32(~(bits(8) << 24)) - 1; more > 0; more--) bits(8);
    const length = sizeCode === 1 ? 192 : sizeCode <= 5 ? 576 * 2 ** (sizeCode - 2) : sizeCode === 6 ? bits(8) + 1 : sizeCode === 7 ? bits(16) + 1 : 2 ** sizeCode;
    if (rateCode === 12) bits(8);
    else if (rateCode >= 13) bits(16);
    bits(8);
    // Two channels can be written as one of them, or their mean, and their difference.
    const sides = Array.from({ length: channelCount }, (_, c) => subframe(length, depth + ((layout === 9 ? c === 0 : (layout === 8 || layout === 10) && c === 1) ? 1 : 0)));
    const [a, b] = sides as [Float64Array, Float64Array];
    for (let i = 0; layout >= 8 && i < length; i++) {
      if (layout === 8) b[i] = a[i]! - b[i]!;
      else if (layout === 9) a[i]! += b[i]!;
      else {
        const left = a[i]! + Math.ceil(b[i]! / 2);
        b[i] = left - b[i]!;
        a[i] = left;
      }
    }
    position = Math.ceil(position / 8) * 8 + 16;
    sides.forEach((side, c) => {
      for (let i = 0; i < length && done + i < total; i++) channels[c]![done + i] = side[i]! / 2 ** (depth - 1);
    });
    done += length;
  }
  return { rate, channels };
}

/** 16-bit stereo WAV. `smallest`: with one side only, when both are the same. */
export function encodeWav([left, right]: Stereo, { smallest = false }: { smallest?: boolean } = {}): Uint8Array {
  const sides = smallest && left.every((x, i) => x === right[i]) ? [left] : [left, right];
  const frame = sides.length * 2;
  const out = Buffer.alloc(44 + left.length * frame);
  out.write('RIFF', 0);
  out.writeUInt32LE(out.length - 8, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(sides.length, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * frame, 28);
  out.writeUInt16LE(frame, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(left.length * frame, 40);
  const level = (x: number) => Math.max(-32768, Math.min(32767, Math.round(x * 32768)));
  sides.forEach((side, s) => side.forEach((x, i) => out.writeInt16LE(level(x), 44 + i * frame + s * 2)));
  return out;
}
