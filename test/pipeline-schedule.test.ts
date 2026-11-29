/**
 * The example pipeline Plugin's scheduler simulator on its own: a pure function of the
 * Pipeline Model that says, for one schedule cycle, which frame goes to which AI model and
 * when the GPU is busy.
 */
import { describe, expect, it } from 'vitest';
import { simulateCycle } from '../examples/pipeline-plugin/src/simulate.ts';
import type { Pipeline, ScheduledModel } from '../examples/pipeline-plugin/src/model.ts';

/** Camera at 60 fps; at their rates the detector gets every third frame, tracker and anonymizer every sixth. */
function pipeline(models: ScheduledModel[]): Pipeline {
  return {
    stages: [
      { id: 'camera', rate: 60, latency: 5, gpu: false },
      { id: 'detector', rate: 20, latency: 14, gpu: true },
      { id: 'tracker', rate: 10, latency: 8, gpu: true },
      { id: 'anonymizer', rate: 10, latency: 6, gpu: true },
    ],
    connections: [],
    timeScale: 1,
    schedule: { cycle: 100, frameRate: 60, models },
  };
}
const FIXTURE = pipeline([
  { model: 'detector', offset: 0 },
  { model: 'tracker', offset: 1 },
  { model: 'anonymizer', offset: 2 },
]);

describe('one schedule cycle', () => {
  const cycle = simulateCycle(FIXTURE);

  it('has one frame slot per camera frame in the cycle', () => {
    expect(cycle.length).toBe(100);
    expect(cycle.frames.map((f) => f.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cycle.frames[1]!.time).toBeCloseTo(16.667, 2);
  });

  it('assigns frames by each model offset and period (period from the model rate)', () => {
    expect(cycle.frames.map((f) => f.models)).toEqual([['detector'], ['tracker'], ['anonymizer'], ['detector'], [], []]);
  });

  it('starts each model at its frame and runs it for the model latency', () => {
    expect(cycle.work[0]).toEqual({ model: 'detector', frame: 0, start: 0, end: 14 });
    const tracker = cycle.work.find((w) => w.model === 'tracker')!;
    expect(tracker.start).toBeCloseTo(16.667, 2);
    expect(tracker.end).toBeCloseTo(24.667, 2);
    expect(cycle.work).toHaveLength(4);
  });

  it('reports the GPU busy spans and no overlap when work never collides', () => {
    expect(cycle.gpu.busy[0]).toEqual({ start: 0, end: 14 });
    expect(cycle.gpu.busy).toHaveLength(4);
    expect(cycle.gpu.overlaps).toEqual([]);
  });

  it('is deterministic', () => {
    expect(simulateCycle(FIXTURE)).toEqual(cycle);
  });
});

describe('a schedule that makes GPU work overlap', () => {
  it('reports where two models run on the GPU at once', () => {
    const cycle = simulateCycle(pipeline([{ model: 'detector', offset: 0 }, { model: 'tracker', offset: 0 }]));
    expect(cycle.frames[0]!.models).toEqual(['detector', 'tracker']);
    expect(cycle.gpu.overlaps).toEqual([{ start: 0, end: 8, models: ['detector', 'tracker'] }]);
    expect(cycle.gpu.busy[0]).toEqual({ start: 0, end: 14 });
  });

  it('counts work that runs past the cycle end into the next cycle', () => {
    // Detector on frame 5 (83.3 ms) runs until 97.3 ms; a 30 ms one runs into the next cycle's frame 0.
    const slow = pipeline([{ model: 'detector', offset: 0, period: 6 }, { model: 'tracker', offset: 5, period: 6 }]);
    slow.stages[2]!.latency = 30;
    const cycle = simulateCycle(slow);
    expect(cycle.gpu.overlaps).toHaveLength(1);
    expect(cycle.gpu.overlaps[0]!.start).toBe(0);
    expect(cycle.gpu.overlaps[0]!.end).toBeCloseTo(13.333, 2);
  });
});

describe('a clash that models join and leave', () => {
  it('is one overlap from its first moment to its last', () => {
    const busy = pipeline([{ model: 'detector', offset: 0 }, { model: 'tracker', offset: 0 }, { model: 'anonymizer', offset: 5 }]);
    busy.stages[3]!.latency = 30;
    const { overlaps } = simulateCycle(busy).gpu;
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.end).toBeCloseTo(13.333, 2);
    expect(overlaps[0]!.models).toEqual(['detector', 'tracker', 'anonymizer']);
  });
});

describe('changing a rate', () => {
  it('changes which frames a model gets', () => {
    const faster = pipeline([{ model: 'detector', offset: 0 }]);
    faster.stages[1]!.rate = 30;
    expect(simulateCycle(faster).frames.map((f) => f.models.length)).toEqual([1, 0, 1, 0, 1, 0]);
  });
});
