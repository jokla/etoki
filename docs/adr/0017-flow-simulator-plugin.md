# Flows are simulated in a Plugin, and Cues only move its clock

Queues, workers, failures and jams are best explained by many small things that move. That needs a simulation, which does not belong in the core ([ADR 0015](0015-charts-counters-and-versions.md)), but is generic enough for an official Plugin, `plugins/flow` ([ADR 0004](0004-plugins-outside-core.md)). Scripts and Models will depend on its words, so they are hard to take back.

## Decisions

- **The Model says what the system is and what happens to it:** sources, stations with workers and queues, connections, failures, and `events` such as a halt at a time of the flow's own clock. Everything seen follows from it: positions, queue lengths, counts.
- **A Cue only moves the clock.** `{line play jam 4s}` runs from where the clock is to a Mark named in the Model. So the numbers stay the same when the narration, the voice or the length of a Beat changes.
- **No chance.** Failures and shares are exact: every fourth item, or the ones listed by number. The same Model always gives the same flow, and the author can say in the narration which item fails.
- **Every item is an Element,** `item-7`, so following one is an ordinary `highlight` or `focus`.
- **A full queue holds up what comes before it.** That is how a jam travels backwards through a real line.
- **Every item is drawn, or the picture says how many are not.** Where a queue is longer than its place, it ends with a count such as "+38".

## Considered Options

- **A core Component:** the core would carry a simulator, and rules about failures and retries, for the explainers that need it.
- **Cues that halt or fail things (`{review halt}`):** direct, but what happens would then depend on how fast the voice speaks, and a jam would grow when a sentence does.
- **Chance with a seed:** looks natural, but the author cannot say that item 7 fails, and a small change to the Model moves every failure.
- **Particles that only look like a flow:** simple, but they would show a jam where the numbers have none.
- **More options for `pipeline/schedule`:** it draws one schedule cycle against time, not things that move and wait.

## Consequences

Etoki has a second package to publish beside `plugins/3d`. The glossary's **Mark** now also covers a moment on a flow's clock.

Nothing moves without a Cue, so a flow stands still in a Beat's settled frame, as everything else does.
