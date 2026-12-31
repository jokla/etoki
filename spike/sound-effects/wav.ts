/** Reading and writing WAV files, for the comparison only: Etoki's own effects never touch a file. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resample } from '../../src/render/mix.ts';

export type Stereo = [Float32Array, Float32Array];

export const RATE = 48000;

/** A 16- or 24-bit WAV file as two channels at 48 kHz. */
export function readWav(file: string): Stereo {
  const b = readFileSync(file);
  let at = 12, channels = 0, rate = 0, bits = 0;
  while (at + 8 <= b.length) {
    const id = b.toString('latin1', at, at + 4), size = b.readUInt32LE(at + 4), body = at + 8;
    if (id === 'fmt ') [channels, rate, bits] = [b.readUInt16LE(body + 2), b.readUInt32LE(body + 4), b.readUInt16LE(body + 14)];
    if (id === 'data') {
      const bytes = bits / 8, n = Math.floor(Math.min(size, b.length - body) / bytes / channels);
      if (bits !== 16 && bits !== 24) throw new Error(`${file}: ${bits} bits`);
      const side = (c: number) => {
        const x = new Float32Array(n);
        for (let i = 0; i < n; i++) x[i] = b.readIntLE(body + (i * channels + c) * bytes, bytes) / 2 ** (bits - 1);
        return resample(x, rate, RATE, Math.round((n * RATE) / rate));
      };
      return [side(0), side(channels - 1)];
    }
    at = body + size + (size & 1);
  }
  throw new Error(`${file}: no sound in it`);
}

/** 16-bit samples of both channels, interleaved. */
export function toPcm16(sound: Stereo): Int16Array {
  const out = new Int16Array(sound[0].length * 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(sound[i & 1]![i >> 1]! * 32767)));
  return out;
}

export function writeWav(file: string, sound: Stereo): void {
  const pcm = toPcm16(sound), head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
  writeFileSync(file, Buffer.concat([head, Buffer.from(pcm.buffer)]));
}
