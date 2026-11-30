# 09: HTML Presentation

**What to build:** `etoki render` writes one self-contained offline HTML file that embeds the compiled scene, the frame function and the fonts, and draws frames live as SVG. Arrow keys step Beat by Beat (play the Beat, then hold), back jumps to the previous Beat's settled frame, a Chapter list allows jumps, a presenter view shows the narration as speaker notes, and captions can be toggled.

**Blocked by:** 02

**Status:** resolved

- [x] Seam B: the Presentation is a single file with no external references
- [x] Seam B: opened in headless Chromium, it loads without console errors; pressing the next-Beat key advances to the next Beat's settled frame (checked via the frame's state attributes)
- [x] Back, Chapter jump, notes and caption toggle work when checked by hand in Chrome and Firefox (recorded in the ticket's comments)

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer. The unticked box needs a person.
- 2026-11-30: Hand check found it unclear when a Beat's animation had finished and Next was due, and whether more animation was coming. Four layouts were prototyped over the real Presentation (Beat strip, Beat outline, Stage signal, Script line); the author chose the **Beat outline**, plus **settling a Beat when its last animation ends** (the Presentation has no narration to wait for). Built: the sidebar lists every Chapter and its Beats with one dot per Cue (lit as each fires), a progress line and "N more coming…" while animating, and "Done · press →" when settled; clicking a Beat jumps to it. Components can say how long a Cue's animation lasts (`cueLength`), so a timeline's `play` counts in full. The prototype is on branch `prototype/presentation-nav` (60c01bb). The Chrome and Firefox hand check is still open.
- 2026-11-30: Added autoplay, toggled with a button at the top of the Beat outline or the A key, at any time. With it on, each Beat plays, settles when its animation ends, holds for the rest of its length in the video (its narration and hold), then the next Beat plays; the outline counts down "next Beat in N s". It stops on the last Beat.
- 2026-11-30: With karaoke captions, settling at the end of the animation cut sentences short: the rest of the caption turned coloured all at once. While captions are shown, a Beat now plays until its narration has ended too (the hold after it is still skipped); with captions off it settles when its animation ends.
- 2026-11-30: Hand-checked by the user: all good.
