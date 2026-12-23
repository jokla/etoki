/**
 * Makes ../assets/styles-*.mp4: the product, the pipeline and the cards of scripts/, each going
 * through five Styles. All three change at the same moments, and what moves goes on moving, for
 * every Style is rendered over the whole time and only its own moment kept. Needs ffmpeg and a build
 * of Etoki (npm run build). Drawn on the graphics card, so the files differ a little between machines.
 * From the repo root:
 *
 *   node examples/what-is-etoki/footage/make.mjs
 *
 * The Script shows the names of the Styles: keep its Cues in step with ORDER and EACH.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORDER = ['sketch', 'aurora', 'diorama', 'blueprint', 'papercut'];
/** Seconds each is seen; the last one, to the end. */
const [EACH, END] = [1.5, 8.5];
const FPS = 30;

const root = import.meta.dirname;
const work = mkdtempSync(join(tmpdir(), 'etoki-styles-'));
const settings = join(root, 'etoki.yaml');
const written = readFileSync(settings, 'utf8');
const run = (command, args) =>
  new Promise((done, fail) => {
    let said = '';
    const child = spawn(command, args);
    child.stderr.on('data', (data) => (said += data));
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`${command} ${args.join(' ')}\n${said}`))));
  });

const NAMES = ['product', 'pipeline', 'cards'];
try {
  for (const style of ORDER) {
    writeFileSync(settings, written.replace(/style: .*/, `style: ${style}`));
    const etoki = (name) => run(process.execPath, [join(root, '../../../dist/etoki.mjs'), 'render', join(root, 'scripts', `${name}.yaml`), '--gpu', '--no-captions', '--only', 'video', '--out', join(work, style, name)]);
    await Promise.all(NAMES.map(etoki));
  }
} finally {
  writeFileSync(settings, written);
}
await Promise.all(
  NAMES.map((name) => {
    const cut = ORDER.map((_, i) => `[${i}]trim=start_frame=${Math.round(i * EACH * FPS)}:end_frame=${Math.round((i === ORDER.length - 1 ? END : (i + 1) * EACH) * FPS)},setpts=PTS-STARTPTS,crop=1152:1040:0:0,scale=864:780[s${i}]`);
    const all = `${cut.join(';')};${ORDER.map((_, i) => `[s${i}]`).join('')}concat=n=${ORDER.length}[v]`;
    return run('ffmpeg', ['-v', 'error', '-y', ...ORDER.flatMap((style) => ['-i', join(work, style, name, `${name}.mp4`)]), '-filter_complex', all, '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(root, '../assets', `styles-${name}.mp4`)]);
  }),
);
rmSync(work, { recursive: true, force: true });
