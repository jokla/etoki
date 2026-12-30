import { defineConfig } from 'vitest/config';
import tests from './vitest.config.ts';

/** `npm run test:devices`: the Presentation on a phone or tablet, simulated or on a cable, and in Safari. ETOKI_DEVICE says where. With a page to open, nothing has to be built. */
export default defineConfig({
  ...tests,
  test: { ...tests.test, include: ['test/devices/**/*.test.ts'], exclude: [], globalSetup: process.env.ETOKI_DEVICE_PAGE ? [] : tests.test!.globalSetup },
});
