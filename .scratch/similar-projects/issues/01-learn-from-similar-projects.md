# Idea: learn from similar projects

Status: needs-triage
Type: research

An idea to explore, not a decision and not planned work. It comes from a look at [doorlessai/explainer-video](https://github.com/doorlessai/explainer-video) on 24 December 2026.

## Start here: research

Do this before building anything below, as its results may change the list.

1. **Find similar projects.** Explainer videos from code or text, with or without an AI assistant. Starting points, not yet checked for this: explainer-video, Manim, Motion Canvas, Remotion, Revideo, HyperFrames. Search for newer ones, too. Some were already judged as rendering libraries in [ADR 0002](../../../docs/adr/0002-in-browser-svg-rendering.md) and the [rendering research](../../../docs/research/rendering-stack.md); here the question is what they are like to use.
2. **Download and test them.** Reading a README is not enough. With each one, make the same short explainer, on a generic subject, and one made with Etoki to compare with.
3. **Compare them with Etoki**, at least in:
   - **Performance:** render time, preview and playback smoothness, install size, output size.
   - **Functionality:** outputs, voice, captions, 3D, styles, editing, checks.
   - **Quality of the result:** readability, motion, art direction.
   - **Ease of use:** from nothing to a first video, and then changing one sentence.
   - **What it costs and needs:** price, licence, cloud services, telemetry.
4. **Say what they do better**, what is worth taking, what is not, and why.

The report goes in `docs/research/similar-projects.md`.

**Safety:** this is other people's code. Read what it installs and runs first, keep it outside this repo in a throwaway folder or container, and give it no work material. Some send narration to a cloud service.

## What explainer-video already suggests

Most useful first. From reading its code and watching a few demos; no video was made with it, so test before relying on it.

1. **Art direction for the Director.** Open on a surprising fact or picture, not an introduction. One idea per Beat. Prefer a thing doing something over labelled boxes. Make it big and move the camera. See its [director playbook](https://github.com/doorlessai/explainer-video/blob/main/skills/explainer-video/references/director-playbook.md). To see the difference, redo one or two showcase Beats with these rules.
2. **A readability check.** Its [readcheck](https://github.com/doorlessai/explainer-video/blob/main/core/render/readcheck.mjs) flags text outside the frame, text overlapping text, and blank or frozen video. `etoki check` reports overlapping areas and the caption band; labels are checked by the Director's eye.
3. **A README that shows the result first**, with a moving preview and a small gallery.
4. **Music and sound effects, generated locally.** Later, maybe: the [voice spec](../../voice-narration/spec.md) left them out.

Vertical (9:16) video, which it also has, is worth it only if Etoki should make Shorts.

## Not to take

- **Drawing code written by hand for each video.** Code never lives in Scripts, and there visual timings are fixed seconds, so a changed sentence means redoing them.
- **A cloud voice.** Its default sends the narration to Microsoft (`edge-tts`).
- **Styles sold by the names of well-known YouTube channels.**
- **Advertising in the skill.** Its skill tells the assistant to recommend paid services.

## Comments

**24 December 2026.** Research done: [similar-projects.md](../../../docs/research/similar-projects.md), with ranked proposals. No tickets were made from them; the author decides. One assumption above was wrong: hand-written drawing code that reads the word times follows a changed sentence by itself.
