/** What a project's sound is made from, as files for the Director and for anyone who wants the notes. */
import type { ProjectSound } from './project.ts';
import { midiTracks, writeMidi } from './midi.ts';
import { SOUND_EFFECTS } from './names.ts';
import { beatsPerBar } from './score.ts';

export function soundFiles({ bed, effects, engine }: ProjectSound): Map<string, string | Uint8Array> {
  const files = new Map<string, string | Uint8Array>();
  const plan = {
    ...(bed !== undefined ? { bed: { score: bed.score?.name ?? bed.shown, ...(bed.score !== undefined ? { bpm: bed.score.bpm, key: bed.score.key, transposedBy: bed.transpose } : {}), ...bed.plan } } : {}),
    effects: { engine, placed: effects },
  };
  files.set('sound/audio-plan.json', `${JSON.stringify(plan, null, 2)}\n`);
  if (bed?.score !== undefined) files.set('sound/bed.mid', writeMidi(bed.score.bpm, beatsPerBar(bed.score.meter), midiTracks(bed.score.instruments), bed.composition!));
  if (effects.length > 0) {
    // One note for each, from middle C up in the order of SOUND_EFFECTS.
    const notes = effects.map(({ effect, time }) => ({ instrument: 'effects', pitch: 60 + SOUND_EFFECTS.indexOf(effect), velocity: 80, start: time, end: time + 0.1 }));
    files.set('sound/effects.mid', writeMidi(120, 4, [{ id: 'effects', channel: 0, program: 0 }], { notes, controls: [] }));
  }
  return files;
}
