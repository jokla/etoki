# Bed music and Sound effects

Spec for [issue 36](https://github.com/jokla/etoki/issues/36). Terms are in [GLOSSARY.md](../../GLOSSARY.md); the reasons that are hard to take back are in [ADR 0018](../adr/0018-a-bed-is-composed-from-a-score.md), [ADR 0019](../adr/0019-where-recorded-sounds-come-from.md) and [ADR 0020](../adr/0020-sounds-found-by-name-in-a-project-or-plugin.md).

The sounds, levels and the first four Scores were chosen by ear before this spec was written, in research that is kept outside this repo. This spec takes them as given. **Decided here** marks what the research left open or what was changed on the way, with the reason.

## What it is for

An explainer with a voice alone sounds bare; one with music that fights the voice is worse than none. A project can ask for a **Bed**, quiet music that makes room for the voice, and for **Sound effects**, short sounds on Cues. Both are off until `etoki.yaml` asks for them, both are made on the user's computer, and the same project always gives the same bytes.

## The rule that comes first

Without `sound` in `etoki.yaml` nothing changes: no frame, no duration, no byte of any output. Hints for the Bed in a Script and sound Cues are read, checked and otherwise ignored.

## Writing it

### `etoki.yaml`

```yaml
sound:
  bed:
    score: acoustic-jazz     # a starter Score, a file of the project such as music/launch.yaml, or a Plugin's: acme/morning
    key: G major             # optional: play the Score in another key of the same mode (default auto: as written)
  effects:
    engine: sfz              # sfz (default): recorded | modal: calculated, no audio files | none
    replace: { success: acme/chime }   # optional: another sound in the place of one of Etoki's
```

`bed.file: assets/music.wav` takes the place of `score` for finished music, or `bed.file: acme/theme` for a Plugin's. `sound: {}` only sets the voice to its loudness.

**Decided here:**

- `sfz` stands for recorded instruments with a table that says which recording plays which note. The tables are Etoki's own code; no `.sfz` file is read.
- There is no engine `procedural`. It and `modal` had the same purpose, an export without audio files, and the set it would name is the paused draft in PR 67, which this work must not build on.
- `bed.file` reads WAV only. Node has no decoder for AAC, and Footage already tells the author how to convert a file.

### In a Script

```yaml
chapters:
  - id: inside
    music: { mood: curious }
    beats:
      - id: question
        say: "So what is in the box?"
        hold: 3s
      - id: answer
        music: { mood: bright, reveal: big }
        say: "A camera {rig appear} {sound latch} and nothing else."
```

- `music.mood`: `calm`, `curious`, `tense`, `bright`, `lively` or `resolve`. The Score plays its first section that has this mood; without one for `lively`, that for `bright`. `music.section` names a section of the Score instead. On a Beat they hold from there to the next Beat that has its own, or the Chapter's end.
- Without a hint the first Chapter is `calm`, the last `resolve`, and those between take turns between `curious` and `bright`.
- `reveal` of a Beat: `small`, `medium` or `big`. The Bed leads up to the Beat's first word ([below](#where-the-story-turns)). With less than 4 s of music before it, `etoki check` says that it does nothing.
- `density` of a Beat: `auto` (default), `sparse` (thin the Bed as for dense narration), `full` (never thin it) or `silent` (no Bed under this Beat). Where the explainer opens with a silent Beat, the Bed begins after it, with its first bar, in the Presentation too.
- `{sound success}` plays a Sound effect on a word. A stage instance or element may still be called `sound`: the Cue means a Sound effect only when its action is the name of one.

**Decided here:** the prototype Scores listed the Chapters of one explainer. Chapter ids belong to a Script and a Score has to fit any, so the hints are in the Script and a Score only knows moods.

### A Score

A YAML file, `music/<name>.yaml`, checked with Zod. Tempo, meter, swing, key, room, instruments, sections and a cadence. The full format is in the Director's [guide to composing](../../.claude/skills/director/composing.md) and in `etoki schema score`. Besides what the prototypes had, a Score says what had only been in their Python mixers:

| Field | Meaning |
| --- | --- |
| `loudness` | How loud the Bed is under the voice, in LUFS (default −26) |
| `instruments[].level` | Loudness of an instrument against the others, in LUFS |
| `instruments[].sound` | What plays it: `piano`, `jazz-piano`, `cellos`, `strings`, `flute`, `horn`, `harp`, `vibraphone`, `double-bass`, `jazz-drums`, `analog-bass`, `analog-arp`, `analog-pad`, `analog-bell`, `midi-drums`, or `midi` with a `program` |
| `instruments[].touch` | How much louder a hard note is than a soft one |
| `instruments[].thinOnDenseBeat: rest` | Silent, not only thinner, on a dense Beat |
| `instruments[].lowpass`, `width` | Takes the brightness, or part of the stereo width, away |
| `reverb` | `dry`, `studio-warm`, `hall-subtle`, or `{ seconds, lowpass, wet }` |
| `cadence.beats` | Beats each chord before the last is held for (default 2) |
| `cadence.tracks` | What an instrument plays instead of the last chords |
| `cadence.flourish` | An instrument and its notes after the last chord lands, `"G4@74+0.14s"` |
| `cadence.bloom` | Lift of the ending, in dB |
| `"C4+E4+G4@60:2"` | Several notes at once in a motif |

`gainDb` is gone: the prototypes ignored it and set levels by loudness.

**Decided here:** a Score writes the pitch that is heard. The collections name some recordings an octave lower (strings, flute, horn, vibraphone) or higher (double bass) than they sound, and the prototypes took those names as pitches. The table of instruments has the true ones, and the starter Scores were rewritten with it, so they sound as approved and a new Score means what it says.

## What is heard

### The plan

`src/sound/plan.ts` turns the timeline into a `BedPlan`, before any sound is made:

- **Speech spans:** words less than 0.65 s apart are one span. **A pause** is a gap of 1.2 s or more.
- **Density of a Beat:** `min(1, wordsPerSecond/4.2 × 0.65 + cuesPerSecond/2.5 × 0.35)`; from 0.72 on it is dense. The band thins out on the Beat's first word.
- **Auto-Cadence:** the Bed winds down and its last chord lands 0.25 s after the last word (after the end of the last Beat in a Script without a voice). The Bed is silent `decaySeconds` later, after a raised-cosine fade of 1.5 s.
- **End hold:** the last Beat is held until 0.4 s after the Bed is silent, if it does not last that long anyway. The timeline itself is made longer, so that the video, the last Chapter's clip, the Presentation and `timeline.json` agree.
- **Sound effects** and where they go.

### Where the story turns

- **A bar begins** where the mood changes, on the first word of a reveal, and where the last Beat begins (`bars.ts`). Between two such moments the bars are played a little faster or slower, by about 3% at most in an ordinary Beat, and the last of them may be shorter. Two turns less than four beats apart are one.
- **A small reveal:** over up to 16 beats the other instruments play fewer notes, offbeats first, and softer, the melody before the chords; for the last five beats bass and drums are alone.
- **A medium one:** four beats before the word everybody strikes one chord, the dominant of what comes with a fourth in the place of its third, and holds it.
- **A big one:** for eight beats the bass repeats the root of that chord, louder each time, and the chords climb. A swung Score keeps its drums for the first four of them, then has the ride on every second beat, and adds a run up to the melody; one with brushes has the ride as well, and any other a swell of the cymbal. With less than eight beats since the last turn, only the end of it is played (`lead.ts`).
- **The way home** (`ending.ts`): everybody knows when the last word is, so nothing stops short. In the six beats before the part called `resolve`, and again in the last six before the closing chords, the instruments play softer and leave out offbeats, drums and melody first. From the last turn of the story to the closing chords there are whole bars, or a half one at the end, at a steady tempo; what is left over goes into the closing chords, which take 4% to 20% longer, and the last one lands where the plan has it. **Decided here:** in the first version the bars before the closing chords were cut off where those began, and it slowed down before them. The author heard a wrong tempo and notes that came twice.
- **Decided here:** the first version took the Bed away for 1.5 s before a Chapter's first word. The author found that abrupt, heard five other ways in two Scores, and chose these three by importance. A roll and a cymbal swell in the jazz Score were like noise. A reveal is on a Beat and not on a Chapter, for it joins a question to its answer, and a Chapter mostly begins something new.

`etoki render` writes `sound/audio-plan.json`, `sound/bed.mid` and `sound/effects.mid` beside `timeline.json`, for the Director and for anyone who wants the notes.

### The Bed

Score → notes → stems (one per instrument) → each stem at its level → low-pass and width → sum → room. Instruments are played by one of three engines, all TypeScript and all in Node:

- **Sampler** (`sampler.ts`): recordings of an upright piano, strings, harp, flute, horn, double bass, vibraphone and jazz drums. The nearest recorded note is shifted to pitch. Two repairs are always made: a recording whose channels are in opposite phase has one flipped (16 of the piano's are), and every recording is brought to one peak, so that loud and soft layers join.
- **Analog voices** (`analog.ts`): four calculated synthesizers.
- **General MIDI** (`soundfont.ts`): `spessasynth_core` with `MuseScore_General.sf3`. **Decided here:** it is bundled into the CLI. It asks npm for the latest version of its decoder, and another version could make other bytes on a user's machine.

### Sound effects

| Name | For | Transposed with the Bed |
| --- | --- | --- |
| `pop` | something appears | no |
| `switch` | a switch or a Version changes | no |
| `success` | a check passes | yes |
| `error` | a check fails | yes |
| `tick` | a counter or a step | no |
| `transition` | the picture or the Chapter changes | no |
| `shutter` | a picture is taken | no |
| `latch` | Parts lock in place | no |
| `servo` | Parts move | no |
| `typing` | somebody writes; lasts 7 s, so give it a [length](#how-long-one-is-heard) | no |
| `delete` | something is thrown away | no |
| `ring` | a phone rings | no |

- Every one is at −21 LUFS while it sounds, with a peak of at most −4.5 dBFS. One shorter than 0.25 s is raised by up to 6 dB, for the ear hears it as quieter than it measures.
- **The Bed goes down by 9 dB** under each, just before it, and comes back in 0.9 s, or stays down when the next follows within 1.5 s. The author could not hear a `switch` over the music without this.
- **In sync:** a sound begins exactly on its Cue, together with what is seen, also under the voice. When it is written beside another Cue for the same moment, it begins as that one really fires: from the first frame for what opens the video with `0s`, and after `{all hide}` once the old picture is gone.
- `tick` and `switch` vary by ±25 cents from one time to the next.
- The engine `modal` calculates `pop`, `switch`, `tick`, `latch`, `success` and `error`. The others are noise, motors and things people do, which it cannot calculate: it leaves them out, and `etoki check` says so where a Script asks for one.
- **Only what the Script asks for** is played, with `{sound …}`. One is for an event that matters to the story, such as a check that passes; what moves, appears or opens is silent.

**Decided here:**

- **None is placed automatically.** The first version did, by what Cues do (`appear` → `pop`, an Assembly that opens → `servo`), at most three in a Beat. It gave `what-is-etoki` 32 in two minutes. The author listened: annoying, adding little, and wrong for a 3D Model that opens and closes. No Cue says whether its event matters, so no rule on Cues can choose; the author or the Director can.
- **Never moved.** The first version shifted a sound by up to 120 ms to find a gap between words. Viewers notice a sound that is about 45 ms early or 125 ms late ([ITU-R BT.1359](https://www.itu.int/rec/R-REC-BT.1359)), and the author preferred one under the voice to one away from its picture. Who wants a sound in a pause of the voice moves the picture there too: `{film appear +0.4s} {sound success +0.4s}`.
- **No limit and no advice on how many.** Some like many. The Director uses few unless the author asks for more. One that the Script writes in a `silent` Beat is played.
- In a minor key `success` and `error` move to the relative major (A minor: C). `success` is a major triad, which clashes with the minor third of its own key.

### How long one is heard

`{sound rain 4s}` plays the first 4 s of it; an offset may follow, `{sound rain 4s +0.2s}`. This works for Etoki's own, a project's and a Plugin's.

- **It dies away** in the last quarter of that time, over a second at most, so that nothing is cut off.
- **Never longer than its recording.** `etoki check` says how long that lasts. Repeating it would let a seam be heard, and an applause that begins twice.
- **At the end of the explainer** the last Beat is held until a sound with a length has been heard for that long. Without a length nothing waits: what would go on dies away before the end. The Bed ends with the last words in both cases.
- **In the Presentation** it goes on from one Beat to the next, as in the video. It goes out within 0.25 s when the presenter pauses, goes back or skips ahead. Continued after a Pause, it goes on from where it was, as the picture does; left from there, it does not.
- With the sound off, a length changes nothing, not even how long the explainer takes.

### Sounds of a project and of Plugins

| Where the file is | In a Script or `etoki.yaml` |
| --- | --- |
| `sounds/door-bell.wav` in the project | `{sound door-bell}` |
| `sounds/chime.wav` in the Plugin `acme` | `{sound acme/chime}` |
| `music/morning.yaml` in the Plugin `acme`, a Score | `bed: { score: acme/morning }` |
| `music/theme.wav` in the Plugin `acme`, finished music | `bed: { file: acme/theme }` |

- **In the place of Etoki's:** `effects.replace` takes the name of any of them and gives it a sound of the project or a Plugin. A project's `sounds/success.wav` does the same without a setting; if there are both, the setting counts.
- **How it is played:** at −21 LUFS while it sounds, with a peak of at most −4.5 dBFS, like Etoki's own. Silence at its start is left out, so that it is heard on its Cue. Otherwise it stays as it is: not in the Bed's key, not varied, not filtered. The engine `modal` plays it too, for that only says how Etoki's own are made.
- **Long ones** play to their end, over the next Beat too, unless the Cue says [how long](#how-long-one-is-heard).
- **Names** are lowercase letters, digits and dashes. A project's sound cannot have the name of a Cue action, such as `pulse`. A file that cannot be used is not a problem until a Script asks for it; then `etoki check` says why, also for an MP3 with the command that converts it.
- `etoki notes` lists the sounds and Scores of the project and its Plugins.
- With sound off, their names are checked and the files are not read.

### The mix

All of it is plain samples at 48 kHz (`src/render/mix.ts`), in this order:

1. The voice at −16 LUFS (ITU-R BS.1770-4, gated).
2. The Bed at its Score's loudness under the voice and 2 dB higher in a pause: down over 0.35 s before the voice returns, up over 1.2 s after it stops. Only under the voice, 3.5 dB less at 2.2 kHz (Q 0.9). Where no voice is heard (a Script without one, or `--no-voice`) nothing makes room, and the Bed is up throughout.
3. Silences and the last fade. Another 6 dB less while Footage plays its own sound. Where that plays [alone](#footage-that-plays-alone), nothing of the Bed.
4. Sound effects, unchanged.
5. Footage, as before.
6. A limiter that holds the true peak (measured at four times the rate) under −1 dBTP: it looks 5 ms ahead and lets go over 60 ms.

**A Chapter's clip** is cut from the same mix. Any but the last fades the Bed out over its last 250 ms. **Decided here:** a small cadence for every clip would have to change the notes, and the clip would no longer be a piece of the video.

### Footage that plays alone

Footage has `sound: false` (the default), `true` (about 10 dB down, under the voice) or `alone`, for a video that speaks or has music of its own.

- The Bed goes over 1 s before it and comes back over 1.5 s after it. Between two such videos less than 3 s apart it stays away. It does not come back after its last chord should have landed: with no words left, it has nothing to be under.
- The video has its own level, 0 dB, also in a voiced project. Sound effects are played as always.
- **Nobody speaks over it:** both would be at their full level, so in a voiced project `etoki check` reports it as a problem, with the `hold` that the Beat needs. Lowering the video under the words would be `sound: true`.
- In the Presentation it is the same. In a Pause in the middle of such a video the Bed stays away; once the Beat is over it is back.
- It works without a Bed too, for the level.

**Where it runs. Decided here:** Node makes everything but Footage's sound, which only the browser can decode, and hands the page the samples. The page adds Footage, limits and encodes.

### In a Presentation

- **Stepped by hand**, the Bed is a loop, for nobody knows how long the presenter talks. There is one for each part that the explainer has: a section, the same thinned out for a Beat with much to say, and its bass and drums alone. Each is the section's bars, up to 32 s, with the tail of the last bar laid over the first, so there is no seam. All are played in one go, so that they are as loud against each other as in the video.
- When a step changes the mood, the next loop takes over on the next beat of the music. Two of one section go on from the same place. While the presenter waits before a reveal, only bass and drums play; the new part begins on the Beat's first word. After a silent Beat they wait without music, which begins with the next Beat.
- **With Autoplay** nobody waits, so the Bed is the video's own, mixed already, in pieces of 20 s. **In the last Beat** too: then it ends as the video does. It stays with the Beat's clock by playing 1% faster or slower; more than 0.35 s away, it starts again where the clock is, but not while the clock waits for the voice.
- **The voice** goes through the same `AudioContext` here (`speech.ts`), not an audio element as in a Presentation without sound. On an iPad an element begins about 0.2 s late in every Beat. The clock waited for it, the music did not, and after two or three Beats the music went back, which was heard as a stutter.
- Everything is 128 kbit/s AAC in an `.m4a`. Of the loops and pieces only those of this Beat and the next are decoded, up to 12 MB each. Coding changes the two ends of a loop a little differently, so the page blends the last 50 ms into what comes before the first.
- It starts when the presenter starts the first Beat, plays on through a Pause and between Beats, and goes down under the voice with the same levels and the same cut at 2.2 kHz, through a `GainNode` and a `BiquadFilterNode`.
- Sound effects play when the Beat's clock passes them, through the same `AudioContext`. A Beat does not settle before its last one has begun, and one that is heard goes on when it does.
- `B` turns Bed and Sound effects off and on.
- The code that plays them is only in the page of a project with sound (`dist/presentation-sound.js`).
- `etoki preview` has only the loops, for the whole Bed would have to be played again after every edit.
- **Decided here:** the first version had one loop for the whole explainer. The author heard that it did not follow the story, as the voice said it did. No music at all, and music that stops between steps, were tried and were worse: the first is no longer the explainer, and the second goes in and out all the time.

## Checking

`etoki check` reads the Score and the notes; `etoki check --sound` also makes the sound and measures it. Problems stop, advice does not ([ADR 0013](../adr/0013-settled-frame-readability-checks.md)).

| Rule | Kind | When |
| --- | --- | --- |
| Score, section, Sound effect or key unknown; `score` and `file` together | problem | always |
| A sound of a project or a Plugin that is asked for and cannot be read, or is silent | problem | when sound is on |
| Note below or above what the instrument can play | problem | always |
| 4 or more pairs of low notes too close together for 0.3 s or longer | advice | always |
| Loud notes (velocity 95 or more) in the voice's range for 30% of the speech | advice | always |
| An instrument other than a pad that plays 24 notes or more, all equally loud | advice | always |
| Semitones between two instruments on 30% of the strong beats | advice | always |
| A melody on one note, or one that jumps about at random | advice | always |
| A hand of the piano wider than 14 semitones, 4 times or more | advice | always |
| True peak over −0.95 dBTP; the Bed heard in the last 0.3 s or in a `silent` Beat | problem | `--sound` |
| Voice less than 10 dB above the Bed at 1 to 4 kHz | advice | `--sound` |
| Bed too dark for small speakers (centroid under 120 Hz) | advice | `--sound` |
| Bed that a single speaker cancels (correlation under 0.3) | advice | `--sound` |
| Loudness of the whole not −16 ± 1 LUFS | advice | `--sound` |

**Decided here:** the limits leave the first four Scores alone, for the ear decided first. Measured the same way, their approved mixes have the voice 11 to 21 dB above the Bed, not 18, and centroids from 139 Hz, not 250; so the limits are 10 dB and 120 Hz, with no upper one for the centroid. A semitone within one instrument's chord is colour (the approved Am9 has one), and the approved horn melody goes up to Bb5, where a player stops at F5. With these limits all five good tracks of the research's corpus pass, and all seven broken ones are found, but for the held pedal, which cannot happen here: the compiler ends every note and lifts the pedal before a silence, and `--sound` measures that it is one.

## Files and licences

- In the package: eleven recorded Sound effects (3 MB; the twelfth, `error`, is calculated) and the starter Scores.
- Downloaded once per user into `~/.cache/etoki/sound`, by `etoki setup` or the first render, and only for the instruments the Score uses. Each file comes from a pinned revision and is checked against its SHA-256. `ETOKI_SOUND_FILES` names a folder for machines that are offline.
- `analog-synth-pulse` needs no download.
- Every source is listed in `dist/THIRD-PARTY-NOTICES.md` with its licence, and the build stops if a licence text or a source is missing. Only CC0, MIT and Apache-2.0. A test keeps the forbidden collections out by name.

## Starter Scores

| Name | Character | Instruments |
| --- | --- | --- |
| `acoustic-jazz` | quartet with brushes, F major, 116 BPM, swung | sampler, General MIDI |
| `sunny-trio` | light bossa, G major, 104 BPM | sampler, General MIDI |
| `warm-groove` | relaxed backbeat, E♭ major, 92 BPM | General MIDI, analog voices |
| `tiny-planets` | playful wonder, C major, 112 BPM | General MIDI, sampler, analog voices |
| `cinematic-orchestral` | orchestra with a little magic, G major, 84 BPM, −27.5 LUFS | sampler, General MIDI |
| `minimal-piano` | sunlit solo piano, D major, 90 BPM | sampler |
| `analog-synth-pulse` | 1980s synthesizers, A minor to C major, 108 BPM | analog voices |

The author listened to the first four in `what-is-etoki`: `acoustic-jazz` fits an explainer best and `cinematic-orchestral` is fine. `minimal-piano` and `analog-synth-pulse` sound more like the soundtrack of other media; they stay, but the docs and the Director do not propose them first. All seven have a section of their own for each of the six moods.

What was missing is music that stays in the background and is happy or inspiring. Five more Scores were written for that, after looking at what similar projects use, and the author kept `sunny-trio`, `warm-groove` and `tiny-planets`. All their melodies are original. They keep clear of what people are tired of in explainers: ukulele, whistling, claps.

`acoustic-jazz` existed only as a Python generator and its MIDI file. It is written anew as a Score with the same chords, walking bass, comping, vibraphone lines, drums and ending.

## Done when

1. All tests from before pass unchanged, and a render without `sound` is byte for byte what it was.
2. Two renders with sound have the same SHA-256, for the video and for every clip.
3. True peak at most −1 dBTP, voice at −16 LUFS, and digital silence at the end.
4. `what-is-etoki` renders with every starter Score and `etoki check --sound` finds no problem.
5. A Score written by the Director for another genre passes the check.
6. The build writes all notices.
7. The author has listened: whether it sounds good is not something a check can say.

## Not in this work

Neural music, stems, reading `.sfz` files, a different Bed for each language or Style.
