/** Chance that is the same every time, so frames repeat exactly. */

/** FNV-1a: a whole number from a text. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Numbers 0..1 that look random and depend only on `key` (mulberry32). */
export function chance(key: string): () => number {
  let a = seedOf(key);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bell-curved around 0, hardly ever beyond 1. */
export const bell = (random: () => number) => (random() + random() + random() + random() - 2) * 0.87;
