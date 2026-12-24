import { join } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // What tests import from a Plugin's own files gets the Plugin API as tsconfig.json has it.
  resolve: { alias: { etoki: join(import.meta.dirname, 'src/plugins/api.ts') } },
  test: {
    // Agent worktrees live inside the repo; their tests are not this checkout's.
    // Those in test/browsers need browsers that have to be downloaded: `npm run test:browsers`.
    exclude: [...configDefaults.exclude, '.claude/**', 'test/browsers/**'],
    // Seam B tests run the bundled CLI; build it once for all of them.
    globalSetup: ['test/support/build.ts'],
    // Many tests start a browser that draws in software on several threads, or a CAD kernel. The default of 5 s
    // is what those take on a busy machine, not a sign that something hangs.
    testTimeout: 30_000,
    // A worker starts browsers and renders, which use several cores each. One for every core, as is the default, only gets in each other's way.
    maxWorkers: '50%',
  },
});
