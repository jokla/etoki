import { describe, expect, it } from 'vitest';
import { CueSyntaxError, parseNarration } from '../src/script/cues.ts';

describe('parseNarration', () => {
  it('removes Cues from the spoken words and anchors each Cue to the next word', () => {
    const { words, cues } = parseNarration('Frames go to the {detector pulse} detector, fast.');
    expect(words).toEqual(['Frames', 'go', 'to', 'the', 'detector,', 'fast.']);
    expect(cues).toEqual([{ target: 'detector', action: 'pulse', args: [], offset: 0, wordIndex: 4, raw: '{detector pulse}' }]);
  });

  it('reads arguments and a trailing offset', () => {
    const { cues } = parseNarration('{schedule play 0ms..16.7ms +0.3s} Now.');
    expect(cues[0]).toMatchObject({ target: 'schedule', action: 'play', args: ['0ms..16.7ms'], offset: 0.3, wordIndex: 0 });
  });

  it('accepts a qualified instance.element target', () => {
    expect(parseNarration('{diagram.gpu highlight} GPU').cues[0]).toMatchObject({ target: 'diagram.gpu', action: 'highlight' });
  });

  it('accepts negative millisecond offsets', () => {
    expect(parseNarration('{a pulse -200ms} go').cues[0]!.offset).toBe(-0.2);
  });

  it('anchors a Cue at the end of the narration when no word follows', () => {
    const { words, cues } = parseNarration('All done. {latency reveal}');
    expect(cues[0]!.wordIndex).toBe(words.length);
  });

  it('treats a Cue glued to a word as a word boundary', () => {
    expect(parseNarration('the{gpu highlight}GPU').words).toEqual(['the', 'GPU']);
  });

  it.each([
    ['an unclosed Cue', 'the {gpu highlight GPU', /never closed/],
    ['a stray closing brace', 'the gpu} GPU', /no matching "\{"/],
    ['a Cue without an action', 'the {gpu} GPU', /needs a target and an action/],
    ['a target with two dots', 'the {diagram.gpu.extra highlight} GPU', /at most one dot.*instance\.element/],
    ['an unreadable target', 'the {GPU highlight} GPU', /readable id/],
    ['an offset that is not last', 'the {gpu highlight +1s big} GPU', /must come last/],
  ])('rejects %s with a fixable message', (_name, text, message) => {
    expect(() => parseNarration(text)).toThrow(CueSyntaxError);
    expect(() => parseNarration(text)).toThrow(message);
  });
});
