# Pipeline

Explains a media-processing pipeline: sources, a router, AI models sharing one GPU, a compositor and a sink.

## Model type `pipeline/pipeline`

Write a Model file that starts with `type: pipeline/pipeline`:

- `stages`: each has `id`, optional `label` (defaults to the id), `rate` (frames per second the stage handles), `latency` (milliseconds one frame spends in it) and `gpu` (true if it runs on the GPU; default false).
- `connections`: each has `from` and `to` (stage ids), optional `rate` (frames per second that travel along it) and optional `id` (defaults to `from-to`; needed only when two connections join the same stages).
- `timeScale`: slow-motion factor, default 1 (2 means half speed). Reserved for the schedule simulator.

The graph must have no cycles. Do not write derived numbers into the Model: end-to-end latency is computed as the longest path, by summed stage latency, from a stage with no incoming connection to the end.

## Component `pipeline/diagram`

Draws every stage as a box with its label, its rate and latency, and a GPU badge on GPU stages; every connection is an arrow labelled with its rate. Layout is automatic: adding a stage to the Model re-lays out the diagram.

- Elements: each stage id (`detector`) and each connection id (`router-detector`). Both take the core actions `appear`, `hide`, `highlight`, `dim`, `pulse` and `focus`; connections also take `flow`. The whole instance takes `appear`, `hide`, `dim` and `focus`.
- Parameters: `direction` (`right` by default, or `down`) and `reserve` (pixels kept free at the bottom of the stage, e.g. 300 when a latency bar shares it).

## Component `pipeline/latency-bar`

Draws the end-to-end latency as a bar of consecutive segments, one per stage on the slowest path, with the total in milliseconds. The bar is empty until revealed.

- Cue `{latency reveal 1s}` grows the bar from empty; its optional duration sets how long it takes.
- Parameter `align`: `centre` (default) or `bottom`, to share the stage with a diagram. Element `bar` also takes `reveal`.
