# 20: The showcase, and a real CAD file

**What to build:** The showcase explainer, "How a camera sees", about 50 s. Then the same treatment for a larger, openly licensed STEP assembly with dense insides, with and without Shell. Measure size, render time and phone behaviour, and adjust the 25 MB and 0.1% limits.

A colourful pinwheel spins in front of a camera, which a cable joins to a monitor. All of it is generated: Parts as code, and one clip of the pinwheel, rendered once, that plays on both the sensor and the monitor.

| Beat | On screen | Shows off |
| --- | --- | --- |
| The scene | Pinwheel, camera, cable, dark monitor | Materials, lighting |
| Open it | The camera comes apart, with labels | Explosion, labels |
| Follow the light | The room darkens; a beam passes through the lenses to the sensor | `dark`, `glass`, `glow`, views |
| Upside down | Close-up of the sensor: the pinwheel is on it, the wrong way up | Footage on a Part, `turn` |
| The signal | A pulse of colour runs along the cable | `colour`, views |
| The picture | The monitor lights up, the right way up, as the camera closes | Footage on a Part, `assemble` |

It can be built up as issues land: the first live version once 09 is done, the screens with 16.

**Blocked by:** 05, 12, 13, 14, 15, 16, 18, 19

**Status:** ready-for-human

- [ ] The Director drafts the showcase from a short prompt
- [ ] The showcase renders to every output, byte-identical twice
- [ ] Triangles, HTML size and render time with and without Shell are added to the research note
- [ ] By hand: phone, Chrome and Firefox (recorded in Comments)
- [ ] The author approves the look

## Comments

### The Director's draft (showcase, first part)

The `director` skill was called with only this prompt:

> Make a 50-second explainer, "How a camera sees", in examples/how-a-camera-sees: a camera films a colourful spinning pinwheel, the light goes through its lenses onto the sensor upside down, and a cable carries the picture to a monitor that shows it the right way up. Everything should be generated (no real product), and it should show off what the 3D Plugin can do.

It had no author to approve its outline, so it went on with its own (three Chapters, the six Beats of the table above). It wrote the Parts as code (`assets/scene.ts`, with the wheel in `assets/pinwheel.ts`), the Model, the Script, and a second small project in `clip/` that renders the spinning pinwheel once (orbiting straight down on a 4-blade wheel), saved as `assets/pinwheel.mp4`. `etoki check` passed (44 s, voiced) and it looked at every Beat's settled frame. The draft is the first commit of this work, unchanged; what was wrong with it, and what changed, is in the next comment.
