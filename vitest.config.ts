import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';
import { SLOW } from './test/slow.ts';

/** Which tests run: all of them, or only the quick or the slow ones (test/slow.ts). */
const wanted = process.env.ETOKI_TESTS ?? 'all';
if (!['all', 'quick', 'slow'].includes(wanted)) throw new Error(`ETOKI_TESTS is "${wanted}"; it can be all, quick or slow`);
const gone = SLOW.filter((file) => !existsSync(join(import.meta.dirname, file)));
if (gone.length > 0) throw new Error(`test/slow.ts names files that do not exist: ${gone.join(', ')}`);

export default defineConfig({
  // What tests import from a Plugin's own files gets the Plugin API as tsconfig.json has it.
  resolve: { alias: { etoki: join(import.meta.dirname, 'src/plugins/api.ts') } },
  test: {
    // Agent worktrees live inside the repo; their tests are not this checkout's.
    // Those in test/browsers need browsers that have to be downloaded: `npm run test:browsers`. Those in test/devices need
    // a device, or something that stands in for one: `npm run test:devices`.
    exclude: [...configDefaults.exclude, '.claude/**', 'test/browsers/**', 'test/devices/**', ...(wanted === 'quick' ? SLOW : [])],
    include: wanted === 'slow' ? SLOW : configDefaults.include,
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
