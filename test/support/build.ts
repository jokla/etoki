/**
 * Vitest global setup: bundle the CLI and in-page code once, before any end-to-end test file
 * runs, so test files running in parallel never rebuild dist/ under each other.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export default function setup(): void {
  const repo = join(import.meta.dirname, '../..');
  execFileSync(process.execPath, [join(repo, 'scripts/build.mjs')], { cwd: repo });
}
