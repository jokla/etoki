/** The Sound effects, each named by what it means. */
export const SOUND_EFFECTS = ['pop', 'switch', 'success', 'error', 'tick', 'transition', 'shutter', 'latch', 'servo', 'typing', 'delete', 'ring'] as const;
export type SoundEffectName = (typeof SOUND_EFFECTS)[number];

/** The Cue target that means a Sound effect, as in `{sound success}`, when its action is the name of one. */
export const SOUND_TARGET = 'sound';

/** What a Chapter or a Beat can feel like: which section of a Score it gets. */
export const MOODS = ['calm', 'curious', 'tense', 'bright', 'lively', 'resolve'] as const;
export type Mood = (typeof MOODS)[number];

/** How much the Bed makes of a Beat that answers what was asked before it. */
export const REVEALS = ['small', 'medium', 'big'] as const;
export type RevealSize = (typeof REVEALS)[number];
