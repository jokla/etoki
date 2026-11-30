/**
 * Seam B for pronunciations: the real engine (HeadTTS on WASM in the pinned Chromium)
 * speaks a Beat with pronounced words. Skipped, with a hint, when the model is not in the
 * per-user cache.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadVoicedProject } from '../src/voice/project.ts';
import { openHeadTtsEngine } from '../src/voice/headtts.ts';
import { hasVoiceModel, voiceModelDir } from '../src/voice/model.ts';

const pageScript = () => readFileSync(join(import.meta.dirname, '../dist/voice-page.js'), 'utf8');
const modelReady = hasVoiceModel('af_heart');
if (!modelReady) {
  process.stderr.write(
    `Skipping the pronunciation tests: the Kokoro voice model is not in ${voiceModelDir()}. ` +
      'Download it once (about 330 MB) by rendering a voiced project with network access: ' +
      'npm run etoki -- render test/fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml --out out/voiced\n',
  );
}

describe.skipIf(!modelReady)('pronunciations with the real engine', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-pronounce-real-'));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  let counter = 0;

  async function firstBeat(pronounce: string) {
    const root = join(work, `p${counter++}`);
    cpSync(join(import.meta.dirname, 'fixtures/voiced-one-beat'), root, { recursive: true });
    writeFileSync(join(root, 'etoki.yaml'), `etoki: 1\nvoice:\n  pronounce:\n${pronounce}`);
    const script = join(root, 'scripts/voiced-one-beat.yaml');
    writeFileSync(
      script,
      'etoki: 1\ntitle: T\nstage:\n  - id: note\n    component: callout\n    params:\n      text: x\nchapters:\n  - id: c\n    beats:\n      - id: a\n        say: "Run kubectl, then {note appear} MP4 plays."\n',
    );
    const { project } = await loadVoicedProject(script, {
      openEngine: async (settings) => openHeadTtsEngine({ modelDir: voiceModelDir(), voice: settings.name, pageScript: pageScript() }),
    });
    return project.timeline.chapters[0]!.beats[0]!;
  }

  for (const [kind, said] of [
    ['plain words', '    kubectl: cube control\n    MP4: em pee four\n'],
    ['phonemes', '    kubectl: /kjˈub kəntɹˈOl/\n    MP4: /ˌɛm pˌi fˈɔɹ/\n'],
  ] as const) {
    it(`speaks kubectl and MP4 as ${kind} with one timing per written word, captioned as written`, async () => {
      const beat = await firstBeat(said);
      expect(beat.words.map((w) => w.text)).toEqual(['Run', 'kubectl,', 'then', 'MP4', 'plays.']);
      for (let i = 1; i < beat.words.length; i++) expect(beat.words[i]!.start).toBeGreaterThan(beat.words[i - 1]!.start);
      expect(beat.cues[0]).toMatchObject({ target: 'note', action: 'appear' });
    }, 60_000);
  }
});
