# Charts are drawn to scale, and `show` switches Versions of any value

Numbers in Etoki could only stand still: `infographic` figures are text, and nothing drew an amount to scale. Counters, bars, curves and switches now move on Cues. Scripts will depend on how that is written, so it is hard to take back.

## Decisions

- **Two homes, divided by scale.** A new core Component, `chart`, draws what is measured against an axis: bars (single, grouped, stacked), gauges and lines, with named `limits` across them. `infographic` keeps what is read rather than measured: its `figures` can count, and a new layout, `switches`, holds items that are on or off. A frame with both uses two instances, each in its own area.
- **Values have Versions, and Cues hold no numbers.** A value is one number or a number for each Version, `value: { before: 2.08, after: 1.32 }`. The first Version is shown at the start, and `{rounds show after 1.2s}` changes to another. This is the `show` of [ADR 0014](0014-code-component-sources-and-transitions.md), which here also works on one Element. A value gives every Version of its instance or is fixed, so a misspelt Version is an error.
- **A curve is points or a named shape.** Points are data. A shape, such as a damped wave, is an illustration made from a few numbers, and its axes can never carry numbers. Points cannot turn into a shape.
- **The scale does not mislead.** Bars and gauges start at zero, a line's axis that starts elsewhere shows its numbers, and one scale covers all Versions. None of this can be turned off.
- **The settled frame keeps a trace of the first Version:** a small "from 2.08", the outline of the old bar, the old line drawn faintly. A Snapshot has no motion, so without it the change would be lost. `trace: false` leaves it out.
- **`appear` shows the whole chart.** `reveal` on the same word lets it grow from nothing. Nothing moves without a Cue.

A `chart` takes its data from its params or from a Model, so a Plugin can compute it.

## Considered Options

- **One Component for all four:** its params would be four unrelated schemas in one, and it would repeat the icons, tones and fitting of `infographic`.
- **Numbers in the Cue (`{rounds count 2.08..1.32}`):** short, but the numbers would be spread over the narration, and one Cue could not move several values.
- **Formulas for curves:** exact, but code in a Script.
- **Switches that drive a metric:** needs rules for how several combine, which is a simulation and belongs in a Plugin. Two Cues say the same.
- **Empty until `reveal`, as in `latency-bar`:** a forgotten Cue would lose the content, not only the motion.

## Consequences

`latency-bar` stays as it is, for one span made of steps; its `reveal` keeps its older meaning. Issue 38 can use Versions and `show` for diagrams.
