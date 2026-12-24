/** Whether the tests with the real voice can run: they need the Kokoro model in the per-user cache. */
import { hasVoiceModel, voiceModelDir } from '../../src/voice/model.ts';

/** Without the model these tests are skipped, so that they never fail only because a machine is offline. In CI nothing may be skipped unseen, so there it is an error. */
export const modelReady = hasVoiceModel('af_heart');

if (!modelReady) {
  const missing =
    `the Kokoro voice model is not in ${voiceModelDir()}. Download it once (about 330 MB) by rendering a voiced project with network access: ` +
    'npm run etoki -- render test/fixtures/voiced-one-beat/scripts/voiced-one-beat.yaml --out out/voiced';
  if (process.env.CI) throw new Error(`The tests with the real voice cannot run: ${missing}`);
  process.stderr.write(`Skipping the tests with the real voice: ${missing}\n`);
}
