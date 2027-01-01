/**
 * Runs inside the pinned browser: HeadTTS speaks one Beat with Kokoro (ONNX, WASM, fp32)
 * in a Web Worker and returns 16-bit PCM plus its own word timings. Everything it loads
 * is served by the local voice server (src/voice/headtts.ts). Proven by spike/voice-engine.
 */
// @ts-expect-error: served by the voice server, untyped
import { HeadTTS } from '/npm/@met4citizen/headtts/modules/headtts.mjs';
import { VOICE_SAMPLE_RATE } from './engine.ts';

export interface VoicePageSpeech {
  /** Base64 16-bit little-endian mono PCM at VOICE_SAMPLE_RATE. */
  pcm: string;
  /** Seconds from the start of the speech; `end` is null when HeadTTS gives none. */
  words: { text: string; start: number; end: number | null }[];
}

export interface VoicePage {
  connect(options: { voice: string; model: string }): Promise<void>;
  speak(request: { groups: unknown[][]; voice: string; speed: number }): Promise<VoicePageSpeech>;
}

declare global {
  interface Window {
    etokiVoice: VoicePage;
  }
}

const origin = location.origin;
let tts: any;
let current = { voice: '', speed: 0 };

async function connect({ voice, model }: { voice: string; model: string }): Promise<void> {
  tts = new HeadTTS({
    endpoints: ['wasm'],
    languages: ['en-us'],
    voices: [voice],
    model,
    workerModule: `${origin}/npm/@met4citizen/headtts/modules/worker-tts.mjs`,
    // A module that points transformers.js at the local model and ONNX Runtime files.
    transformersModule: `${origin}/voice/transformers.mjs`,
    dictionaryURL: `${origin}/npm/@met4citizen/headtts/dictionaries/`,
    voiceURL: `${origin}/model/${model}/voices/`,
    dtypeWasm: 'fp32',
    defaultVoice: voice,
    defaultAudioEncoding: 'pcm',
    // What is spoken in one go is decided in pronounce.ts.
    splitSentences: false,
    splitLength: Number.MAX_SAFE_INTEGER,
  });
  const failures: unknown[] = [];
  await tts.connect(null, null, (error: unknown) => failures.push(error));
  if (failures.length > 0) throw new Error(`HeadTTS did not start: ${failures.map(String).join('; ')}`);
}

async function speak({ groups, voice, speed }: { groups: unknown[][]; voice: string; speed: number }): Promise<VoicePageSpeech> {
  if (current.voice !== voice || current.speed !== speed) {
    await tts.setup({ voice, language: 'en-us', speed, audioEncoding: 'pcm' });
    current = { voice, speed };
  }
  const messages: any[] = [];
  for (const input of groups) messages.push(...(await tts.synthesize({ input })));
  const chunks: Uint8Array[] = [];
  const words: VoicePageSpeech['words'] = [];
  let offset = 0;
  for (const message of messages) {
    if (message.type === 'error') throw new Error(`HeadTTS: ${message.data?.error ?? 'synthesis failed'}`);
    if (message.type !== 'audio') continue;
    const data = message.data;
    const bytes = new Uint8Array(data.audio as ArrayBuffer);
    (data.words as string[]).forEach((word, i) => {
      const start = data.wtimes[i] as number;
      const duration = data.wdurations[i] as number | null;
      words.push({
        text: word.trim(),
        start: offset + start / 1000,
        end: duration === null || !Number.isFinite(duration) ? null : offset + (start + duration) / 1000,
      });
    });
    chunks.push(bytes);
    offset += bytes.length / 2 / VOICE_SAMPLE_RATE;
  }
  let binary = '';
  for (const chunk of chunks) for (let i = 0; i < chunk.length; i += 0x8000) binary += String.fromCharCode(...chunk.subarray(i, i + 0x8000));
  return { pcm: btoa(binary), words };
}

window.etokiVoice = { connect, speak };
