// Writes the packages people install, etoki-<version>.tgz, etoki-plugin-3d-<version>.tgz,
// etoki-plugin-flow-<version>.tgz and etoki-plugin-fun-<version>.tgz, into out/packages/. Nothing is published:
// `etoki init --packages out/packages` installs from there.
//   npm run pack
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const to = join(root, 'out/packages');
const windows = process.platform === 'win32';

execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], { cwd: root, stdio: 'inherit' });
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
const packed = JSON.parse(execFileSync('npm', ['pack', '--json', '--workspace', 'plugins/3d', '--workspace', 'plugins/flow', '--workspace', 'plugins/fun', '--include-workspace-root', '--pack-destination', to], { cwd: root, encoding: 'utf8', shell: windows }));
for (const { filename, size } of packed) console.log(`${join('out/packages', filename)}: ${(size / 1e6).toFixed(1)} MB`);
