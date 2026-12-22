// Writes the licences of everyone else's code that Etoki's package carries: what esbuild put
// into the bundles (from its metafiles) and the voice engine's files.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const LICENCE_FILE = /^(licen[cs]e|copying|notice)/i;

/** The package folder a bundled file is from, or undefined for Etoki's own. */
function packageOf(root, input) {
  const at = input.lastIndexOf('node_modules/');
  if (at < 0) return undefined;
  const [first, second] = input.slice(at + 'node_modules/'.length).split('/');
  return resolve(root, input.slice(0, at), 'node_modules', first.startsWith('@') ? `${first}/${second}` : first);
}

export function writeNotices(root, metafiles, folders, file) {
  const bundled = metafiles.flatMap((m) => Object.values(m.outputs).flatMap((o) => Object.entries(o.inputs).filter(([, { bytesInOutput }]) => bytesInOutput > 0).map(([input]) => packageOf(root, input))));
  const packages = [...new Set([...bundled, ...folders].filter((f) => f !== undefined))].map((folder) => ({ folder, pkg: JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) }));
  packages.sort((a, b) => a.pkg.name.localeCompare(b.pkg.name, 'en'));
  const sections = packages.map(({ folder, pkg }) => {
    const repository = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
    const source = (repository ?? pkg.homepage ?? `https://www.npmjs.com/package/${pkg.name}`).replace(/^git\+/, '').replace(/\.git$/, '');
    let files = readdirSync(folder).filter((f) => LICENCE_FILE.test(f) && /^[^.]+(\.(md|txt))?$/.test(f) && f !== 'licenses').map((f) => join(folder, f));
    const inner = join(folder, 'licenses');
    if (existsSync(inner)) files.push(...readdirSync(inner, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)));
    const kept = join(import.meta.dirname, 'licences', `${pkg.name.replace('/', '__')}.txt`);
    if (files.length === 0 && existsSync(kept)) files = [kept];
    if (files.length === 0) throw new Error(`${pkg.name} has no licence file; add its text as ${kept}`);
    const copyleft = /MPL/.test(pkg.license) ? `\nIts source code is available at ${source} and as https://www.npmjs.com/package/${pkg.name}/v/${pkg.version}, under the same licence. Etoki does not change it.\n` : '';
    return `## ${pkg.name} ${pkg.version}\n\nLicence: ${pkg.license}. Source: ${source}\n${copyleft}\n${files.map((f) => `\`\`\`\n${readFileSync(f, 'utf8').trim()}\n\`\`\``).join('\n\n')}\n`;
  });
  writeFileSync(file, `# Third-party notices\n\nEtoki's package carries code of the packages below. Packages that npm installs beside Etoki bring their own licences.\n\n${sections.join('\n')}`);
  return packages.map(({ pkg }) => pkg.name);
}
