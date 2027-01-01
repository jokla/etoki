/** Makes a Bed's sound: every instrument by itself, brought to its level, then all of them in one room. */
import type { BasicSoundBank } from 'spessasynth_core';
import { analogVoiceOf, isKit, isMidi, sampled } from './instruments.ts';
import { playAnalog } from './analog.ts';
import type { Composition } from './compose.ts';
import { butterworth, convolve, filter, mixInto, narrow, random, RATE, samplesIn, setLoudness, silence, type Stereo } from './dsp.ts';
import { recordingFiles, type Library } from './library.ts';
import { midiTracks, writeMidi } from './midi.ts';
import { decodeRecording } from './recording.ts';
import { playSampled, type Decoded } from './sampler.ts';
import { beatsPerBar, roomOf, type Room, type Score } from './score.ts';

/** `seconds` of a Bed in its room, before it is set under a voice. */
export async function playBed(score: Score, composition: Composition, library: Library, seconds: number): Promise<Stereo> {
  const length = samplesIn(seconds);
  const sum = silence(length);
  const decoded: Decoded = new Map();
  const tracks = midiTracks(score.instruments);
  for (const [i, instrument] of score.instruments.entries()) {
    const notes = composition.notes.filter((n) => n.instrument === instrument.id);
    if (notes.length === 0) continue;
    const controls = composition.controls.filter((c) => c.instrument === instrument.id);
    const { sound, pan, touch, level, lowpass, width } = instrument;
    const analog = analogVoiceOf(sound);
    let stem: Stereo;
    if (analog !== undefined) stem = playAnalog(analog, notes, { length, pan, touch });
    else if (isMidi(sound)) stem = await playMidiTrack(writeMidi(score.bpm, beatsPerBar(score.meter), [tracks[i]!], { notes, controls }), library, length);
    else stem = playSampled(sampled(sound)!, notes, controls, { library, decoded, length, pan: isKit(sound) ? 0 : pan, touch });
    setLoudness(stem, level);
    if (lowpass !== undefined) for (const side of stem) filter(side, butterworth('low', 2, lowpass));
    if (width < 1) narrow(stem, width);
    mixInto(sum, stem);
  }
  return inRoom(sum, roomOf(score));
}

/** The General MIDI bank of each library, read once for all the instruments and Beds that play from it. */
const banks = new WeakMap<Library, BasicSoundBank>();

async function playMidiTrack(midi: Uint8Array, library: Library, length: number): Promise<Stereo> {
  // Loaded only for a Score that needs it.
  const { playMidi, readBank } = await import('./soundfont.ts');
  const bank = banks.get(library) ?? readBank(library.read(recordingFiles('midi')[0]!));
  banks.set(library, bank);
  return playMidi(midi, bank, length);
}

/** A room as noise that dies away: dense, without colour, and the same every time. */
function echoOf({ seconds, lowpass }: NonNullable<Room>): Stereo {
  const next = random(42);
  const early = samplesIn(0.016);
  const count = samplesIn(seconds * 1.4);
  const sections = butterworth('low', 2, lowpass);
  let energy = 0;
  const sides = [0, 1].map(() => {
    const noise = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      // Noise with a normal distribution, by Box and Muller.
      noise[i] = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) * Math.exp((-6.91 * i) / RATE / seconds);
    }
    filter(noise, sections);
    for (const x of noise) energy += x * x;
    return noise;
  });
  return sides.map((noise) => {
    const side = new Float32Array(early + count);
    for (let i = 0; i < count; i++) side[early + i] = noise[i]! / Math.sqrt(energy);
    return side;
  }) as [Float32Array, Float32Array];
}

function inRoom(sound: Stereo, room: Room): Stereo {
  if (room === undefined) return sound;
  const echo = convolve(sound, echoOf(room));
  const out = silence(sound[0].length);
  mixInto(out, sound, 0, 1 - room.wet * 0.35);
  mixInto(out, echo, 0, room.wet);
  return out;
}

/** Finished music as a Bed: `seconds` of it, from its beginning again when it is shorter, one end fading into the other. */
export function repeatMusic(music: Stereo, seconds: number): Stereo {
  const length = samplesIn(seconds);
  const out = silence(length);
  const cross = Math.min(samplesIn(2), Math.floor(music[0].length / 4));
  const share = (samples: number) => (cross === 0 ? 1 : samples / cross);
  for (let at = 0; at < length; at += music[0].length - cross) {
    music.forEach((side, s) => {
      for (let i = 0; i < side.length && at + i < length; i++) {
        const [before, after] = [at === 0 ? 1 : share(i), share(side.length - i)];
        out[s]![at + i]! += side[i]! * Math.sin((Math.min(1, before, after) * Math.PI) / 2);
      }
    });
  }
  return out;
}
