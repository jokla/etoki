/** How words are given to the voice, and how it speaks in a mood. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { SpeakRequest } from '../src/voice/engine.ts';
import { fakeVoiceEngine } from '../src/voice/fake.ts';
import { voiceStyle } from '../src/voice/mood.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { speechItems } from '../src/voice/pronounce.ts';
import { writeProject } from './support/project.ts';

const said = (text: string, pronounce?: Record<string, string>) => speechItems(text.split(' '), pronounce).flat().map(({ type, value }) => (type === 'phonetic' ? `/${value.trim()}/` : value.trim()));

describe('small words', () => {
  it('are said without stress, except where a phrase ends', () => {
    expect(said('It is what it is.')).toEqual(['/ɪt/', '/ɪz/', 'what', '/ɪt/', 'is.']);
    expect(said('What is it for? For you, and for me.')).toEqual(['What', '/ɪz/', '/ɪt/', 'for?', '/fɔɹ/', '/ju,/', '/ænd/', '/fɔɹ/', '/mi./']);
  });

  it('go with the word after them', () => {
    expect(said('the end of the day, to eat to live')).toEqual(['/ði/', 'end', '/ʌv/', '/ðə/', 'day,', '/tʊ/', 'eat', '/tə/', 'live']);
  });

  it('are left alone in capitals, and where the project says how to say them', () => {
    expect(said('IT and it', { it: '/ˈɪt/' })).toEqual(['IT', '/ænd/', '/ˈɪt/']);
  });
});

describe('the days of the week', () => {
  it('end in "day", not in "dee"', () => {
    expect(said("On Monday, Tuesdays and Friday's birthday.")).toEqual(['/ɑn/', '/mˈʌndˌA,/', '/tˈuzdˌAz/', '/ænd/', "/fɹˈIdˌAz/", 'birthday.']);
    expect(said("Thursday's")).toEqual(['/θˈɜɹzdˌAz/']);
    expect(said('Monday', { Monday: '/mˈʌndi/' })).toEqual(['/mˈʌndi/']);
  });
});

describe('what is spoken in one go', () => {
  it('is whole sentences, not too many, with every word once', () => {
    const words = `Seven! ${'This sentence has a few more words in it than it needs. '.repeat(8)}`.trim().split(' ');
    const groups = speechItems(words);
    expect(groups.flat().map(({ subtitles }) => subtitles.trim())).toEqual(words);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups[0]!.length).toBeGreaterThan(1);
    for (const group of groups) expect(group.at(-1)!.subtitles).toMatch(/[.!]$/);
  });
});

describe('a voice in a mood', () => {
  const file = new Uint8Array(Float32Array.from({ length: 50 * 256 }, (_, i) => Math.floor(i / 256) + 1).buffer);
  const row = (bytes: Uint8Array, at: number) => [...new Float32Array(bytes.slice().buffer).slice(at * 256, (at + 1) * 256)];

  it('keeps its sound and changes its melody', () => {
    const [own, calm, lively] = [voiceStyle(file), voiceStyle(file, 'calm'), voiceStyle(file, 'lively')].map((bytes) => row(bytes, 45));
    expect(calm!.slice(0, 128)).toEqual(own!.slice(0, 128));
    expect(calm![200]!).toBeLessThan(own![200]!);
    expect(lively![200]!).toBeGreaterThan(own![200]!);
  });

  it('says a very short line as it says a longer one', () => expect(row(voiceStyle(file), 3)).toEqual(row(file, 40)));
});

describe('the moods of a Script', () => {
  const work = mkdtempSync(join(tmpdir(), 'etoki-voice-mood-'));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  let counter = 0;
  async function asked(voice: string): Promise<SpeakRequest[]> {
    const script = writeProject(join(work, `p${counter++}`), {
      settings: `voice: ${voice}`,
      script: `etoki: 1
title: Moods
stage: [{ id: note, component: callout, visible: true, params: { text: x } }]
chapters:
  - id: one
    beats: [{ id: a, say: Nothing said. }]
  - id: two
    music: { mood: calm }
    beats:
      - { id: b, say: All is well. }
      - { id: c, say: Or not., music: { mood: tense } }
      - { id: seen, duration: 1s, music: { mood: curious } }
      - { id: after, say: And then? }
      - { id: d, say: Or not., voice: { mood: lively, speed: 1.2 } }
`,
    });
    const requests: SpeakRequest[] = [];
    const engine = fakeVoiceEngine();
    await loadVoicedProject(script, { openEngine: async () => ({ ...engine, speak: (request: SpeakRequest) => (requests.push(request), engine.speak(request)) }) });
    return requests;
  }

  it('are heard in the voice when the project asks for it', async () => {
    const requests = await asked('{ moods: true }');
    expect(requests.map(({ mood }) => mood)).toEqual([undefined, 'calm', 'tense', 'curious', 'lively']);
    expect(requests[1]!.speed).toBeLessThan(1);
    expect(requests[2]!.speed).toBeGreaterThan(1);
  });

  it('are left to the music otherwise, but for what a Beat says itself', async () => {
    const requests = await asked('{ speed: 0.9 }');
    expect(requests.map(({ mood }) => mood)).toEqual([undefined, undefined, undefined, undefined, 'lively']);
    expect(requests.slice(0, 4).map(({ speed }) => speed)).toEqual([0.9, 0.9, 0.9, 0.9]);
    expect(requests[4]!.speed).toBeCloseTo(0.9 * 1.2 * 1.06);
  });
});
