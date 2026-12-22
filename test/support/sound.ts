/** Listens to a rendered MP4, decoded in Playwright's pinned Chromium. */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

/** Seconds of each stretch `tonesIn` listens to. */
export const LISTEN = 0.05;

/** How loud each tone (Hz) is in every LISTEN seconds of a file's left channel, as an amplitude; and how many channels it has. */
export async function tonesIn(file: string, tones: readonly number[]): Promise<{ channels: number; levels: number[][] }> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    return await page.evaluate(
      async ({ base64, tones, window }) => {
        const rate = 48000;
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.buffer);
        const samples = audio.getChannelData(0);
        const size = Math.round(window * rate);
        const levels: number[][] = [];
        for (let at = 0; at + size <= samples.length; at += size) {
          levels.push(
            tones.map((hz) => {
              let re = 0;
              let im = 0;
              for (let i = 0; i < size; i++) {
                re += samples[at + i]! * Math.cos((2 * Math.PI * hz * i) / rate);
                im += samples[at + i]! * Math.sin((2 * Math.PI * hz * i) / rate);
              }
              return (2 * Math.hypot(re, im)) / size;
            }),
          );
        }
        return { channels: audio.numberOfChannels, levels };
      },
      { base64: readFileSync(file).toString('base64'), tones: [...tones], window: LISTEN },
    );
  } finally {
    await browser.close();
  }
}
