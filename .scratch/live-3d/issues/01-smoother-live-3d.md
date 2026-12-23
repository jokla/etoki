# Idea: smoother live 3D

Status: needs-triage
Type: prototype

An idea to explore, not a decision and not planned work. It comes from the [research on 3D formats](../../../docs/research/3d-formats.md), which found that three.js with GLB is still the right choice for Assemblies, and three things to improve around it. They do not depend on each other. The first is a fault to fix; the other two are extras.

## 1. No freeze at the first fade or xray

**The fault.** In a Presentation, the first time a Part fades or turns see-through, the browser compiles new shaders in the middle of the animation, and the picture stands still.

| Worst case: every Part changes at once | Pixel 7 Pro | Desktop (RTX 5080) |
| --- | --- | --- |
| First fade | 457 to 593 ms | 268 ms |
| First xray | 813 to 1,099 ms | 328 ms |
| The same, shaders prepared | 40 to 72 ms, like any later one | 2.5 to 5.6 ms |

In finished Presentations fewer Parts fade, so it shows less: frames of up to 78 ms in `how-a-camera-sees`, and none over 50 ms in the robot arm. `smart-camera` had one of 331 ms, whose cause was not isolated.

**Why.** Whether a material is see-through is part of its shader (`src/draw/look.ts` in `plugins/3d`). `src/draw/lifelike.ts` compiles only what the first frame needs, and `compileAsync` alone does not remove the wait. `src/draw/styled.ts` prepares nothing; what that costs was not measured.

**The idea.** Draw one small frame of each look before it is needed. All of them take about 2 s more on the Pixel, too long to add to loading, so:

- show the first picture first, then prepare in the background, in short steps;
- prepare only what the Script's Cues use;
- leave it out for exported video, where nobody waits, so that its bytes stay the same.

## 2. A smaller Presentation

Compress the GLB with gzip before it is embedded as base64, and unpack it in the page with `DecompressionStream`. The robot arm goes from 2.18 to 1.12 MB, with nothing lost, and opens no slower (8.3 against 10.9 ms on the desktop). Voice and video are compressed already and would gain little. It helps files sent by mail or chat; a web server often compresses anyway.

## 3. A `material` action

`{housing material brushed-aluminium}` would change what a Part is made of, as `colour` changes its colour. Swapping materials whose shaders are ready took no measurable time, so this needs part 1 first.

## Not part of this

- **Moving to WebGPU:** 1.5 to 4 times slower in software rendering, and the Plugin's shaders would have to be rewritten.
- **Changing a Part's size live:** possible with Manifold (about 70 ms on the Pixel), but nobody has asked for it.

## Questions to answer

- Can the shaders be prepared without a visible stutter while the first Beat already plays?
- What does a presenter see who steps on before they are ready: the freeze as today, or a short wait?
- What caused the 331 ms frame in `smart-camera`, and do styled Assemblies need their own remedy?
- Does an iPhone freeze as well? Safari has not been tried.
- Which browsers must the Presentation support, and do they all have `DecompressionStream`?
- How does one material turn into another: a cut, or a blend? A blend would need both at once.
- Are `material` names in Scripts worth it? They are hard to remove later, and in a Style other than the original look they may show little.

## A small start

Part 1 alone, for the original look. Try it with `spike/3d-formats` (`npm run spike -- fades gpu`, and the phone page) and with `how-a-camera-sees`. It is done when no first fade or xray takes longer than a later one, and exported videos have the same bytes as before.
