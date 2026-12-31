// Tries what a newcomer does, outside this repo: packs Etoki, creates a project from the packages in
// an empty folder with a home folder of its own, moves it, installs it again and renders.
//   npm run test:install             a silent 2D project
//   npm run test:install -- voice    with the voice; needs the voice model to be on this machine
//   npm run test:install -- 3d       with the 3D Plugin and Parts as code
//   npm run test:install -- flow     with the flow Plugin
//   npm run test:install -- fun      with the fun sounds
// The five can run at the same time once "npm run pack" has run: add --packed to use what it wrote.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const repo = join(import.meta.dirname, '..');
const packages = join(repo, 'out/packages');
const args = process.argv.slice(2);
const kind = args.find((a) => !a.startsWith('--')) ?? 'plain';
if (!['plain', 'voice', '3d', 'flow', 'fun'].includes(kind)) throw new Error(`unknown part "${kind}": use voice, 3d, flow, fun or nothing`);
const shell = process.platform === 'win32';

// What has been downloaded for this user is reused: this tests the packages, not the downloads.
const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH ?? chromium.executablePath().split(/[\\/]chromium/)[0];
const modelParent = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'etoki/voice');
const model = process.env.ETOKI_VOICE_MODEL ?? (existsSync(modelParent) ? readdirSync(modelParent).map((d) => join(modelParent, d))[0] : undefined);
if (kind === 'voice' && model === undefined) throw new Error('the voice model is not on this machine; run "etoki setup" in a project with a voice first');

const work = mkdtempSync(join(tmpdir(), 'etoki-install-'));
const home = join(work, 'home');
mkdirSync(home);
const env = { ...process.env, HOME: home, USERPROFILE: home, PLAYWRIGHT_BROWSERS_PATH: browsers };
delete env.XDG_CACHE_HOME;
if (model !== undefined) env.ETOKI_VOICE_MODEL = model;

function run(cwd, command, extra = {}, status = 0) {
  const [program, ...rest] = command;
  const result = spawnSync(program, rest, { cwd, env: { ...env, ...extra }, encoding: 'utf8', shell });
  const said = `${result.stdout}${result.stderr}`;
  if (result.status !== status) throw new Error(`${command.join(' ')} ended with ${result.status}, not ${status}:\n${said}`);
  return said;
}
const expect = (that, what) => {
  if (!that) throw new Error(`failed: ${what}`);
  console.log(`  ok  ${what}`);
};
const megabytes = (path) => {
  const stat = lstatSync(path);
  return stat.isDirectory() ? readdirSync(path).reduce((sum, f) => sum + megabytes(join(path, f)), 0) : stat.size / 1e6;
};

const started = performance.now();
try {
  if (!args.includes('--packed')) run(repo, ['npm', 'run', 'pack']);
  const first = join(work, 'my video');
  const etoki = join(packages, readdirSync(packages).find((f) => /^etoki-\d/.test(f)));
  const flags = { plain: ['--no-voice'], voice: [], '3d': ['--no-voice', '--3d'], flow: ['--no-voice', '--flow'], fun: ['--no-voice', '--fun'] }[kind];
  run(work, ['npx', '-y', `--package=${etoki}`, 'etoki', 'init', shell ? `"${first}"` : first, '--no-setup', '--packages', packages, ...flags]);
  const limit = kind === '3d' ? 260 : 150;
  const size = megabytes(join(first, 'node_modules'));
  expect(size <= limit, `the packages take ${size.toFixed(0)} MB (at most ${limit})`);

  const without = run(first, ['npx', 'etoki', 'render', 'scripts/hello.yaml'], { PLAYWRIGHT_BROWSERS_PATH: join(work, 'none') }, 1);
  expect(without.includes('npx etoki setup') && !/^\s+at /m.test(without), 'without Chromium, render names "etoki setup" and shows no stack trace');

  const moved = join(work, 'elsewhere', 'moved');
  mkdirSync(join(work, 'elsewhere'));
  rmSync(join(first, 'node_modules'), { recursive: true });
  renameSync(first, moved);
  run(moved, ['npm', 'ci', '--no-audit', '--no-fund']);
  const again = run(moved, ['npx', 'etoki', 'setup']);
  expect(again.includes('Chromium: ready') && !again.includes('ownloading'), 'moved and installed again, setup downloads nothing');
  const checked = run(moved, ['npx', 'etoki', 'check', 'scripts/hello.yaml']);
  expect(checked.includes('No problems found') && !checked.includes('Suggestion'), 'the sample has no problems and no suggestions');
  run(moved, ['npx', 'etoki', 'render', 'scripts/hello.yaml']);
  const made = readdirSync(join(moved, 'out/hello'));
  expect(['hello.mp4', 'hello.html', 'hello.vtt'].every((f) => made.includes(f)), 'render writes the video, Presentation and subtitles');
  run(moved, ['npx', 'etoki', 'skill']);
  const director = readdirSync(join(repo, 'dist/skill/director'));
  expect(['.claude', '.agents'].every((folder) => director.every((f) => existsSync(join(moved, folder, 'skills/director', f)))), 'etoki skill writes both copies of the Director');

  if (kind === '3d') {
    for (const folder of ['assets', 'models', 'scripts']) cpSync(join(repo, 'examples/camera-module', folder), join(moved, folder), { recursive: true });
    expect(run(moved, ['npx', 'etoki', 'check', 'scripts/camera.yaml']).includes('No problems found'), 'Parts as code are built and checked');
    run(moved, ['npx', 'etoki', 'snapshot', 'scripts/camera.yaml', '--every-beat']);
    expect(existsSync(join(moved, 'out/camera/snapshots')), 'the Assembly is drawn');
  }
  if (kind === 'flow') {
    for (const folder of ['models', 'scripts']) cpSync(join(repo, 'examples/review-queue', folder), join(moved, folder), { recursive: true });
    expect(run(moved, ['npx', 'etoki', 'check', 'scripts/review-queue.yaml']).includes('No problems found'), 'the flow is simulated and checked');
    run(moved, ['npx', 'etoki', 'snapshot', 'scripts/review-queue.yaml', '--every-beat']);
    expect(existsSync(join(moved, 'out/review-queue/snapshots')), 'the flow is drawn');
  }
  if (kind === 'fun') {
    const script = join(moved, 'scripts/hello.yaml');
    writeFileSync(script, readFileSync(script, 'utf8').replace(/( appear\})/, '$1 {sound fun/applause 2s}'));
    run(moved, ['npx', 'etoki', 'render', 'scripts/hello.yaml', '--only', 'video,timeline']);
    expect(readFileSync(join(moved, 'out/hello/sound/audio-plan.json'), 'utf8').includes('fun/applause'), 'a fun sound is heard');
  }
  if (kind === 'voice') expect(/Spoke 0 Beats .* 2 from the cache/.test(run(moved, ['npx', 'etoki', 'check', 'scripts/hello.yaml'])), 'the sample was spoken, and is kept');
  expect(JSON.parse(readFileSync(join(moved, 'package.json'), 'utf8')).dependencies.etoki.startsWith('file:vendor/'), 'the project carries its packages');
  console.log(`Passed (${kind}) in ${((performance.now() - started) / 1000).toFixed(0)} s`);
} finally {
  if (args.includes('--keep')) console.log(`Kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
