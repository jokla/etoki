Status: ready-for-agent

# Spec: Pause a Beat and look around

A presenter or viewer can pause the Presentation at any moment, continue from there, and turn an Assembly while it stands still, with its labels on it. Decided with the author on 22 December 2026.

**Where:** branch `pause-and-look`, from `master` with [jokla/etoki#3](https://github.com/jokla/etoki/pull/3) (the 3D Plugin and Footage) merged, in a PR of its own.

## Problem Statement

A playing Beat can only be skipped to its end, so nobody can stop to look or talk in the middle of it. An Assembly can be turned while its Beat plays, but then the presenter and the Script pull at the camera together, and its labels vanish until the camera is back. So a turned Assembly can never be seen with its labels, not even at the end of a Beat.

## Solution

Space, a tap or a click pauses a playing Beat at once: picture, voice and Footage stop where they are, and the same again continues. Taking hold of the product also pauses, so the camera is only ever moved by hand while the Script stands still. Once the product comes to rest, its labels fade in at places that fit the new view. A sign on the stage says that the Beat is paused, and that the product can be turned.

## User Stories

1. As a presenter, I want to pause a Beat at any moment, so that I can answer a question about what is on screen.
2. As a presenter, I want to continue exactly where I paused, voice included, so that nothing is lost or repeated.
3. As a viewer on a phone, I want a tap to pause and another to continue, as in any video.
4. As a presenter with a remote, I want → and Page Down to work as before.
5. As a viewer, I want grabbing the product to pause the Beat, so that the animation does not run away while I look.
6. As a viewer, I want to read the labels from the angle I turned to.
7. As a viewer, I want the camera to glide back smoothly when the Beat continues.
8. As a viewer using Autoplay, I want to hold the wait between Beats too, so that the next Beat does not take the product away from me.
9. As a viewer, I want to see that the Beat is paused, how to continue, and that I can turn the product.

## Decisions

These are the author's, each agreed one by one.

### Pausing

- A Pause stops **at once**, in the middle of a movement or a word. It does not run on to the next Cue: that would feel late, and movements overlap Cues, so the picture would be no tidier. The tidy place to stop is the settled frame.
- It works in **every Presentation**, with or without an Assembly. The video, Chapter clips and Snapshots are not touched.

| Input | Before a Beat | While it plays | Paused | At its end |
|---|---|---|---|---|
| Space | plays it | **pauses** | **continues** | plays the next |
| → / Page Down / Next button / swipe left | plays it | skips to its end | skips to its end | plays the next |
| Tap on the stage | plays it | **pauses** | **continues** | plays the next |
| Mouse click on the stage | nothing | **pauses** | **continues** | nothing |
| Drag, swipe, wheel or pinch on the product | turns or zooms it | **pauses**, and turns or zooms it | turns or zooms it | turns or zooms it |

- Back, Home and a click in the Beat outline do what they did, and end a Pause.
- **Changed after trying it on a phone** (this overrules the table above):
  - A swipe no longer steps. Beats are picked in the Beat outline.
  - Where something can be turned, a drag or pinch in a Pause turns or zooms it from anywhere on the stage. The wheel still counts only on the product.
  - A small screen's buttons are Restart, Play/Pause and Beat outline; Back and Next are gone. Play/Pause does what Space does, is highlighted while the Script waits for it, and at the end becomes Play again.
  - On a touch screen Autoplay is on from the start, but waits for the first tap or button.
  - With Autoplay on, on any screen, Back plays the previous Beat again from its start, instead of waiting that Beat's whole length on its settled frame.
- **Changed after the final review:** after a Beat that was skipped, Autoplay waits only that Beat's hold, not the narration nobody hears. A Pause while the camera glides back brings the labels in for where it stands.
- **Autoplay:** its wait at the end of a Beat counts as playing in this table, so it can be paused in the same ways. Autoplay stays on, and continuing goes on with what was left of the wait. The last Beat has no wait.

### Moving the camera by hand

- Only while the picture stands still. There is no "you cannot move now" state: taking hold makes it stand still.
- On continuing, the Beat goes on **at once** and the camera glides back meanwhile, as it already does (0.8 to 2.2 s by how far it is).

### Labels

- They hide while the product is being turned and fade in at their new places once it rests. On the way back they fade out, and return once the camera is back.
- A label whose Part cannot be seen from there stays hidden, for its line would have nothing to point at.
- They do not follow live while it is turned. Speed is not the reason: laying them out takes about 0.1 ms a frame. But they leap: in a simulated slow drag twice around the showcase's Assembly, four labels made 151 leaps of more than a tenth of the picture's height in 480 frames. Calming that is a lot of code for a moment in which nobody reads.

### What says so

- A small sign in a corner of the stage: "❚❚ Paused", and with it "drag to turn" when something on the stage can be turned.
- The Beat outline says "Paused · Space to continue", or "Paused · Tap to continue" on a touch screen.
- The mouse pointer is still a hand over the product.
- The Autoplay button shows ❚❚ while it is on, which would now read as a Pause; it gets another icon.

## Defaults not discussed

Small choices that follow from the above. The author may overrule them.

- Turning the voice (V) or captions (C) on or off keeps a Pause. The voice starts with the Beat, from where it stopped.
- Turning Autoplay on ends a Pause, for it asks to play. Turning it off during a paused wait leaves an ordinary settled Beat.
- "At rest" is 0.3 s without turning, also with the finger or button still down. Labels fade in and out over 0.2 s.
- Pressing on the product without moving is a tap or click, so it pauses or continues. The end of a drag is not.

## Implementation notes

- `src/presentation/player.ts` stays pure. A Pause is a flag on `Position`, not a fourth `Phase`, since both a playing Beat and Autoplay's wait can be paused. `tick` and `autoplay` leave a paused position alone. `next`, `back` and the jumps clear it.
- The page writes `data-etoki-paused` on the body, for tests and the preview.
- Two facts that are one today come apart: that a Beat is **in the middle** and that it is **running**. Footage needs the second: `ready(data, running)` already stands still at the exact time when `running` is false. The stand-in still needs the first: it shows where the Beat ends, so labels stay hidden over it also in a Pause (`follow` in `pictures.ts`).
- Core stays free of 3D (ADR 0004, ADR 0006). Labels are drawn by the Component in the frame function from the Script's camera, so the page needs a general way to have what lies over a picture drawn for what its painter shows now. `placeLabels` (`plugins/3d/src/labels.ts`) already takes any state.
- No ADR: all of this is easy to change later.

## Testing Decisions

- **Seam A:** the player's part of the table, Autoplay's wait included; labels laid out for a turned camera.
- **Seam B:** the Presentation in the pinned Chromium: a paused picture, voice and Footage stand still and go on from the same moment; taps, clicks and drags; labels return at rest.
- Videos and Snapshots stay the same bytes; tests that pin hashes pass unchanged.
- Two tests pin what changes here: `test/cli.test.ts` (a tap skips a playing Beat to its end) and `test/assembly-presentation.test.ts` ("can be turned while it moves, and goes on moving").

## Out of Scope

- Stopping at Cues, stepping from Cue to Cue, scrubbing, and other speeds.
- Labels that follow while the product is being turned.
- A Pause written in the Script.
