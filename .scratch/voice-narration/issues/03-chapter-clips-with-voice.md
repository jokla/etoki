# 03: Chapter clips and the no-voice switch

**What to build:** Each Chapter clip carries its own slice of the voice track, so it starts and ends with its frames. `etoki render --no-voice` leaves every audio track out and keeps the voiced timing; captions keep their own switch.

**Blocked by:** 01

**Status:** resolved

- [x] Seam B: each clip's audio duration matches its video duration, and the clips' audio laid end to end matches the full video's audio
- [x] Seam B: `--no-voice` gives videos and clips with no audio track and the same frame counts as the voiced render
- [x] By hand: a Chapter clip inserted into PowerPoint plays with sound (recorded in Comments)

## Comments
- 2026-11-30: Clips now lay their slice of the same voice track as the full video (`layVoiceTrack` over the clip's range; one request shared by both). `--no-voice` maps to `RenderOptions.voiceTrack: false`: voiced timing kept, no audio. Seam B in test/voice-clips.test.ts (2-Chapter fixture test/fixtures/voiced-chapters); sample-exact slice test in test/voice-track.test.ts. Clips end to end match the full audio within AAC framing, not sample-exact after lossy encoding. PowerPoint hand check still to do.
- 2026-11-30: Merged into voice-narration (7502a9f). Only the PowerPoint hand check remains, hence ready-for-human.
- 2026-12-01: PowerPoint hand check done by the author: the Chapter clip plays with sound. Resolved.
