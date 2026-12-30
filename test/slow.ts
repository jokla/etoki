/**
 * The test files that take longest on GitHub's machines: 35 of the 49 minutes of all 98. Nearly all of them render 3D in software. A pull
 * request runs the others (`ETOKI_TESTS=quick npm test`). These run every night, and on a pull request with the label
 * "full tests" (`ETOKI_TESTS=slow npm test`). `npm test` alone runs them all.
 *
 * What stays with every pull request covers the same ground in short: 3D in `assembly-render` and `assembly-presentation`,
 * the voice in the `voice-` files, Footage in the `footage-` files.
 */
export const SLOW = [
  'test/assembly-code-render.test.ts',
  'test/assembly-hand-presentation.test.ts',
  'test/assembly-labels-presentation.test.ts',
  'test/assembly-labels-render.test.ts',
  'test/assembly-materials-render.test.ts',
  'test/assembly-motion-presentation.test.ts',
  'test/assembly-movement-everywhere.test.ts',
  'test/assembly-movement-render.test.ts',
  'test/assembly-parts-render.test.ts',
  'test/assembly-pause-presentation.test.ts',
  'test/assembly-shell-render.test.ts',
  'test/assembly-step-render.test.ts',
  'test/assembly-styled-render.test.ts',
  'test/assembly-unchanged-render.test.ts',
  'test/assembly-views-render.test.ts',
  'test/footage-on-part-presentation.test.ts',
  'test/footage-on-part-render.test.ts',
  'test/frame-scheduling.test.ts',
  'test/gpu-rendering.test.ts',
  'test/presentation-resolution.test.ts',
];
