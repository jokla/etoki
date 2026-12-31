# Recorded instruments are downloaded from their sources, Sound effects ship in the package

Six of the seven starter Scores play recordings: up to 190 MB of files from four collections, and a 38 MB General MIDI bank. The Sound effects are 3 MB. [ADR 0008](0008-voice-engine-shipped-in-the-package.md) ships what every install needs and downloads the rest once per user.

## Decisions

- **Instruments are downloaded from the collections' own repositories,** each file from a pinned revision and checked against a SHA-256 in Etoki's code. A server that is busy is asked again, three times in all, and a download that stands still for 30 s is given up. Only the files that an instrument can really play are listed, and only those that the project's Score needs are fetched.
- **The Sound effects ship in the package,** eleven ready to play and one calculated. They are small, and a project that only wants those needs no download.
- **Only CC0, MIT and Apache-2.0,** with nothing that asks for a credit in the user's video. Never GeneralUser GS (nobody can say where its samples are from), Salamander, YDP (CC BY 3.0), DrumGizmo (CC BY 4.0), FreePats' General MIDI set (GPL), or anything CC BY-NC.
- **The notices cover what Etoki downloads as well as what it carries,** and the build stops when a source has no licence text.

## Considered Options

- **A pack of our own, compressed to Opus** (about 32 MB instead of 230): the research recommends it. It needs a place to publish it, which the author has to choose, and a decoder in Node. The list of files is in one place (`src/sound/library.ts`), so that a pack can replace the sources later without any change to a Score.
- **Everything in the package:** an install would grow from 90 MB to over 400 MB, for a feature that is off by default.
- **`MuseScore_General.sf2`:** the same sounds, 206 MB instead of 38.

## Consequences

`cinematic-orchestral` downloads about 230 MB the first time, `acoustic-jazz` and `sunny-trio` about 175 MB (the same files), `tiny-planets` 142 MB, `minimal-piano` 73 MB, `warm-groove` 40 MB and `analog-synth-pulse` nothing. If a collection disappears from GitHub, new users cannot download it; the check on each file means that nobody ever gets another one unnoticed.
