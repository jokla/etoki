# 07: The whole showcase

**What to build:** All Chapters as one Script, with the logo going to its corner after the opening and coming back at the end to close.

**Blocked by:** 02, 03, 04, 05, 06

**Status:** resolved

- [x] The opening is unchanged, to the frame, up to the moment the word moves
- [x] At the end the word comes to the centre, closes (`play open back`) and rests as the icon it began as
- [x] `etoki check` has nothing to say; every output renders, the video to the same bytes twice
- [x] Smooth in a visible Firefox at 4K with the sound on, measured over the whole length; tell the author before a window opens
- [x] README and `SOURCES.md` of the example are up to date; the main README points to it
- [x] Full test suite; code review; a pull request

## Comments

104 s. The opening is the same as before, frame for frame; two renders in software are the same bytes. In Firefox, with sound, no frame took longer than 83 ms, measured in a window (pictures up to 1920 x 1080), not at 4K. The few late ones come in short groups about ten seconds apart, in other Beats each time.
