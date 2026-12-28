# 21: Long Footage with sound takes less memory in the Presentation

**What to build:** The Presentation decodes the sound of Footage in pieces, shortly before they are heard, and lets go of what was played, instead of keeping all of it in memory.

Today (`src/picture/file-sound.ts`) it decodes each file's whole sound when the page opens. In memory that is 48,000 values a second × 2 channels × 4 bytes, about 23 MB per minute of stereo, half of it for mono. It is memory only: the HTML does not grow.

| Footage with sound, stereo | Memory |
| --- | --- |
| 30 seconds | 12 MB |
| 2 minutes | 46 MB |
| 10 minutes | 230 MB, a risk on a phone |

It adds up over the whole Presentation, not per Beat:

- Every Footage instance with `sound: true` counts, for all are opened at the start, so that none is still loading when its Beat comes.
- The whole file counts, also when only a part of it is played.
- A file that two instances show is decoded twice.

The numbers are worked out, not measured. No long Footage with sound has been tried on a phone.

**Cheaper steps first**, if this ever matters:

1. Decode a file once for all its instances.
2. Decode only when the Beat before comes, and let go after the last Beat that plays it.
3. Decode in pieces. The renderer already reads a stretch of a file's sound (`readSound`), but that brings its decoder into the page, and needs WebCodecs audio in every browser.
4. Have `etoki render` warn when the sounds of a Script add up to more than, say, five minutes.

The video cannot simply play its own sound: on an iPad that pauses the voice (GitHub pull request 22).

**Blocked by:** nothing. Worth doing once a Script needs long Footage with sound.

**Status:** needs-triage

- [ ] Ten minutes of Footage with sound play on a phone, with the memory measured before and after
- [ ] The sound still starts with the Beat, and goes on from the same place after a Pause
