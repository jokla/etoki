import { join } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // What tests import from a Plugin's own files gets the Plugin API as tsconfig.json has it.
  resolve: { alias: { etoki: join(import.meta.dirname, 'src/plugins/api.ts') } },
  test: {
    // Agent worktrees live inside the repo; their tests are not this checkout's.
    exclude: [...configDefaults.exclude, '.claude/**'],
    // Seam B tests run the bundled CLI; build it once for all of them.
    globalSetup: ['test/support/build.ts'],
  },
});
