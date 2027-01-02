# Composing a Bed

Read this before you choose or write a **Score** (`music/<name>.yaml`), the music of a project's **Bed**. You cannot hear it: a check can find what is wrong with notes and levels, never whether it is good music. The author decides that by listening.

## A starter Score, or one of its own

When a Plugin of the project brings a Score (`npx etoki notes .` lists it), such as `acme/morning`, propose that one first: it is the company's. Otherwise take a starter, unless the author asks for something else. An explainer wants music that is happy and light, and stays behind the voice: `acoustic-jazz` first, or one of the three after it in this table. Propose one by who will watch, with its download, in one sentence:

| Starter | Sounds like | Good for | Download, once |
| --- | --- | --- | --- |
| `acoustic-jazz` | bass, brushes, piano and vibraphone, F major, 116 BPM, swung | nearly everything; propose this one | 175 MB |
| `sunny-trio` | a light bossa: piano, bass, brushes, a little vibraphone and nylon guitar, G major, 104 BPM | how-to, friendly introductions | 175 MB |
| `warm-groove` | electric piano, bass, soft drums and a clean guitar, Eb major, 92 BPM | software, longer explanations; the smallest download with real instruments | 40 MB |
| `tiny-planets` | playful wonder: marimba, plucked strings, soft synthesizer bass and bells, C major, 112 BPM | science, how something works, 3D | 142 MB |
| `cinematic-orchestral` | an orchestra with a little magic, G major, 84 BPM | big pictures, 3D reveals | 231 MB |
| `minimal-piano` | a warm upright piano, alone, D major, 90 BPM | a quiet, personal story; more a soundtrack than an explainer's music | 73 MB |
| `analog-synth-pulse` | 1980s synthesizers, A minor to C major, 108 BPM | night-time drama; more a soundtrack than an explainer's music | none |

Each of them has its own section for every mood. Write a Score when the author wants another genre, or a theme of the project's own. `npx etoki schema score` prints the whole format.

**Only original music.** Never write down, from memory or from a source, a melody, hook, leitmotif or recognisable chord-and-melody signature of an existing film, series, game or song, however short, also when the author asks for it. Take the instruments, metre, tempo and harmony of the genre they mean and write your own line. Say so when you do.

## What goes where

- `etoki.yaml` turns sound on (`sound:`). It belongs to the author, so propose the lines.
- The Script says what a Chapter feels like: `music: { mood: curious }`. Give every Chapter one. The same on a **Beat** changes the mood there, until the next one that has its own or the Chapter's end: where the story turns back after that Beat, give the next Beat a mood too. Direct it as you would a film: the music should tell the same story with the picture switched off.

| Mood | For |
| --- | --- |
| `calm` | how things are; an explanation that needs room |
| `curious` | a question, something odd, a first look inside |
| `tense` | it goes wrong, and nobody knows why yet |
| `bright` | the answer, the idea, things that work |
| `lively` | the whole band: a success to celebrate. Seldom, and where little is said |
| `resolve` | home again: nearly always the last Chapter |

  Change it where the story turns, not in every Beat: under about 8 s a mood has no time to be heard. Two Chapters in a row may share one.
- The Score has a section for each mood you use. It knows nothing of the Script, so it fits the next one too. `music: { section: <name> }` asks for one by name.
- **A reveal** is `music: { reveal: small }` on a Beat that answers what the Beat before it asked. The Bed leads up to its first word, and the new part begins exactly there. Choose by how much it matters, unless the author says which:
  - `small`: the instruments leave one by one, until bass and drums are alone. An answer along the way.
  - `medium`: everybody stops on one chord, which rings until the word. An answer that a Chapter has waited for.
  - `big`: the music grows for two bars. The turn of the whole story: once in an explainer.

  Only between Beats that belong together, a question and its answer or a problem and its cause. Where a new subject begins, change the mood and nothing else. Give the Beat before it a `hold` of 2 to 4 s, or the voice covers what leads up to it, and a brighter mood to the Beat itself.
- `music: { density: sparse }` lets part of the band rest from the Beat's first word on, in any mood: where a lot is said, or where Sound effects are to be heard well. Etoki does it by itself on a Beat with very dense narration.
- `music: { density: silent }` on a Beat takes the Bed away under it, for something grave, or for a logo with a sound of its own. On the first Beat, the Bed begins with its first bar after it.

With `voice.moods: true` in `etoki.yaml` the voice follows the same moods: propose it with the music. `voice: { mood: calm }` or `voice: { speed: 1.1 }` on a Beat changes that Beat alone.

You need not write an ending, stop notes before a silence, or fit the length: Etoki winds the music down by itself, lands the last chord 0.25 s after the last word and lets it ring. Give the last Chapter `resolve`, and at least 10 s.

## A whole Score

```yaml
etoki-score: 1
name: harbour-waltz
description: A small waltz for accordion, piano and bass. Wistful, then at ease.
bpm: 104
meter: 3/4
key: E minor
reverb: { seconds: 1.1, lowpass: 3400, wet: 0.16 }

instruments:
  - { id: bass, sound: double-bass, role: bass, level: -23 }
  - { id: piano, sound: piano, role: chords, level: -26, pan: -0.1, thinOnDenseBeat: true, pedal: true }
  - { id: accordion, sound: midi, program: 21, role: lead, level: -28, pan: 0.15, lowpass: 3000, width: 0.7, thinOnDenseBeat: rest, expression: arch }

sections:
  quay:
    moods: [calm, curious]
    bars: 8
    chords: [Em, C, G, D, Em, C, Am7, B7]
    tracks:
      bass: { velocity: 62, motif: ["E2:3", "C2:3", "G2:3", "D2:3", "E2:3", "C2:3", "A1:3", "B1:3"] }
      piano: { pattern: broken-arp, octave: 3, velocity: 54 }
  open-water:
    moods: [bright, tense]
    bars: 8
    chords: [G, D, Em, C, G, D, Am7, D]
    tracks:
      bass: { velocity: 66, motif: ["G2:3", "D2:3", "E2:3", "C2:3", "G2:3", "D2:3", "A1:3", "D2:3"] }
      piano: { pattern: broken-arp, octave: 3, velocity: 60, dynamicsRamp: crescendo }
      accordion:
        velocity: 60
        motif: ["B4:2", "A4:1", "F#4:3", "G4:1", "A4:1", "B4:1", ".:3", "D5@66:2", "B4:1", "A4:3", "C5:1", "B4:1", "A4:1", ".:3"]
  home:
    moods: [resolve]
    bars: 4
    chords: [G, Em, C, D]
    tracks:
      bass: { velocity: 58, motif: ["G2:3", "E2:3", "C2:3", "D2:3"] }
      piano: { pattern: broken-arp, octave: 3, velocity: 52 }
      accordion: { velocity: 54, motif: ["B4:2", "A4:1", "G4:3", "E4:2", "G4:1", "F#4:3"] }

cadence:
  chords: [C, D, G]
  beats: 3
  decaySeconds: 3.5
```

- **A motif** is a list of `"PITCH@VELOCITY:BEATS"`: `"D4@50:2"`, without a velocity `"D4:2"` (the track's), `".:1"` a rest, `"D3+A3@44:1"` two notes at once, `"kick@60:0.5"` a drum. It has to last as many beats as the section. C4 is middle C.
- **A pattern** plays the section's chords for you: `sustained-chords`, `piano-ballad`, `broken-arp`, `root-fifth`, `walking-bass`, `comp-syncopated`, `harp-sweep`, and more in the schema.
- **`level`** sets an instrument against the others, in LUFS; `loudness` the whole Bed against the voice (−26 by default, the voice is at −16). Velocity is for expression, not for loudness.

## Instruments

- **Recorded, the best there are:** `piano`, `jazz-piano`, `cellos`, `strings`, `flute`, `horn`, `harp`, `vibraphone`, `double-bass`, `jazz-drums`.
- **Calculated, no download:** `analog-bass`, `analog-arp`, `analog-pad`, `analog-bell`.
- **General MIDI** (`sound: midi` with a `program`, and `midi-drums`), 40 MB: good are 4 (electric piano), 8 (celesta), 12 (marimba), 21 (accordion), 24 (nylon guitar), 26 (jazz guitar), 45 (pizzicato), 47 (timpani). Leave out as leads or pads what sounds dated: solo strings (40, 42), strings and brass (48, 49, 60, 61: take the recorded ones), voices (52, 53), saxophones (64 to 67), distorted guitar (29, 30), and 120 to 127.

## Writing under a voice

1. **Two to five instruments**, each with one job. More is not fuller, only less clear.
2. **Leave the voice its place.** It lives between 200 Hz and 4 kHz. Bass from E1 to C3 in single notes, chords around octave 3 with `voicing: open`, velocities of 50 to 68. Give bright instruments a `lowpass` of about 3200.
3. **A melody rests half the time**, so that it speaks between sentences. Set `thinOnDenseBeat: true` on it, or `rest`.
4. **Low notes far apart:** a fifth or more below C2, a fourth below C3, more than a whole tone below E3.
5. **Let the moods differ, boldly**, for a small difference is not heard under a voice. Change who plays, how many notes there are and the kind of chords, not only the velocity: `calm` is one or two instruments and long notes, `tense` is minor over a low note that repeats, without a tune, `bright` has the tune, and `lively` has everybody. Without a section for `lively`, `bright` is played. Bring the first idea back in `resolve`, and let `cadence.tracks` go on moving as the bars before them, each chord with fewer notes and two beats long: one long chord after a groove sounds as if the band had stopped.
6. **Vary it:** chords that move over 4 or 8 bars, `dynamicsRamp`, different velocities in a motif. A bar that repeats is heard after ten seconds.
7. **Percussion alone** has `key: none` and no `chords`: a low `kick`, `rim` or `woodblock` in the middle, a soft `shaker` or `ride` on top. No loud snare or fast hi-hat, which hide s and t.

## Sound effects

Etoki places none itself: with `sound.effects` in `etoki.yaml` you hear only what the Script asks for, with `{sound <name>}`. You decide which, and the author has the last word: when they like many, write many.

Unless they say so, use few, on what the story turns on. Ask of each: would a viewer who is not looking miss something? Good places:

- An outcome: a check passes, an answer arrives (`success`), something fails or breaks (`error`).
- What makes that sound in life: a picture is taken (`shutter`), a button is pressed or a light goes on (`switch`), somebody types (`typing 2s`), a phone rings (`ring`), something is thrown away (`delete`).
- A count or a row of steps that is the point of the sentence (`tick`), one for each step.

Not for everything that appears or moves, nor for a 3D Model that opens and closes.

**Whose sounds.** `npx etoki notes .` lists what this project can name: Etoki's own, the project's (`sounds/<name>.wav`, `{sound <name>}`) and those of its Plugins (`{sound acme/chime}`). Take a brand's sound where its notes say so. When `etoki.yaml` has `effects.replace`, go on writing `{sound success}`: it is heard as the project's.

When the author gives you a sound file, copy it into `sounds/` with a name for what it means, and add a row to `SOURCES.md`. Ask whether they may share it, because it will be inside every video. Never take a sound from the internet or from a film, show or game on your own. If something is missing, say so and ask for a file. Applause, a cheer, a wow, a sad horn and other fun sounds are in Etoki's fun Plugin (`etoki-plugin-fun`): offer it when the author wants some.

**Always together with its picture.** Write it next to the Cue that shows the event, with the same offset: `{film appear +0.4s} {sound success +0.4s}`. It then begins on that very moment, also under the voice, which is fine. If one should stand alone in a pause of the voice, move both there, never only the sound.

**Heard well.** The Bed goes down by itself under every Sound effect. For one that matters, leave a short pause in the voice too, and put picture and sound there.

**How long.** A long sound, such as rain or an applause, plays to its end, also over the next Beat. Say how much of it you want, `{sound rain 4s}`, and it dies away by then: usually as long as what is seen, or 2 to 4 s. It cannot be longer than its recording.

## Footage that has sound

A video is silent unless its instance asks for its sound. When one that you show has sound, ask the author once which they want:

- **Silent:** the default, and right for most screen recordings.
- **Together with the voice and the Bed:** `sound: true`. Good for a click, a motor or a room. It is quiet under the voice, and the Bed goes down by itself while it plays.
- **Alone:** `sound: alone`, for a video in which somebody speaks or music plays, since two kinds of music at once clash. The Bed fades out before it and comes back after, and the video has its full level. Nobody may speak meanwhile: write its play Cue after the last word of a Beat, with a `hold` as long as it plays, `say: "Listen to this. {clip play}", hold: 6s`.

## The loop

1. `npx etoki check --sound scripts/<name>.yaml`. It makes the sound and measures it. Fix every problem, and each suggestion or say why not:

| It says | Do this |
| --- | --- |
| notes it cannot play | move the track by an octave, or take another instrument |
| low notes that rumble | `voicing: open`, `octave: 3`, or a bass in single notes |
| loud notes cover the voice | velocity 60 to 74, more rests, or an octave lower |
| the voice is only … dB above the Bed | a lower `level` or a `lowpass` for the brightest instrument, then `loudness: -28` |
| every note is equally loud | velocities in the motif, or `dynamicsRamp` |
| notes a semitone apart | give the melody a note of the bar's chord on beats 1 and 3 |
| stays on one note, or jumps at random | four to six notes of the key, mostly by step, with one or two leaps |
| hardly played by a tablet | something in octave 3 or 4 |
| cancels out on one speaker | `width: 0.7` or less for the widest instrument |

2. `npx etoki render scripts/<name>.yaml --only timeline`, then read `out/<name>/sound/audio-plan.json`. `bed.moods` says from when to when each mood holds (neighbours of the same mood are one): every mood you wrote is there, for 8 s or more, since one under about four beats is never played, and the last is the one you want at the end. Look in the Score that it has a section for each of them. `check --sound` does not notice a mood that is never heard.
3. `npx etoki render scripts/<name>.yaml --only video`, and ask the author to listen, once on headphones and once on the device their viewers use: is every word clear, is the ending right, does each Sound effect fit what is seen?
4. Change what they name, and only that.
