import { describe, expect, it } from 'vitest';
import { layVoiceTrack } from '../src/voice/track.ts';

describe('the voice track of a Chapter clip', () => {
  // 100 samples per second; two Beats back to back, the first one's speech running past its end.
  const rate = 100;
  const ramp = (n: number, base: number) => Int16Array.from({ length: n }, (_, i) => base + i);
  const beats = [
    { start: 0, end: 1.5, pcm: ramp(200, 1000) },
    { start: 1.5, end: 3, pcm: ramp(100, 5000) },
  ];

  it('is the same samples as the full track over its range, so clips end to end equal the full track', () => {
    const full = layVoiceTrack(beats, 0, 300, rate);
    const joined = [...layVoiceTrack(beats, 0, 150, rate), ...layVoiceTrack(beats, 1.5, 150, rate)];
    expect(joined).toEqual([...full]);
    // And it is not all silence: the second clip starts with the second Beat's first sample.
    expect(layVoiceTrack(beats, 1.5, 1, rate)[0]).toBeCloseTo(5000 / 32768, 6);
  });
});
