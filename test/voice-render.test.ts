/**
 * Seam B for the voice: the bundled CLI renders a narrated project with the real engine
 * (HeadTTS on WASM in the pinned Chromium). Needs the Kokoro model in the per-user cache;
 * without it these tests are skipped, so they never fail just because a machine is offline.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import type { Timeline } from '../src/timing/compile.ts';
import { hasVoiceModel, voiceModelDir } from '../src/voice/model.ts';

const repo = join(import.meta.dirname, '..');
const cli = join(repo, 'dist/etoki.mjs');
const modelReady = hasVoiceModel('af_heart');

if (!modelReady) {
  process.stderr.write(
    `Skipping the narrated-render tests: the Kokoro voice model is not in ${voiceModelDir()}. ` +
      'Download it once (about 330 MB) by rendering a voiced project with network access: ' +
      'npm run etoki -- render test/fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml --out out/voiced\n',
  );
}

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe.skipIf(!modelReady)('etoki render of a voiced project', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-'));
  const project = join(work, 'project');
  const script = join(project, 'scripts/voiced-one-beat.yaml');
  const first = join(work, 'first');
  const second = join(work, 'second');
  let render: ReturnType<typeof etoki>;

  beforeAll(() => {
    cpSync(join(import.meta.dirname, 'fixtures/voiced-one-beat'), project, { recursive: true });
    render = etoki('render', script, '--out', first, '--only', 'video,vtt,timeline');
  }, 180_000);
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it('writes an MP4 with one video track and one AAC voice track as long as the video', async () => {
    expect(render.stderr).toBe('');
    expect(render.status).toBe(0);
    expect(render.stdout).toMatch(/Spoke 1 Beat/);
    const input = new Input({ source: new BufferSource(readFileSync(join(first, 'voiced-one-beat.mp4'))), formats: ALL_FORMATS });
    const tracks = await input.getTracks();
    expect(tracks.map((t) => t.type)).toEqual(['video', 'audio']);
    const video = (await input.getPrimaryVideoTrack())!;
    const audio = (await input.getPrimaryAudioTrack())!;
    expect(audio.codec).toBe('aac');
    expect(audio.numberOfChannels).toBe(1);
    expect(audio.sampleRate).toBe(24000);
    // Within one AAC frame (1024 samples at 24 kHz).
    expect(Math.abs((await audio.computeDuration()) - (await video.computeDuration()))).toBeLessThan(1024 / 24000);
  });

  it('times the captions with the voice, not the reading-speed estimate', () => {
    const timeline = JSON.parse(readFileSync(join(first, 'timeline.json'), 'utf8')) as Timeline;
    const beat = timeline.chapters[0]!.beats[0]!;
    const vtt = readFileSync(join(first, 'voiced-one-beat.vtt'), 'utf8');
    const stamps = [...vtt.matchAll(/<(\d\d):(\d\d):(\d\d\.\d\d\d)>/g)].map((m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    expect(stamps).toEqual(beat.words.slice(1).map((w) => w.start));
    expect(beat.words.map((w) => w.text)).toEqual(['A', 'callout', 'appears', 'on', 'cue.']);
    // The Cue fires at its word's voiced start.
    expect(beat.cues[0]!.time).toBe(beat.words[1]!.start);
    // Spoken, the words do not fall where the reading-speed estimate puts them.
    const estimated = loadProject(script).timeline.chapters[0]!.beats[0]!.words;
    expect(beat.words.map((w) => w.start)).not.toEqual(estimated.map((w) => w.start));
    expect(beat.end).toBeCloseTo(beat.narrationEnd + 1, 3);
  });

  it('renders byte-identical files twice', () => {
    const again = etoki('render', script, '--out', second, '--only', 'video,vtt,timeline');
    expect(again.status).toBe(0);
    for (const file of ['voiced-one-beat.mp4', 'voiced-one-beat.vtt', 'timeline.json']) {
      expect(readFileSync(join(second, file)).equals(readFileSync(join(first, file))), file).toBe(true);
    }
  }, 180_000);
});
