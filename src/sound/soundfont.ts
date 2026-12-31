/** Plays General MIDI programs from a sound bank with SpessaSynth. */
import { BasicMIDI, SoundBankLoader, SpessaSynthProcessor, SpessaSynthSequencer } from 'spessasynth_core';
import { RATE, silence, type Stereo } from './dsp.ts';

const BLOCK = 128;
// A Buffer may be a part of a larger one, and its `slice` does not copy.
const own = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;

/** `length` samples of a MIDI file, played with `bank`. */
export async function playMidi(midi: Uint8Array, bank: Uint8Array, length: number): Promise<Stereo> {
  const synth = new SpessaSynthProcessor(RATE, { eventsEnabled: false });
  await synth.ready;
  synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(own(bank)), 'main');
  const sequencer = new SpessaSynthSequencer(synth);
  // Otherwise it would begin with the first note, wherever that is.
  sequencer.skipToFirstNoteOn = false;
  sequencer.loopCount = 0;
  sequencer.loadNewSongList([BasicMIDI.fromArrayBuffer(own(midi))]);
  sequencer.play();
  const out = silence(length);
  for (let at = 0; at < length; at += BLOCK) {
    sequencer.processTick();
    synth.process(out[0], out[1], at, Math.min(BLOCK, length - at));
  }
  return out;
}
