/**
 * Pronunciations: matching a Beat's words against `voice.pronounce`, and the speech items
 * HeadTTS is given for them. Matching is case-sensitive and ignores punctuation attached
 * to the word, which stays in the caption.
 *
 * HeadTTS looks every word up in the CMU dictionary, which has each as it is said alone: "it" and "of" are as strong there as a
 * noun. Kokoro says what it is given, and learned from text in which such small words have no stress. So they are given to it
 * that way here.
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

/** Said without stress wherever they stand. */
const WEAK: Readonly<Record<string, string>> = {
  it: 'ɪt', its: 'ɪts', "it's": 'ɪts', he: 'hi', she: 'ʃi', we: 'wi', they: 'ðA', you: 'ju', me: 'mi', him: 'hɪm', them: 'ðɛm', us: 'ʌs', i: 'ˌI', "i'm": 'ˌIm', "i'll": 'ˌIl', "i've": 'ˌIv',
  my: 'mI', your: 'jʊɹ', his: 'hɪz', their: 'ðɛɹ', an: 'ən',
};
/** Said without stress before another word, and with it where a phrase ends: "what is it for?", "yes, you can". */
const WEAK_BEFORE: Readonly<Record<string, string>> = {
  of: 'ʌv', for: 'fɔɹ', from: 'fɹʌm', at: 'æt', as: 'æz', in: 'ɪn', on: 'ɑn', by: 'bI', with: 'wɪð', than: 'ðæn', and: 'ænd', or: 'ɔɹ', but: 'bʌt', if: 'ɪf',
  is: 'ɪz', are: 'ɑɹ', was: 'wʌz', were: 'wɜɹ', be: 'bi', been: 'bɪn', am: 'æm', can: 'kæn', could: 'kʊd', would: 'wʊd', should: 'ʃʊd', will: 'wɪl', has: 'hæz', have: 'hæv', had: 'hæd', do: 'du', does: 'dʌz',
};
/** The dictionary's first way of saying these ends in "dee", of Thursday only in "Thursday's". */
const DAYS: Readonly<Record<string, string>> = { monday: 'mˈʌndˌA', tuesday: 'tˈuzdˌA', wednesday: 'wˈɛnzdˌA', thursday: 'θˈɜɹzdˌA', friday: 'fɹˈIdˌA', saturday: 'sˈætɜɹdˌA' };

/** How a day of the week is said, also as "Mondays" or "Monday's"; undefined for any other word. */
function dayForm(word: string): string | undefined {
  const [, day, more] = /^(\p{L}+?day)(['’]?s)?$/iu.exec(bareWord(word).core) ?? [];
  const said = day === undefined ? undefined : DAYS[day.toLowerCase()];
  return said === undefined ? undefined : `${said}${more === undefined ? '' : 'z'}`;
}

/** A word that begins with a vowel as it is said, as far as its letters tell. */
const beginsWithVowel = (word: string) => /^([aeiou]|hour|honest)/i.test(word) && !/^(one|once|eu|uni(?!n)|us(e|u))/i.test(word);

/** How a small word is said before `next`, or undefined for any other word. "IT" and "US" in capitals are not small words. */
function weakForm(word: string, next: string | undefined): string | undefined {
  const { core, trail } = bareWord(word);
  const small = core.toLowerCase().replace('’', "'");
  if (core.length > 1 && core === core.toUpperCase()) return undefined;
  if (Object.hasOwn(WEAK, small)) return WEAK[small];
  if (next === undefined || trail !== '') return undefined;
  const vowel = beginsWithVowel(bareWord(next).core);
  if (small === 'the') return vowel ? 'ði' : 'ðə';
  if (small === 'to') return vowel ? 'tʊ' : 'tə';
  return Object.hasOwn(WEAK_BEFORE, small) ? WEAK_BEFORE[small] : undefined;
}

/** One HeadTTS input item; `subtitles` is the word as written, so it counts as one word. */
export type SpeechItem = { type: 'text' | 'speech' | 'phonetic'; value: string; subtitles: string };

/** So many letters are spoken in one go, if sentences allow: with more the voice hurries, and a short sentence by itself falls out of its tone. */
const IN_ONE_GO = 260;

/**
 * HeadTTS input for a Beat: one item per word, each captioned as the written word, in groups of whole sentences that are spoken in
 * one go. The space is before each word, not after it: HeadTTS would end a sentence there by itself.
 */
export function speechItems(words: readonly string[], pronounce: Readonly<Record<string, string>> = {}): SpeechItem[][] {
  const groups: SpeechItem[][] = [];
  let sentence: SpeechItem[] = [];
  let length = 0;
  const lengthOf = (items: readonly SpeechItem[]) => items.reduce((sum, { subtitles }) => sum + subtitles.length, 0);
  words.forEach((word, i) => {
    const { core, trail } = bareWord(word);
    const space = sentence.length > 0 ? ' ' : '';
    const said = Object.hasOwn(pronounce, core) ? pronounce[core]!.trim() : undefined;
    const own = said === undefined ? (weakForm(word, words[i + 1]) ?? dayForm(word)) : undefined;
    const phonemes = own ?? (said !== undefined && said.length > 2 && said.startsWith('/') && said.endsWith('/') ? said.slice(1, -1).trim() : undefined);
    // The punctuation after the word stays, so the voice still pauses where the text does.
    if (phonemes !== undefined) sentence.push({ type: 'phonetic', value: space + phonemes + trail, subtitles: space + word });
    else if (said !== undefined) sentence.push({ type: 'speech', value: space + said + trail, subtitles: space + word });
    // As text, so that numbers are read out.
    else sentence.push({ type: 'text', value: space + word, subtitles: space + word });
    if (i < words.length - 1 && !/[.!?]["'”’)]*$/.test(word)) return;
    const more = lengthOf(sentence);
    if (groups.length > 0 && length + more <= IN_ONE_GO) {
      const first = sentence[0]!;
      sentence[0] = { ...first, value: ` ${first.value}`, subtitles: ` ${first.subtitles}` };
      groups.at(-1)!.push(...sentence);
      length += more;
    } else {
      groups.push(sentence);
      length = more;
    }
    sentence = [];
  });
  return groups;
}
