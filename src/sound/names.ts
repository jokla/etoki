/** The Sound effects, each named by what it means. */
export const SOUND_EFFECTS = ['pop', 'switch', 'success', 'error', 'tick', 'transition', 'shutter', 'latch', 'servo', 'typing', 'delete', 'ring'] as const;
export type SoundEffectName = (typeof SOUND_EFFECTS)[number];

/** The Cue target that means a Sound effect, as in `{sound success}`, when its action is the name of one. */
export const SOUND_TARGET = 'sound';

/** What a Chapter can feel like: which section of a Score it gets. */
export const MOODS = ['calm', 'curious', 'tense', 'bright', 'resolve'] as const;
export type Mood = (typeof MOODS)[number];
