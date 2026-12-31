import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  SAMPLE_RATE,
  SOUND_EFFECTS,
  SOUND_EFFECT_META,
  measureLufs,
  measurePeakDbfs,
  measureTruePeakDbtp,
  renderSoundEffect,
  renderSoundEffectWav,
  type SoundEffectName,
} from '../src/sfx/index.ts';
import { detCos, detExp, detLog, detPow, detSin, detTanh } from '../src/sfx/math.ts';

function sha256Stereo(stereo: readonly [Float32Array, Float32Array]): string {
  const h = crypto.createHash('sha256');
  h.update(new Uint8Array(stereo[0].buffer, stereo[0].byteOffset, stereo[0].byteLength));
  h.update(new Uint8Array(stereo[1].buffer, stereo[1].byteOffset, stereo[1].byteLength));
  return h.digest('hex');
}

const PINNED_SHA256: Record<SoundEffectName, string> = {
  pop: 'b7fd3d3e6afccb592744e2c4947b677bceccda34cb05c60cfca081d34963ba59',
  switch: '07c32c0ce627763347bfdc6fe8a4597d7b715e7ec92e182593d4e5d2150532cc',
  success: '0cb4027cb951b2b5f5c1604cef9b11453f5e3d7bbdf7b7d900cd6ce1739a64c1',
  error: 'dd4012a2bbd7129e07bf1e718f7fe09f55ed0d7e2643691d00684957afe10274',
  tick: 'ee0e924557bfdca5fc50983f02891591855efff7fc0df6804d3eeae72e40eb58',
  transition: 'c42fa761e2d66d62d7a3275953f43a0b643774d2b8f3a89de992d410ae5cdaaa',
};

describe('deterministic IEEE-754 math primitives', () => {
  it('matches standard transcendental functions within 1e-12 across audio ranges', () => {
    for (let x = -50; x <= 50; x += 0.37) {
      expect(Math.abs(detSin(x) - Math.sin(x))).toBeLessThan(1e-12);
      expect(Math.abs(detCos(x) - Math.cos(x))).toBeLessThan(1e-12);
      expect(Math.abs(detTanh(x) - Math.tanh(x))).toBeLessThan(1e-12);
    }
    for (let x = -30; x <= 20; x += 0.43) {
      const ref = Math.exp(x);
      expect(Math.abs(detExp(x) - ref) / Math.max(1e-30, ref)).toBeLessThan(1e-12);
    }
    for (const x of [1e-6, 0.01, 0.5, 1, 2.718281828, 10, 48000, 1e6]) {
      expect(Math.abs(detLog(x) - Math.log(x))).toBeLessThan(1e-12);
    }
    for (const [a, b] of [
      [0.35, 1.55],
      [2.4, 2.35],
      [10, -0.45],
      [0.004, 0.85],
    ] as const) {
      const ref = Math.pow(a, b);
      expect(Math.abs(detPow(a, b) - ref) / ref).toBeLessThan(1e-12);
    }
  });
});

describe('Etoki procedural sound effects engine', () => {
  it('exposes exactly the 6 restrained explainer cues (no chapter chimes)', () => {
    expect([...SOUND_EFFECTS]).toEqual(['pop', 'switch', 'success', 'error', 'tick', 'transition']);
    expect(SAMPLE_RATE).toBe(48_000);
  });

  for (const name of SOUND_EFFECTS) {
    it(`${name}: renders byte-identical, clean, non-clipping 48 kHz stereo PCM`, () => {
      const a = renderSoundEffect(name, { level: 'solo' });
      const b = renderSoundEffect(name, { level: 'solo' });

      expect(a[0].length).toBeGreaterThan(2000);
      expect(a[0].length).toBe(a[1].length);

      // Byte-identical across runs AND pinned SHA-256
      const shaA = sha256Stereo(a);
      const shaB = sha256Stereo(b);
      expect(shaA).toBe(shaB);
      expect(shaA).toBe(PINNED_SHA256[name]);

      // Finite, non-silent, near-zero DC offset, clean zero-edge fade
      let sumL = 0;
      let sumR = 0;
      for (let i = 0; i < a[0].length; i++) {
        expect(Number.isFinite(a[0][i])).toBe(true);
        expect(Number.isFinite(a[1][i])).toBe(true);
        sumL += a[0][i]!;
        sumR += a[1][i]!;
      }
      expect(Math.abs(sumL / a[0].length)).toBeLessThan(0.002);
      expect(Math.abs(sumR / a[1].length)).toBeLessThan(0.002);
      expect(Math.abs(a[0][0]!)).toBeLessThan(1e-4);
      expect(Math.abs(a[0][a[0].length - 1]!)).toBeLessThan(1e-3);

      // Peak & true-peak headroom
      expect(measurePeakDbfs(a)).toBeCloseTo(-3.0, 0);
      expect(measureTruePeakDbtp(a)).toBeLessThan(-0.5);

      // Under-voice (-16 LUFS Kokoro) loudness calibration
      const under = renderSoundEffect(name, { level: 'under-voice' });
      const meta = SOUND_EFFECT_META[name];
      const measured = measureLufs(under, meta.loudnessWindowSec);
      expect(Math.abs(measured - meta.underVoiceLufs)).toBeLessThan(0.35);
      expect(measureTruePeakDbtp(under)).toBeLessThan(-2.5);
    });
  }

  it('keeps transition energy out of Kokoro speech-intelligibility band (1.3-4.0 kHz)', () => {
    const [l] = renderSoundEffect('transition', { level: 'solo' });
    // Measure band energy via direct DFT on active center window (0.06s .. 0.23s)
    const start = Math.round(0.06 * SAMPLE_RATE);
    const N = 8192;
    const bandEnergy = (loHz: number, hiHz: number): number => {
      let sum = 0;
      const kLo = Math.max(1, Math.floor((loHz * N) / SAMPLE_RATE));
      const kHi = Math.min(N / 2 - 1, Math.ceil((hiHz * N) / SAMPLE_RATE));
      // Sample every 2nd bin for fast deterministic spectral band check
      for (let k = kLo; k <= kHi; k += 2) {
        const w = (2 * Math.PI * k) / N;
        let re = 0;
        let im = 0;
        for (let i = 0; i < N; i++) {
          const x = (l[start + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
          re += x * Math.cos(w * i);
          im -= x * Math.sin(w * i);
        }
        sum += re * re + im * im;
      }
      return sum;
    };
    const aeroBody = bandEnergy(160, 650);
    const speechBand = bandEnergy(1300, 4000);
    const ratioDb = 10 * Math.log10((speechBand + 1e-18) / (aeroBody + 1e-18));
    // Speech presence band must sit at least 14 dB below the warm aeroacoustic body
    expect(ratioDb).toBeLessThan(-14);
  });

  it('encodes valid 48 kHz 16-bit stereo PCM WAV files', () => {
    const wav = renderSoundEffectWav('switch');
    const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(String.fromCharCode(wav[0]!, wav[1]!, wav[2]!, wav[3]!)).toBe('RIFF');
    expect(String.fromCharCode(wav[8]!, wav[9]!, wav[10]!, wav[11]!)).toBe('WAVE');
    expect(dv.getUint16(20, true)).toBe(1); // PCM
    expect(dv.getUint16(22, true)).toBe(2); // stereo
    expect(dv.getUint32(24, true)).toBe(48_000);
    expect(dv.getUint16(34, true)).toBe(16); // 16-bit
    expect(wav.byteLength).toBe(44 + dv.getUint32(40, true));
  });
});
