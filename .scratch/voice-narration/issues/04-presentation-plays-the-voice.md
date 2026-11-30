# 04: The Presentation plays the voice

**What to build:** The Presentation embeds each narrated Beat's speech as Opus in WebM (encoded with WebCodecs in the render browser) and stays one offline HTML file. Key V toggles the voice, which is off by default, and the Beat outline shows whether it is on. With the voice on, stepping to a Beat plays its audio from the Beat's start, stepping away or back stops it, and a Beat settles only once its narration has ended. Autoplay with the voice on waits for the narration too.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Seam B: the Presentation is still a single file with no external references, and holds one audio clip per narrated Beat
- [ ] Seam B: in headless Chromium, with the voice toggled on, stepping to a Beat starts its audio element at 0 and stepping on stops it (checked through page state, not sound)
- [ ] Silent Beats (fixed duration, no narration) have no audio and behave as before
- [ ] By hand: the voice toggle, stepping and autoplay sound right in Chrome and Firefox (recorded in Comments)

## Comments
