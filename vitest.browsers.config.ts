import { defineConfig } from 'vitest/config';
import tests from './vitest.config.ts';

/** `npm run test:browsers`: the Presentation in browsers other than Etoki's own Chromium. One file after the other, for smoothness suffers where something else draws at the same time. */
export default defineConfig({ ...tests, test: { ...tests.test, include: ['test/browsers/**/*.test.ts'], exclude: [], fileParallelism: false } });
