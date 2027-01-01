/** Where every sound that Etoki ships or downloads is from, for the notices (scripts/notices.mjs) and nothing else. */
import { COLLECTIONS } from './library.ts';
import type { SoundEffectName } from './names.ts';

export interface SoundSource {
  title: string;
  by: string;
  home: string;
  licence: string;
  /** The file in `licences/` that has its text. */
  text: string;
}

const CC0 = { licence: 'CC0-1.0', text: 'CC0-1.0.txt' };
const EARSHOT = { by: 'Leon Lin', home: 'https://github.com/Leonxlnx/earshot', licence: 'CC0-1.0 (the sound), MIT (the code that made it)', text: 'earshot.txt' };

/** The recorded Sound effects in the package. Trimmed and brought to one loudness. */
const EFFECT_SOURCES: Readonly<Record<Exclude<SoundEffectName, 'error'>, SoundSource>> = {
  pop: { title: 'Freesound 669918', by: 'el_boss', home: 'https://freesound.org/people/el_boss/sounds/669918/', ...CC0 },
  switch: { title: 'Claves and cross stick, Versilian Community Sample Library', by: COLLECTIONS.vcsl.by, home: COLLECTIONS.vcsl.home, ...CC0 },
  success: { title: 'Freesound 878602', by: 'Qvantor', home: 'https://freesound.org/people/Qvantor/sounds/878602/', ...CC0 },
  tick: { title: 'Claves, Versilian Community Sample Library', by: COLLECTIONS.vcsl.by, home: COLLECTIONS.vcsl.home, ...CC0 },
  transition: { title: 'Earshot, paper', ...EARSHOT },
  shutter: { title: 'Earshot, shutter', ...EARSHOT },
  latch: { title: 'Earshot, metal latch', ...EARSHOT },
  servo: { title: 'Earshot, servo', ...EARSHOT },
  typing: { title: 'Freesound 561102', by: 'Sorinious_Genious', home: 'https://freesound.org/people/Sorinious_Genious/sounds/561102/', ...CC0 },
  delete: { title: 'Freesound 713220', by: 'franzzle', home: 'https://freesound.org/people/franzzle/sounds/713220/', ...CC0 },
  ring: { title: 'Freesound 164690', by: 'deleted_user_2104797', home: 'https://freesound.org/people/deleted_user_2104797/sounds/164690/', ...CC0 },
};

export const SHIPPED: readonly (SoundSource & { file: string })[] = Object.entries(EFFECT_SOURCES).map(([name, source]) => ({ file: `effects/${name}.wav`, ...source }));

export const DOWNLOADED: readonly SoundSource[] = Object.values(COLLECTIONS).map(({ title, by, home, licence }) => ({ title, by, home, licence, text: licence === 'MIT' ? 'musescore.txt' : 'CC0-1.0.txt' }));
