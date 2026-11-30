/**
 * End to end on the example itself (examples/frame-scheduling, narrated): the bundled CLI
 * checks it and renders every output, twice, and the two renders are byte-identical.
 * The video and every Chapter clip carry speech as long as their picture. The voice needs
 * the Kokoro model in the per-user cache; without it this file is skipped with a hint.
 * The two renders run side by side, so this file takes about as long as one render.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Timeline } from '../src/timing/compile.ts';
import { hasVoiceModel, voiceModelDir } from '../src/voice/model.ts';

const repo = join(import.meta.dirname, '..');
const cli = join(repo, 'dist/etoki.mjs');
const script = join(repo, 'examples/frame-scheduling/scripts/frame-scheduling.yaml');
const work = mkdtempSync(join(tmpdir(), 'etoki-example-'));
const first = join(work, 'first');
const second = join(work, 'second');
const FPS = 30;
const modelReady = hasVoiceModel('af_heart');

if (!modelReady) {
  process.stderr.write(
    `Skipping the frame-scheduling example tests: the Kokoro voice model is not in ${voiceModelDir()}. ` +
      'Download it once (about 330 MB) by rendering a voiced project with network access: ' +
      'npm run etoki -- render examples/frame-scheduling/scripts/frame-scheduling.yaml --out out/frame-scheduling\n',
  );
}

/** Run the bundled CLI with plain Node and wait for it, without blocking other renders. */
function etoki(...args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--no-experimental-strip-types', cli, ...args]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (status) => done({ status, stdout, stderr }));
  });
}

async function readVideo(file: string) {
  const input = new Input({ source: new BufferSource(readFileSync(file)), formats: ALL_FORMATS });
  const track = (await input.getPrimaryVideoTrack())!;
  return { duration: await track.computeDuration(), frames: (await track.computePacketStats()).packetCount, width: track.displayWidth, height: track.displayHeight };
}

/** The speech track of an MP4: its codec and duration; undefined when there is none. */
async function readAudio(file: string) {
  const input = new Input({ source: new BufferSource(readFileSync(file)), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  return track === null ? undefined : { codec: track.codec, duration: await track.computeDuration() };
}

const AAC_FRAME = 1024 / 24000;

/** Every file under a folder, as paths relative to it. */
function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    .sort();
}

let timeline: Timeline;
const frameCount = (seconds: number) => Math.ceil(seconds * FPS - 1e-6);
const renders: Awaited<ReturnType<typeof etoki>>[] = [];

beforeAll(async () => {
  if (!modelReady) return;
  renders.push(...(await Promise.all([etoki('render', script, '--out', first), etoki('render', script, '--out', second)])));
  timeline = JSON.parse(readFileSync(join(first, 'timeline.json'), 'utf8')) as Timeline;
}, 180_000);

afterAll(() => rmSync(work, { recursive: true, force: true }));

describe.skipIf(!modelReady)('the frame-scheduling example', () => {
  it('passes etoki check', () => {
    const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'check', script], { encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/No problems found.*3 Chapters/);
  });

  it('renders without problems', () => {
    for (const render of renders) {
      expect(render.stderr).toBe('');
      expect(render.status).toBe(0);
    }
  });

  it('writes every output: video, subtitles, Presentation, Chapter clips and posters, timeline.json and Snapshots', () => {
    const chapters = ['01-pipeline', '02-scheduling', '03-end-to-end'];
    const snapshots = ['pipeline-overview', 'schedule-cycle', 'end-to-end-latency'];
    expect(filesIn(first)).toEqual(
      [
        'frame-scheduling.mp4',
        'frame-scheduling.vtt',
        'frame-scheduling.html',
        'timeline.json',
        ...chapters.flatMap((c) => [`${c}.mp4`, `${c}.png`]),
        ...snapshots.flatMap((s) => ['svg', 'png', 'excalidraw'].map((ext) => join('snapshots', `${s}.${ext}`))),
      ].sort(),
    );
  });

  it('is narrated: the timeline names the voice and every Beat lasts its speech plus its hold', () => {
    expect(timeline.timing).toMatchObject({ source: 'voice', name: 'af_heart', speed: 1 });
    for (const beat of timeline.chapters.flatMap((c) => c.beats)) {
      expect(beat.narrationEnd, beat.id).toBeGreaterThan(beat.start + 3); // seconds of real speech, not a placeholder
      expect(beat.end - beat.narrationEnd, beat.id).toBeGreaterThanOrEqual(1 - 1e-6); // the 1 s hold
    }
  });

  it('writes a 1080p video as long as the Script, and one clip per Chapter as long as its Chapter', async () => {
    const video = await readVideo(join(first, 'frame-scheduling.mp4'));
    expect(video).toMatchObject({ width: 1920, height: 1080, frames: frameCount(timeline.duration) });
    for (const [i, chapter] of timeline.chapters.entries()) {
      const clip = await readVideo(join(first, `0${i + 1}-${chapter.id}.mp4`));
      expect(clip.frames, chapter.id).toBe(frameCount(chapter.end - chapter.start));
    }
  });

  it('carries speech as long as the picture, in the video and in every Chapter clip', async () => {
    const video = await readAudio(join(first, 'frame-scheduling.mp4'));
    expect(video?.codec).toBe('aac');
    expect(Math.abs(video!.duration - (await readVideo(join(first, 'frame-scheduling.mp4'))).duration)).toBeLessThan(AAC_FRAME);
    for (const [i, chapter] of timeline.chapters.entries()) {
      const clip = await readAudio(join(first, `0${i + 1}-${chapter.id}.mp4`));
      expect(clip?.codec, chapter.id).toBe('aac');
      expect(Math.abs(clip!.duration - (chapter.end - chapter.start)), chapter.id).toBeLessThan(2 * AAC_FRAME);
    }
  });

  it('writes subtitles with the narration, Cues left out', () => {
    const vtt = readFileSync(join(first, 'frame-scheduling.vtt'), 'utf8');
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt.replace(/<[^>]+>/g, '')).toContain('A camera sends sixty frames per second into the frame router.');
    expect(vtt).not.toContain('{');
  });

  it("writes Excalidraw Snapshots carrying the Model's readable ids", () => {
    const ids = (name: string) =>
      (JSON.parse(readFileSync(join(first, 'snapshots', `${name}.excalidraw`), 'utf8')) as { elements: { id: string }[] }).elements.map((e) => e.id).join(' ');
    expect(ids('pipeline-overview')).toMatch(/diagram\.detector\b/);
    expect(ids('pipeline-overview')).toMatch(/diagram\.router-detector\b/);
    expect(ids('schedule-cycle')).toMatch(/schedule\.detector-0\b/);
    expect(ids('end-to-end-latency')).toMatch(/latency/);
  });

  it('writes byte-identical files on a second render', () => {
    expect(filesIn(second)).toEqual(filesIn(first));
    for (const file of filesIn(first)) {
      expect(readFileSync(join(second, file)).equals(readFileSync(join(first, file))), file).toBe(true);
    }
  });
});
