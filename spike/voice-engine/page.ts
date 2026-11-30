/**
 * Runs inside Chromium: HeadTTS (Kokoro ONNX via transformers.js in a Web Worker)
 * speaks one line and returns 16-bit PCM plus HeadTTS's own word timings.
 */
// @ts-expect-error: served next to the page, untyped
import { HeadTTS } from '/node_modules/@met4citizen/headtts/modules/headtts.mjs';

export interface HeadResult {
  backend: string;
  /** Base64 16-bit little-endian PCM at 24 kHz, mono. */
  pcmBase64: string;
  words: { text: string; start: number; end: number }[];
  synthesisMs: number;
}

declare global {
  interface Window {
    headConnect(o: { voice: string; dtype: string; endpoints: string[] }): Promise<string>;
    headSpeak(text: string): Promise<HeadResult>;
  }
}

const RATE = 24000;
const base = location.origin;
let tts: any;
let backend = '';

window.headConnect = async ({ voice, dtype, endpoints }) => {
  tts = new HeadTTS({
    endpoints,
    languages: ['en-us'],
    voices: [voice],
    workerModule: `${base}/node_modules/@met4citizen/headtts/modules/worker-tts.mjs`,
    transformersModule: `${base}/node_modules/@huggingface/transformers/dist/transformers.min.js`,
    dictionaryURL: `${base}/node_modules/@met4citizen/headtts/dictionaries/`,
    dtypeWebgpu: dtype,
    dtypeWasm: dtype,
    defaultVoice: voice,
    defaultAudioEncoding: 'pcm',
  });
  await tts.connect(null, null, (e: unknown) => console.error('headtts', e));
  backend = String(tts.connection?.endpoint ?? tts.endpoint ?? endpoints.join('|'));
  await tts.setup({ voice, language: 'en-us', speed: 1, audioEncoding: 'pcm' });
  return backend;
};

window.headSpeak = async (text) => {
  const started = performance.now();
  const messages: any[] = await tts.synthesize({ input: text });
  const synthesisMs = performance.now() - started;
  const chunks: Uint8Array[] = [];
  const words: HeadResult['words'] = [];
  let offset = 0;
  for (const m of messages) {
    if (m.type === 'error') throw new Error(m.data?.error ?? 'headtts error');
    if (m.type !== 'audio') continue;
    const d = m.data;
    const bytes = new Uint8Array(d.audio as ArrayBuffer);
    d.words.forEach((w: string, i: number) => {
      words.push({ text: w.trim(), start: offset + d.wtimes[i] / 1000, end: offset + (d.wtimes[i] + d.wdurations[i]) / 1000 });
    });
    chunks.push(bytes);
    offset += bytes.length / 2 / RATE;
  }
  let binary = '';
  for (const c of chunks) for (let i = 0; i < c.length; i += 0x8000) binary += String.fromCharCode(...c.subarray(i, i + 0x8000));
  return { backend, pcmBase64: btoa(binary), words, synthesisMs };
};
