# Etoki

Etoki turns a written Script into clear, pausable explainer videos and stills, with an AI acting as director's assistant. The output is a set of plain files; where they are published is up to the user.

## Language

### Story

**Script**:
The single, deterministic source of truth for one explainer: narration, visuals and their timing. The same Script always exports the same video.
_Avoid_: storyboard, project, config

**Beat**:
One idea within a Script: a stretch of narration with its animations, ending on a settled, complete frame the viewer can pause on.
_Avoid_: step, scene, segment, shot

**Chapter**:
An ordered group of Beats that is delivered as one unit, such as one slide or one clip.
_Avoid_: section, part, slide

**Cue**:
A marker on a word of a Beat's narration that names a target and an action, so the action happens when that word is spoken.
_Avoid_: trigger, keyframe, event

### Subject

**Model**:
A data description of the thing being explained, such as services, connections and a schedule, kept apart from any Script so many Scripts can tell stories about it.
_Avoid_: config, spec, source data

**Component**:
A visual drawn from parameters and a time position, such as a diagram, a timeline or a plot.
_Avoid_: widget, visual

**Stage**:
The Components on screen in a Script and their instances, each drawing its Model in its own part of the frame.
_Avoid_: canvas, scene, layout

**Element**:
An addressable part of a Component instance that Cues can target, such as one node of a diagram, written instance.element.
_Avoid_: item, node, object

**Assembly**:
A 3D product or object shown in an explainer, made of Parts that can be moved, lit and coloured separately.
_Avoid_: 3D model, CAD model, mesh, scene

**Part**:
A piece of an Assembly that moves as one, however many shapes it is built from; Cues target it as an Element.
_Avoid_: mesh, body, component, node

**Shell**:
What is left of a Part once everything that cannot be seen from outside it is removed; it can move as one piece but never be opened.
_Avoid_: hull, skin, envelope, simplified part

**Movement**:
A named motion of an Assembly's Parts that its file carries, played by a Cue: the Parts move, turn or change size as whole pieces.
_Avoid_: animation, clip, keyframes, pose

**Flow**:
A system of sources, stations and ends that is simulated from its Model as items move through it, so that queues and jams are what the numbers make them.
_Avoid_: pipeline, animation, particles

**Station**:
A place in a flow where workers take items from a queue and work on them.
_Avoid_: stage (the Components on screen), node, server, step

**Item**:
One numbered thing on its way through a flow, such as a request; Cues target it as an Element.
_Avoid_: token, job, particle, dot

**Footage**:
A finished video made outside Etoki, such as a recording or a cinematic render, shown as part of an explainer.
_Avoid_: clip (a Chapter is delivered as a clip), movie, recording

**Mark**:
A named moment in Footage, or on the clock of a simulated flow, that a Cue plays up to, so the picture settles there while the narration carries on.
_Avoid_: timestamp, bookmark, marker

**Version**:
One of the named contents a Component instance can show, such as before and after; a Cue switches from one to another.
_Avoid_: state (whether an Element is hidden, dimmed or highlighted), variant, step

**Style**:
How everything in a project's explainers looks: colours, fonts and a material, chosen once for the whole project so its videos match.
_Avoid_: theme (the settings block that names the Style), template, skin, preset

**Material**:
The way a Style draws, as if everything were cut from paper or inked by hand; it is code, while the rest of a Style is data. In a 3D Model, also what a Part is made of.
_Avoid_: renderer, effect, filter

**Tone**:
One of five numbered colours that tell things apart, such as tone 2 for everything about the detector; the Style says which colour it is.
_Avoid_: colour (a Script never names one), category

**Icon**:
A small line drawing named by its meaning, such as `camera`, drawn by every Style in its own way.
_Avoid_: image, symbol, glyph

**Plugin**:
A separately owned package that adds Model types, Components, sounds or behaviour to Etoki, which its author can keep private or share.
_Avoid_: extension, add-on, module

### Sound

**Bed**:
Quiet music under an explainer that makes room for the voice, lifts a little in long pauses and comes to an end just after the last word.
_Avoid_: soundtrack, background music, song

**Score**:
What a Bed is composed from: tempo, key, instruments and sections by mood, written once and laid over any Script.
_Avoid_: track, song, music config

**Sound effect**:
One short sound on a Cue, named by what it means, such as success or switch. It is Etoki's, the project's or a Plugin's.
_Avoid_: SFX, sample, jingle, earcon

**Mood**:
What a part of the story feels like, such as calm or tense: a Chapter or a Beat asks for one, the Score has music for it, and the voice can follow it.
_Avoid_: emotion, state, vibe

**Reveal**:
A Beat that answers what was asked right before it, which the Bed leads up to and lands on with the first word: small, medium or big, by how much it matters.
_Avoid_: drop, climax, build-up (only a big one builds up)

**Auto-Cadence**:
The ending of a Bed, which winds down and whose last chord lands just after the last word however long the narration is.
_Avoid_: outro, fade-out

### Outputs

**Snapshot**:
A named still of the settled frame at the end of a Beat, exported for reuse in static documents, slides or PDFs, including as an editable diagram file.
_Avoid_: screenshot, frame grab, thumbnail

**Presentation**:
The HTML version of a Script that a presenter steps through Beat by Beat while talking live.
_Avoid_: deck, slideshow

**Pause**:
A stop at any moment of a Beat, made by the presenter or viewer of a Presentation, from which the Beat continues where it stopped; unlike the settled frame, which the Script ends every Beat on.
_Avoid_: freeze, hold (a Beat's hold is its time after the narration), stop

### Tools

**Director**:
The AI skill that reads source material (code, Markdown, docs), drafts and revises the Script and, when a Bed is wanted, its Score, and reviews the result with the user.
_Avoid_: generator, agent, bot

**Editor**:
The visual tool where the user adjusts a Script by direct manipulation; every change it makes is written back into the Script.
_Avoid_: studio, timeline app, GUI
