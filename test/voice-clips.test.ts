/**
 * Seam B for the voice: Chapter clips of a narrated project, and `--no-voice`. Real engine,
 * skipped with a hint when the Kokoro model is not in the per-user cache.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasVoiceModel, voiceModelDir } from '../src/voice/model.ts';

const cli = join(import.meta.dirname, '..', 'dist/etoki.mjs');
const modelReady = hasVoiceModel('af_heart');

if (!modelReady) {
  process.stderr.write(
    `Skipping the voiced Chapter clip tests: the Kokoro voice model is not in ${voiceModelDir()}. ` +
      'Download it once (about 330 MB) by rendering a voiced project with network access: ' +
      'npm run etoki -- render test/fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml --out out/voiced\n',
  );
}

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Track kinds and durations of an MP4, and its video frame count. */
async function readMp4(file: string) {
  const input = new Input({ source: new BufferSource(readFileSync(file)), formats: ALL_FORMATS });
  const video = (await input.getPrimaryVideoTrack())!;
  const audio = await input.getPrimaryAudioTrack();
  return {
    types: (await input.getTracks()).map((t) => t.type),
    videoDuration: await video.computeDuration(),
    audioDuration: audio === null ? null : await audio.computeDuration(),
    frames: (await video.computePacketStats()).packetCount,
  };
}

describe.skipIf(!modelReady)('Chapter clips of a voiced project', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-clips-'));
  const project = join(work, 'project');
  const script = join(project, 'scripts/voiced-chapters.yaml');
  const voiced = join(work, 'voiced');
  const silent = join(work, 'silent');
  const clips = ['01-first', '02-second'];
  const AAC_FRAME = 1024 / 24000;

  beforeAll(() => {
    cpSync(join(import.meta.dirname, 'fixtures/voiced-chapters'), project, { recursive: true });
    expect(etoki('render', script, '--out', voiced, '--only', 'video,clips').status).toBe(0);
    expect(etoki('render', script, '--out', silent, '--no-voice', '--only', 'video,clips').status).toBe(0);
  }, 300_000);
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it('gives each clip a voice track as long as its video, and the clips end to end as long as the full audio', async () => {
    let clipAudio = 0;
    for (const name of clips) {
      const clip = await readMp4(join(voiced, `${name}.mp4`));
      expect(clip.types, name).toEqual(['video', 'audio']);
      expect(Math.abs(clip.audioDuration! - clip.videoDuration), name).toBeLessThan(AAC_FRAME);
      clipAudio += clip.audioDuration!;
    }
    const full = await readMp4(join(voiced, 'voiced-chapters.mp4'));
    expect(full.types).toEqual(['video', 'audio']);
    expect(Math.abs(clipAudio - full.audioDuration!)).toBeLessThan(2 * AAC_FRAME + 1 / 30);
  });

  it('with --no-voice leaves no audio track and keeps the frame counts', async () => {
    for (const name of [...clips, 'voiced-chapters']) {
      const quiet = await readMp4(join(silent, `${name}.mp4`));
      const loud = await readMp4(join(voiced, `${name}.mp4`));
      expect(quiet.types, name).toEqual(['video']);
      expect(quiet.frames, name).toBe(loud.frames);
    }
  });
});
