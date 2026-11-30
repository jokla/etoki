/**
 * Seam B for `etoki check` and `etoki snapshot` on a narrated project: the bundled CLI with
 * the real engine. The fixture's first Cue fits only the voice's timings (read at its fast
 * reading speed, the Beat is too short), so a command still on the reading speed fails.
 * Needs the Kokoro model in the per-user cache; without it these tests are skipped.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Timeline } from '../src/timing/compile.ts';
import { hasVoiceModel, voiceModelDir } from '../src/voice/model.ts';

const repo = join(import.meta.dirname, '..');
const cli = join(repo, 'dist/etoki.mjs');
const modelReady = hasVoiceModel('af_heart');

if (!modelReady) {
  process.stderr.write(
    `Skipping the narrated check and snapshot tests: the Kokoro voice model is not in ${voiceModelDir()}. ` +
      'Download it once (about 330 MB) by rendering a voiced project with network access: ' +
      'npm run etoki -- render test/fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml --out out/voiced\n',
  );
}

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe.skipIf(!modelReady)('check and snapshot on a voiced project', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-commands-'));
  const project = join(work, 'project');
  const script = join(project, 'scripts/voiced-commands.yaml');
  const rendered = join(work, 'rendered');
  let timeline: Timeline;

  beforeAll(() => {
    cpSync(join(import.meta.dirname, 'fixtures/voiced-commands'), project, { recursive: true });
    const render = etoki('render', script, '--out', rendered, '--only', 'timeline,snapshots');
    expect(render.status, render.stderr).toBe(0);
    timeline = JSON.parse(readFileSync(join(rendered, 'timeline.json'), 'utf8')) as Timeline;
  }, 180_000);
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it('etoki check prints each Beat’s length, matching timeline.json', () => {
    const check = etoki('check', script);
    expect(check.stderr).toBe('');
    expect(check.status).toBe(0);
    expect(check.stdout).toMatch(/^Spoke 0 Beats with af_heart, 2 from the cache, in [\d.]+ s$/m);
    expect(check.stdout).toContain(`No problems found in "Voiced Commands" (2 Chapters, ${timeline.duration.toFixed(2)} s).`);
    const printed = [...check.stdout.matchAll(/^ {2}(\S+) \/ (\S+): ([\d.]+) s \(spoken ([\d.]+) s\)$/gm)].map((m) => m.slice(1));
    const expected = timeline.chapters.flatMap((c) =>
      c.beats.map((b) => [c.id, b.id, (b.end - b.start).toFixed(2), (b.narrationEnd - b.start).toFixed(2)]),
    );
    expect(printed).toEqual(expected);
  });

  it('etoki check catches a Cue pushed out of its Beat by the voice', () => {
    const slow = join(work, 'slow');
    cpSync(project, slow, { recursive: true });
    const file = join(slow, 'scripts/voiced-commands.yaml');
    // Read at 60 words a minute the Beat is long enough for a 6 s offset; spoken, it is not.
    writeFileSync(file, readFileSync(file, 'utf8').replace('wordsPerMinute: 300', 'wordsPerMinute: 60').replace('+2.5s', '+6s'));
    const check = etoki('check', file);
    expect(check.status).not.toBe(0);
    expect(check.stderr).toMatch(/Cue \{note appear \+6s\} would fire at [\d.]+s, outside the Beat/);
  }, 60_000);

  it('etoki snapshot exports the settled frames of the voiced timeline, the same as render', () => {
    const out = join(work, 'snapshots');
    const snapshot = etoki('snapshot', script, '--out', out);
    expect(snapshot.stderr).toBe('');
    expect(snapshot.status).toBe(0);
    expect(snapshot.stdout).toMatch(/^Spoke 0 Beats with af_heart, 2 from the cache/m);
    for (const file of ['build.svg', 'build.excalidraw', 'build.png']) {
      expect(readFileSync(join(out, 'snapshots', file)).equals(readFileSync(join(rendered, 'snapshots', file))), file).toBe(true);
    }
  }, 60_000);
});
