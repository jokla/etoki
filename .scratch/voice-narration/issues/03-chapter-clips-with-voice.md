# 03: Chapter clips and the no-voice switch

**What to build:** Each Chapter clip carries its own slice of the voice track, so it starts and ends with its frames. `etoki render --no-voice` leaves every audio track out and keeps the voiced timing; captions keep their own switch.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Seam B: each clip's audio duration matches its video duration, and the clips' audio laid end to end matches the full video's audio
- [ ] Seam B: `--no-voice` gives videos and clips with no audio track and the same frame counts as the voiced render
- [ ] By hand: a Chapter clip inserted into PowerPoint plays with sound (recorded in Comments)

## Comments
