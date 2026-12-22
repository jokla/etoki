/** How render speeds are written. */
import { describe, expect, it } from 'vitest';
import { realTime } from '../src/render/render.ts';

describe('a render speed', () => {
  it('has one decimal from a tenth of real time up, and two figures below, never "0.0"', () => {
    expect(realTime(7.04)).toBe('7.0');
    expect(realTime(0.25)).toBe('0.3');
    // 548 frames of a robot arm in software: 18.27 s of video in 438.78 s.
    expect(realTime(18.27 / 438.78)).toBe('0.042');
    expect(realTime(0.001234)).toBe('0.0012');
  });
});
