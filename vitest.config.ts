import { join } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // What tests import from a Plugin's own files gets the Plugin API as tsconfig.json has it.
  resolve: { alias: { etoki: join(import.meta.dirname, 'src/plugins/api.ts') } },
  test: {
    // Agent worktrees live inside the repo; their tests are not this checkout's.
    // Those in test/browsers need browsers that have to be downloaded: `npm run test:browsers`. Those in test/devices need
    // a device, or something that stands in for one: `npm run test:devices`.
    exclude: [...configDefaults.exclude, '.claude/**', 'test/browsers/**', 'test/devices/**'],
    // Seam B tests run the bundled CLI; build it once for all of them.
    globalSetup: ['test/support/build.ts'],
    // Many tests start a browser that draws in software on several threads, or a CAD kernel. The default of 5 s
    // is what those take on a busy machine, not a sign that something hangs.
    testTimeout: 30_000,
    // For the same reason expect.poll() gets longer than its 1 s, which a few frames can take on GitHub's 4 cores.
    expect: { poll: { timeout: 15_000 } },
    // A worker starts browsers and renders, which use several cores each. One for every core, as is the default, only gets in each other's way.
    maxWorkers: '50%',
  },
});
