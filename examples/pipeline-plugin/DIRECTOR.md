# Pipeline

Explains a media-processing pipeline: sources, a router, AI models sharing one GPU, a compositor and a sink.

## Model type `pipeline/pipeline`

Write a Model file that starts with `type: pipeline/pipeline`:

- `stages`: each has `id`, optional `label` (defaults to the id), `rate` (frames per second the stage handles), `latency` (milliseconds one frame spends in it) and `gpu` (true if it runs on the GPU; default false).
- `connections`: each has `from` and `to` (stage ids), optional `rate` (frames per second that travel along it) and optional `id` (defaults to `from-to`; needed only when two connections join the same stages).
- `schedule` (optional; needed by `pipeline/schedule`): `cycle` (milliseconds, default 100), `frameRate` (frames per second reaching the scheduler, default 60) and `models`, a list of `{ model, offset, period }`: `model` is the id of a GPU stage, `offset` the first frame of the cycle it gets (default 0), `period` the frames between its frames (default: `frameRate` divided by the stage's `rate`, so changing the rate changes the schedule). Leave `period` out unless the config states one.
- `timeScale`: seconds of video per second of the schedule's clock, default 1. Set it so a `play` is watchable: 60 plays a 16.7 ms frame slot in one second.

The graph must have no cycles. Do not write derived numbers into the Model: end-to-end latency is computed as the longest path, by summed stage latency, from a stage with no incoming connection to the end. The schedule is simulated, never written out: frame `i` arrives at `i / frameRate`, goes to every model whose offset and period pick it, and keeps the GPU busy for that model's latency. Work is not queued, so two models on the GPU at once show as an overlap.

## Component `pipeline/diagram`

Draws every stage as a box with its label, its rate and latency, and a GPU badge on GPU stages; every connection is an arrow labelled with its rate. Layout is automatic: adding a stage to the Model re-lays out the diagram.

- Elements: each stage id (`detector`) and each connection id (`router-detector`). Both take the core actions `appear`, `hide`, `highlight`, `dim`, `pulse` and `focus`; connections also take `flow`. The whole instance takes `appear`, `hide`, `dim` and `focus`.
- Parameter `direction`: `right` by default, or `down`. To share the stage with a latency bar, give each instance its own `area` (e.g. `area: { height: 0.68 }` for the diagram).

## Component `pipeline/latency-bar`

The end-to-end latency, drawn by the core `latency-bar` Component: one segment per stage on the slowest path, named by its label, with its milliseconds (GPU stages in the accent colour), and the total. Segments too narrow for their label get a leader label under the bar. The bar is empty until revealed.

- Cue `{latency reveal 1s}` grows the bar from empty; its optional duration sets how long it takes. Element `bar` also takes `reveal`.
- Parameters: `title` (default "End-to-end latency") and `width` (fraction of its area, default 0.9). Below a diagram, give it the bottom of the stage: `area: { y: 0.68, height: 0.32 }`.

## Component `pipeline/schedule`

One simulated schedule cycle, drawn with the core `timeline` Component: a `Frames` lane of frame slots (idle frames dashed, labelled "idle"), one lane per scheduled model with its work blocks (labelled with the latency), and a `GPU` lane where overlapping work shows in the warning colour. A "now" line marks the timeline's clock.

- Cue `{schedule play 0ms..16.7ms}` moves the now line through that range of the clock, taking the range times `timeScale` (or the duration written after it: `{schedule play 0ms..100ms 3s}`). Keep a play inside its Beat so the settled frame shows where it ends.
- Elements (all take `appear`, `hide`, `highlight`, `dim`, `pulse`, `focus`): lanes `frames`, `<model>-lane` (e.g. `detector-lane`) and `gpu`; frame slots `frame-0`, `frame-1`, ...; work blocks `<model>-<frame>` (e.g. `detector-0`); overlaps `overlap-0`, ... . The now line is `now` (`appear`, `hide`). The whole instance also takes `play`.
- Ids differ from the diagram's stage ids on purpose, so `{detector pulse}` stays unambiguous with both on the stage.
- Parameter `title`: heading over the lane labels, default "100 ms cycle".

## Component `pipeline/frame-load`

How much GPU work each frame of the cycle causes, simulated like the schedule and drawn with the core `chart` Component: a bar for each frame with its milliseconds, against the time until the next frame ("Frame budget"). Use it to compare two ways of scheduling the same work; use `pipeline/schedule` to show when that work runs and where it collides.

- Parameter `schedules`: the schedules to compare, by name, each with the frame that every scheduled model starts on: `schedules: { together: { detector: 0, tracker: 0, anonymizer: 0 }, staggered: { detector: 0, tracker: 1, anonymizer: 2 } }`. They are the chart's Versions, the first one shown at the start, and all are simulated from the one Model, so write no milliseconds. Without it, the Model's own schedule is drawn and there is nothing to `show`.
- Cue `{load show staggered 1.5s}` moves every bar to another schedule; dashed outlines then show where they started. `{load appear} {load reveal}` on one word lets the bars grow from zero.
- Elements: `frame-0`, `frame-1`, ... (`appear`, `hide`, `highlight`, `dim`, `pulse`, `focus`, `show`, `reveal`) and the limit `frame-budget` (the same without `show` and `reveal`). The schedule has the same frame ids, so qualify them where both are on the stage: `{load.frame-0 highlight}`.
- Parameters `title` (default "GPU work per frame") and `tone` (the colour of the bars, default 1).
