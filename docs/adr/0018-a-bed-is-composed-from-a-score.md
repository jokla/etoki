# A Bed is composed from a Score, in Etoki's own process

A Bed has to fit the narration: thin out where much is said, turn where the story turns, lead up to a reveal, and end just after the last word. Finished music can do none of it, and every change of the text would need it cut again. How a Score is written is hard to take back once projects have their own.

## Decisions

- **A Score is data**, a YAML file that knows moods, sections, chords and motifs, and nothing of any Script. Etoki lays it over the timeline each time it renders. The Script says what a Chapter feels like; it never names files, instruments or levels.
- **The timeline decides, the sound follows.** The plan is made from word timings before a note sounds, so everything that looks ahead, such as going down 0.35 s before the voice returns, is exact.
- **The Bed changes the length of the explainer in one place:** the last Beat is held until the last chord has faded. That is a change of the timeline, not of the video, so all outputs agree.
- **The sound is made in Node, by code of our own** and `spessasynth_core`, as samples. The browser gets finished samples, adds Footage's sound, limits and encodes. Web Audio's own nodes are only used live, in the Presentation, which gets loops to step through by hand and the finished Bed for Autoplay.
- **Off means off.** Without `sound` in `etoki.yaml` none of this code runs.

## Considered Options

- **Music made by a neural model:** tried in the research with several models. It needs a graphics card, does not repeat to the byte, and was not preferred by ear.
- **FluidSynth, FFmpeg or Python for the sound:** another runtime ([ADR 0003](0003-typescript-single-runtime.md)), and FluidSynth is LGPL.
- **`OfflineAudioContext` in the render browser:** less code, but its filters and resampling are the browser's own, and they change with it.
- **MIDI files instead of Scores:** a MIDI file has a fixed length and fixed moments. Etoki writes one for each render, but does not read any.
- **A `Score` that names the Chapters it belongs to:** how the prototypes did it. It fits one Script only.

## Consequences

A render with a Bed takes some seconds longer. The same project gives the same bytes on the same version of Node; `Math.sin` and its like may differ in the last bit between versions of V8, which could change a byte of the sound without anyone hearing it.
