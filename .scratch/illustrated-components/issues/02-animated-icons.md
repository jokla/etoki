# Idea: icons that move

Status: needs-triage
Type: prototype

An idea to explore, not a decision and not planned work. It follows `01-explore-icons-in-diagrams.md` in this folder and builds on the Styles and icons of [pull request 6](https://github.com/jokla/etoki/pull/6); both arrive with that pull request.

## Why

In the explainer about Etoki itself, some icons move on a Cue: gears turn while the narration says "render", a Script writes its lines, a progress bar fills. The author liked this and asked what Etoki would need to offer it.

## What is missing

With pull request 6, an icon arrives in the way of its Style (it springs up in Diorama, is drawn by hand in Sketch), then stays still. Three things are missing:

1. **An action.** Diagram nodes and infographic items take `appear`, `hide`, `highlight`, `dim`, `pulse` and `focus`; none means "do your own movement". The prototype calls it `play`, with a duration: `{render play 2s}`.
2. **Icons with parts.** An icon is a set of paths in one colour on a 24 by 24 grid. Nothing says which part is the gear, or how it turns.
3. **Movement in the materials.** An `emblem` gives its material the seconds since it appeared, but not how far a movement has got. Every Style has to draw an icon partway through.

## What was tried

A throwaway Plugin outside this repo, with 21 icons drawn from rectangles, ellipses, lines and text, some of which move on `play`. A copy adapted to Styles takes their colours, fonts, boxes and links, and draws the icons itself, which avoids point 3.

- The same 57 s explainer rendered in all nine Styles. Stills of every Beat were readable in each.
- Without the adaptation it was not good enough: white pages lost their borders in Plain and Transit, outlines were far too thick in Sketch, and small text was almost invisible in Aurora and Blueprint.
- As a Presentation, in Plain, Sketch and Aurora: no errors and about 60 frames per second in headless Chromium on one desktop computer. Each file is about 1.5 MB. Phones, slower laptops and the other six Styles were not tried.

## For and against

For:

- It shows what happens, not only what a thing is.
- Longer narration feels less static.
- The movement follows the spoken words, as every Cue does.

Against:

- Each icon is drawn and animated by hand, so there would be 10 to 20, not the roughly 5,000 that Tabler gives.
- Too much movement distracts from the voice.
- Every icon has to look right in nine Styles.
- Names of icons and actions become part of the Script format and are hard to remove later.
- A Snapshot shows only the settled frame.

## A small start

- `play` as an optional action.
- About eight general icons that move: gears, document, code, video, voice, chart, sync, send.
- Every other icon ignores `play`, and `etoki check` says so.
- Icons that suit one explainer only stay in a Plugin.

## Questions to answer

- Where does the movement live: in the icon's data, or in code beside it?
- Can a project's own icon (`icons/<name>.svg`) move too, and how would its file say so?
- Does the material draw the moving parts, or does the icon draw itself in the Style's colours, as the prototype does?
- Can the Director tell when movement helps and when it distracts?
- Is it smooth on a phone?
