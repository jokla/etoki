/**
 * `etoki init`: a new project that is complete in its own folder. `newProject` says what is in it, as data;
 * `initProject` writes and installs it.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import own from '../../package.json' with { type: 'json' };
import plugin3d from '../../plugins/3d/package.json' with { type: 'json' };
import pluginFlow from '../../plugins/flow/package.json' with { type: 'json' };
import pluginFun from '../../plugins/fun/package.json' with { type: 'json' };
import { directorFiles, SKILL_FOLDERS } from './skill.ts';

/** `init` or `skill` cannot go on; the message says why and what to do. */
export class InitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InitError';
  }
}

/** The official Plugins a new project can have, by the `init` flag that adds each. */
const PLUGINS = { '3d': plugin3d, flow: pluginFlow, fun: pluginFun };
export type PluginFlag = keyof typeof PLUGINS;
export const PLUGIN_FLAGS = Object.keys(PLUGINS) as PluginFlag[];

export interface NewProject {
  /** The folder's name, which becomes the npm package's. */
  name: string;
  voice: boolean;
  /** What package.json asks for: an exact version, or a file in the project. */
  etoki: string;
  /** The Plugins to add, each with what package.json asks for. The 3D one brings the packages that read CAD files and Parts as code. */
  plugins: Partial<Record<PluginFlag, string>>;
  /** The Director's files (see skill.ts). */
  director: Readonly<Record<string, string>>;
}

/** An npm package name: npm refuses a package that depends on one of its own name. */
function packageName(name: string, dependencies: readonly string[]): string {
  const safe = name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'explainers';
  return dependencies.includes(safe) ? `${safe}-project` : safe;
}

/** The files of a new project, by path. */
export function newProject({ name, voice, etoki, plugins, director }: NewProject): Record<string, string> {
  const added = PLUGIN_FLAGS.flatMap((flag) => {
    const asked = plugins[flag];
    return asked === undefined ? [] : [{ ...PLUGINS[flag], asked }];
  });
  const dependencies: Record<string, string> = { etoki };
  for (const plugin of added) Object.assign(dependencies, { [plugin.name]: plugin.asked }, 'peerDependencies' in plugin ? plugin.peerDependencies : {});
  const settings = [
    '# Settings of this Etoki project: Plugins, theme, output and voice.',
    'etoki: 1',
    ...(added.length > 0 ? ['plugins:', ...added.map((plugin) => `  - ${plugin.name}`)] : []),
    // What it brings is heard only where the settings ask for Sound effects.
    ...(plugins.fun !== undefined ? ['sound:', '  effects: {}'] : []),
    ...(voice ? ['voice:', '  name: af_heart'] : ['# To have the narration spoken, on this machine, add:', '# voice:', '#   name: af_heart']),
  ];
  return {
    'etoki.yaml': `${settings.join('\n')}\n`,
    'scripts/hello.yaml': SAMPLE,
    'models/.gitkeep': '',
    'assets/.gitkeep': '',
    'SOURCES.md': SOURCES,
    'README.md': readme(name),
    'package.json': `${JSON.stringify({ name: packageName(name, Object.keys(dependencies)), private: true, dependencies }, null, 2)}\n`,
    '.gitignore': 'node_modules/\nout/\n.etoki/\n',
    ...Object.fromEntries(SKILL_FOLDERS.flatMap((folder) => Object.entries(director).map(([file, content]) => [`${folder}/${file}`, content]))),
  };
}

const SAMPLE = `# A small Script to start from: three boxes, shown as they are named. The Director writes others beside it.
etoki: 1
title: From a document to a video
stage:
  - id: flow
    component: graph
    params:
      nodes:
        - { id: document, label: Your document }
        - { id: script, label: Script }
        - { id: video, label: Video }
      connections:
        - { from: document, to: script }
        - { from: script, to: video }

chapters:
  - id: hello
    title: Hello
    beats:
      - id: write
        say: >
          The Director reads {document appear} your document,
          {document-script appear} {document-script flow} and writes a {script appear} Script.
      - id: draw
        say: >
          The Script {script-video appear} {script-video flow} becomes a {video appear} {video highlight} video,
          made on your own computer.
        snapshot: true
`;

const SOURCES = `# Sources

What the explainers in this project were made from. The Director keeps this list; look through it, and through \`assets/\`, before sharing the project.

| Source | Used for | Copied into the project |
| --- | --- | --- |
`;

const readme = (name: string) => `# ${name}

Explainer videos made with Etoki. After copying or cloning this folder:

\`\`\`bash
npm install
npx etoki setup
npx etoki render scripts/hello.yaml
\`\`\`

The video, the Presentation and the rest are then in \`out/hello/\`. To make another one, open this folder in an AI assistant and ask, for example, "Make an explainer from docs/design.md".

Plugins and Parts written as code (\`.ts\` files in \`assets/\`) run on your machine with your rights: read them first if this project came from someone else.
`;

export interface InitOptions {
  plugins: readonly PluginFlag[];
  voice: boolean;
  setup: boolean;
  /** A folder with the files of `npm run pack`, to install from instead of npm. */
  packages?: string;
  log: (line: string) => void;
}

/** The packed files in `folder`, one per package. */
function packedFiles(folder: string, plugins: readonly PluginFlag[]): { etoki: string; plugins: Partial<Record<PluginFlag, string>> } {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new InitError(`--packages: there is no folder ${folder}`);
  const find = (name: string) => {
    const found = readdirSync(folder).filter((f) => new RegExp(`^${name}-\\d.*\\.tgz$`).test(f));
    if (found.length !== 1) throw new InitError(`--packages: ${folder} must hold one file ${name}-<version>.tgz, but has ${found.length === 0 ? 'none' : found.join(', ')}. In a checkout of Etoki, "npm run pack" writes them into out/packages/.`);
    return found[0]!;
  };
  return { etoki: find('etoki'), plugins: Object.fromEntries(plugins.map((flag) => [flag, find(PLUGINS[flag].name)])) };
}

/** Create the project in `folder`. Everything that can be refused is refused before anything is written. */
export function initProject(folder: string, { plugins, voice, setup, packages, log }: InitOptions): void {
  const root = resolve(folder);
  if (existsSync(root)) {
    if (!statSync(root).isDirectory()) throw new InitError(`${root} is a file; name a new folder for the project.`);
    const held = readdirSync(root).filter((f) => f !== '.git');
    if (held.length > 0) throw new InitError(`${root} is not empty (it has ${held.slice(0, 3).join(', ')}${held.length > 3 ? ', …' : ''}), so nothing was written; name a new folder for the project.`);
  }
  if (packages === undefined && own.private) {
    throw new InitError('Etoki is not on npm yet, so a new project needs its package files: add --packages <folder>, the folder that holds etoki-<version>.tgz.');
  }
  const packed = packages === undefined ? undefined : packedFiles(resolve(packages), plugins);

  // In the project, so that it can be moved with them.
  const vendored = (file: string) => `file:vendor/${file}`;
  const files = newProject({
    name: basename(root),
    voice,
    etoki: packed === undefined ? own.version : vendored(packed.etoki),
    plugins: Object.fromEntries(
      plugins.map((flag) => {
        const file = packed?.plugins[flag];
        return [flag, file === undefined ? PLUGINS[flag].version : vendored(file)];
      }),
    ),
    director: directorFiles(),
  });
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  if (packed !== undefined) {
    mkdirSync(join(root, 'vendor'));
    for (const file of [packed.etoki, ...Object.values(packed.plugins)]) copyFileSync(join(resolve(packages!), file), join(root, 'vendor', file));
  }
  log(`Created ${root}`);

  const goOn = (failed: string, steps: string[]) => new InitError(`${failed} The project's files are all there; to go on:\n${[`cd ${JSON.stringify(root)}`, ...steps].map((s) => `  ${s}`).join('\n')}`);
  log(`Installing its packages with npm (about ${plugins.includes('3d') ? 250 : 90} MB on disk) ...`);
  // npm is a script that only a shell starts on Windows.
  const install = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
  if (install.status !== 0) throw goOn(`"npm install" failed${install.error !== undefined ? ` (${install.error.message})` : ''}.`, ['npm install', 'npx etoki setup']);
  if (!setup) return;
  // The project's own Etoki, so that Chromium is the one it draws with.
  const done = spawnSync(process.execPath, [join(root, 'node_modules/etoki/dist/etoki.mjs'), 'setup'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
  if (done.status !== 0) throw goOn('The downloads did not finish.', ['npx etoki setup']);
}
