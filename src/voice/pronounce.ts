/**
 * Pronunciations: matching a Beat's words against `voice.pronounce`, and the speech items
 * HeadTTS is given for them. Matching is case-sensitive and ignores punctuation attached
 * to the word, which stays in the caption.
 */

/** The word without punctuation attached to either end (`MP4,` is `MP4`). */
export function bareWord(word: string): { lead: string; core: string; trail: string } {
  const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(word)!;
  return { lead: m[1]!, core: m[2]!, trail: m[3]! };
}

/** The entries of `pronounce` that `words` use, in word order; undefined when none. */
export function pronunciationsUsed(words: readonly string[], pronounce: Readonly<Record<string, string>>): Record<string, string> | undefined {
  const used: Record<string, string> = {};
  for (const word of words) {
    const { core } = bareWord(word);
    if (Object.hasOwn(pronounce, core)) used[core] = pronounce[core]!;
  }
  return Object.keys(used).length > 0 ? used : undefined;
}

/** One HeadTTS input item; `subtitles` is the word as written, so it counts as one word. */
export type SpeechItem = { type: 'speech' | 'phonetic'; value: string; subtitles: string };

/**
 * HeadTTS input for a Beat: one item per word, each captioned as the written word.
 * Undefined when no word is pronounced, so the engine is given the plain text.
 */
export function speechItems(words: readonly string[], pronounce: Readonly<Record<string, string>> | undefined): SpeechItem[] | undefined {
  if (pronounce === undefined || Object.keys(pronounce).length === 0) return undefined;
  return words.map((word, i) => {
    const { core, trail } = bareWord(word);
    const said = Object.hasOwn(pronounce, core) ? pronounce[core]!.trim() : undefined;
    const space = i < words.length - 1 ? ' ' : '';
    if (said === undefined) return { type: 'speech', value: word + space, subtitles: word + space };
    const phonemes = said.length > 2 && said.startsWith('/') && said.endsWith('/');
    // The punctuation after the word stays, so the voice still pauses where the text does.
    return { type: phonemes ? 'phonetic' : 'speech', value: (phonemes ? said.slice(1, -1).trim() : said) + trail + space, subtitles: word + space };
  });
}
