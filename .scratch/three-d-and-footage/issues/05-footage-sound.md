# 05: Footage sound

**What to build:** `sound: true` mixes the file's own sound under the voice in the video, the Chapter clips and the Presentation. It plays only while the video plays. The default stays silent.

**Blocked by:** 02, 03

**Status:** resolved

- [x] Seam B: the default output has no Footage sound
- [x] Seam B: with sound on, audio is present while playing and silent once frozen, in a voiced and in an unvoiced project
- [x] The Presentation's voice toggle does not change Footage sound
- [x] Two renders are byte-identical

## Comments

- Mixed as plain samples (`src/render/mix.ts`), not with the browser's audio engine, so the files stay reproducible. A Scene with sound gets a 48 kHz stereo track in the video and in every Chapter clip; without it, output is as before.
- Under a voice the video's sound is about 10 dB down (`UNDER_VOICE`), in the video and in the Presentation, where the voice toggle does not change it. With `--no-voice` it plays at its own level. The level is a judgement by numbers: nobody has listened yet.
- It is silent while the video is hidden, and `sound: true` on a video without sound is a check error.
- Checked with test tones, and with a tone in place of the narration. In the Presentation the test reads the video element's state, not the sound itself. iPhones ignore a page's volume setting, so there it plays at full level.
