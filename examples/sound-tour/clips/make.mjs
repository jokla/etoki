/**
 * Makes the video in ../assets: a few seconds of each Score that the explainer itself does not play. Needs ffmpeg and a
 * build of Etoki (npm run build), and downloads the instruments of all Scores the first time. From the repo root:
 *
 *   node examples/sound-tour/clips/make.mjs
 */
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const SCORES = [
  ['sunny-trio', 'Sunny trio', 'tabler:sun'],
  ['warm-groove', 'Warm groove', 'tabler:vinyl'],
  ['tiny-planets', 'Tiny planets', 'tabler:planet'],
  ['cinematic-orchestral', 'Cinematic orchestra', 'tabler:movie'],
  ['minimal-piano', 'Minimal piano', 'tabler:piano'],
  ['analog-synth-pulse', 'Synth pulse', 'tabler:wave-saw-tool'],
];
/** Seconds of each Score, and of the cards alone before the first: the explainer's own music is still fading then. */
const [EACH, BEFORE] = [5, 0.5];

const root = import.meta.dirname;
const assets = join(root, '../assets');
const work = mkdtempSync(join(tmpdir(), 'etoki-clips-'));
mkdirSync(assets, { recursive: true });
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
const render = async (script, name) => {
  await promisify(execFile)(process.execPath, [join(root, '../../../dist/etoki.mjs'), 'render', script, '--no-captions', '--only', 'video', '--out', join(work, name)]);
  return join(work, name);
};
const SMALL = ['-vf', 'scale=1280:-2', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'];
/** Seconds before a Score begins, and is pointed at. */
const late = (i) => (i === 0 ? BEFORE : 0);

try {
  const items = SCORES.map(([id, label, icon], i) => `        - { id: ${id}, label: ${label}, icon: "${icon}", tone: ${(i % 5) + 1} }`).join('\n');
  const [style, plugin] = ['logo/style.yaml', 'plugins/3d'].map((path) => JSON.stringify(join(root, '../../..', path)));
  const parts = await Promise.all(SCORES.map(async ([score], i) => {
    const project = join(work, `project-${score}`);
    mkdirSync(join(project, 'scripts'), { recursive: true });
    writeFileSync(join(project, 'etoki.yaml'), `etoki: 1\nplugins: [${plugin}]\ntheme: { style: ${style} }\nsound:\n  bed: { score: ${score} }\n`);
    writeFileSync(join(project, 'scripts/score.yaml'), `etoki: 1\ntitle: ${score}\nstage:\n  - id: scores\n    component: infographic\n    visible: true\n    params:\n      layout: cards\n      items:\n${items}\nchapters:\n  - id: plays\n    music: { mood: bright }\n    beats:\n      - { id: heard, say: "{scores.${score} dim ${late(i) / 2}s +${late(i)}s} {scores.${score} highlight ${late(i) / 2}s +${late(i)}s}", duration: 12s }\n`);
    return join(await render(join(project, 'scripts/score.yaml'), score), 'score.mp4');
  }));
  // Each at the same loudness, for a Bed by itself is too quiet.
  const each = parts.map((_, i) => `[${i}:v]trim=0:${late(i) + EACH},setpts=PTS-STARTPTS[v${i}];[${i}:a]atrim=0:${EACH},loudnorm=I=-19:TP=-2:LRA=11,aresample=48000,atrim=0:${EACH},afade=t=out:st=${EACH - 0.5}:d=0.5,asetpts=PTS-STARTPTS,adelay=${late(i) * 1000}:all=1[a${i}]`);
  const joined = join(work, 'scores.mp4');
  ffmpeg(...parts.flatMap((part) => ['-i', part]), '-filter_complex', `${each.join(';')};${parts.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${parts.length}:v=1:a=1[v][a]`, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '12', '-c:a', 'pcm_s16le', '-f', 'matroska', joined);
  ffmpeg('-i', joined, ...SMALL, join(assets, 'scores.mp4'));
} finally {
  rmSync(work, { recursive: true, force: true });
}
