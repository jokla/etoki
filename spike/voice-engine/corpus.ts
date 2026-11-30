/**
 * The narration both engines speak: every Beat of the month-one example Script (Cues
 * stripped with Etoki's own parser, so the words are exactly the ones Cues attach to),
 * plus a few lines with digits, units and abbreviations that stress word mapping.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { parseNarration } from '../../src/script/cues.ts';

export interface Line {
  id: string;
  /** Etoki words: whitespace-separated, punctuation attached, as Cues count them. */
  words: string[];
}

const EXTRA: Line[] = [
  { id: 'digits', words: 'The GPU runs three models at 60 fps, with 16.7 ms between frames.'.split(' ') },
  { id: 'abbreviations', words: 'Deploy v2.1 of the API with kubectl, then check the CI logs.'.split(' ') },
  { id: 'names', words: 'Mediabunny encodes the MP4 while Playwright drives Chromium headless.'.split(' ') },
  { id: 'question', words: "Why doesn't the tracker run on frame four? Because it would miss its deadline.".split(' ') },
];

export function loadCorpus(root: string): Line[] {
  const script = parse(readFileSync(join(root, 'examples/frame-scheduling/scripts/frame-scheduling.yaml'), 'utf8'));
  const beats: Line[] = [];
  for (const chapter of script.chapters) {
    for (const beat of chapter.beats) {
      beats.push({ id: beat.id, words: parseNarration(beat.say).words });
    }
  }
  return [...beats, ...EXTRA];
}
