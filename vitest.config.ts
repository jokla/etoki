import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Agent worktrees live inside the repo; their tests are not this checkout's.
    exclude: [...configDefaults.exclude, '.claude/**'],
    // Seam B tests run the bundled CLI; build it once for all of them.
    globalSetup: ['test/support/build.ts'],
  },
});
