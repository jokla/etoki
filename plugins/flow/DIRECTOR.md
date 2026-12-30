# Flow

Shows work moving through a system: items that queue, are worked on by a few workers, pile up, stop, fail and are tried again. A simulator computes all of it from the Model, so the pile on screen is the pile those numbers make.

**When to use it.** The story is about waiting, throughput, a bottleneck, a halt, a retry or a second way: reviews, a build queue, requests at a server, a shop counter. For how things connect, without items, use `graph`. For what runs when, such as models that share one processor, use a schedule on a `timeline`, or a Plugin's, such as `pipeline/schedule`. For numbers that somebody measured, or how one number goes up and down, use a `chart`, where your Etoki has one: a flow shows what its Model leads to, not what happened. Say in the narration when its numbers are made up.

## Model `flow/flow`

```yaml
type: flow/flow
clock: { unit: hour, length: 70, speed: 2 }   # 70 hours; 2 of them in a second of video
sources:
  - { id: changes, label: Changes, icon: package, every: 1.5 }
stations:
  - { id: write, label: Write, icon: code, tone: 5, workers: 3, takes: 1, sends: { review: 1, auto-check: 0 } }
  - { id: review, label: Review, icon: eye, tone: 3, workers: 1, takes: 1, room: 12, fails: { items: [17] } }
  - { id: auto-check, label: Auto check, icon: robot, tone: 2, workers: 2, takes: 1 }
ends:
  - { id: merged, label: Merged, tone: 2 }
connections:
  - { from: changes, to: write }
  - { from: write, to: review }
  - { from: write, to: auto-check }
  - { from: review, to: merged }
  - { from: auto-check, to: merged }
events:
  - { at: 11, source: changes, burst: 30 }
  - { at: 20, station: review, do: halt }
  - { at: 24, station: review, do: resume }
  - { at: 42, station: write, sends: { review: 1, auto-check: 3 } }
marks: { calm: 10, jam: 19, stopped: 23, drained: 66 }
```

All times are in the clock's unit, from 0.

- **`clock`**: `length` is where it ends, `speed` how many units pass in a second of video when a Cue gives no time. `unit` is a word in the singular (`hour`, `minute`), and with it the picture shows a clock, "Hour 12". `travel` is how long an item is on its way along any connection, 1 by default; it is part of the simulation. Keep it at 0.3 s of video or more, or items flicker past.
- **`sources`** send items in: `every: 1.5` a steady stream, `count: 6` no more than that many, `at: 10` from then on. With `count` and no `every`, all of them at once.
- **`stations`** have `workers` (1 by default, 0 to 12), each with one item for `takes`. Items wait in the station's queue, first come, first served.
  - `room: 12`: the most that can wait there. When it is full, the station before it keeps its finished items and stops, and so on back to the source, which counts those waiting. A free worker takes an item on at once, so that needs no room, and those on their way when a station halts, or sent back after failing, still find some. Without `room` the queue takes any number.
  - `fails`: `items: [17]` by number, or `every: 4` for every fourth. A failed item is worked on once more (`tries: 1`), from the back of the same queue or of an earlier station's (`back: write`), and then succeeds. With `then: dropped` it goes to that end instead when its last try fails too; `tries: 0` sends it there at once.
- **`ends`** count what arrives.
- **`connections`** go from left to right, and never round: only `fails` sends an item back. A station or source with several ways out needs **`sends`**: `in-turn`, `copies` (each item goes down every way, under one number; one that fails and is sent `back` to before that station is copied again), or whole-number shares, `{ review: 1, auto-check: 3 }`. A share of 0 closes a way, which is drawn pale.
- **`events`** happen at a time: `do: halt` and `do: resume`, `workers: 3` or a new `sends` at a `station`; `burst: 30` or a new `sends` at a `source`. Work in a halted station stands still, and nothing leaves it.
- **`marks`** name moments for Cues. `start` and `end` always exist. A Mark shows the moment just before what happens at it: put one a little after an event to show its effect. What just reaches a queue then stands outside it, so the dots in a queue are always as many as its number says; give the clock 0.35 s to stand still, for the last ones to take their places.

Things take `label`, `icon` and `tone`, as in a `graph`. Items have the colour of their source. **Nothing is left to chance**: the same Model always gives the same run. Items are numbered from 1 in the order they set off, so a number stays the same item until you change what happens before it. At most 400, copies included.

**Finding good numbers.** A queue grows when more arrives in a unit than `workers / takes` can do. Start with a line that keeps up, change one thing, and leave the same picture time to answer. When a second way or another worker is to drain a pile, it has to open while many still wait before it: items that already stand in a queue stay there.

## Component `flow/line`

```yaml
stage:
  - { id: line, component: flow/line, model: line, visible: true, params: { throughput: 8 } }
```

Draws the whole flow from left to right and lays it out by itself. A dot is an item. Workers are the round places inside a station, each with a ring that fills as the work gets done; a queue with `room` shows its empty places. A halted station carries a stop sign, a failed item a cross. A queue that is longer than its place shows "+38" for the rest, and its figure always counts everybody.

- Cue **`{line play jam}`** runs the clock from where it stands to a Mark, `{line play jam 6s}` in that time. Between plays it stands still. `{line play start 0s}` jumps, also back. A play has to end within its Beat: add `hold` if it does not.
- Elements that take `appear`, `hide`, `highlight`, `dim`, `pulse` and `focus`: every source, station and end by its id; each queue as `<station>-queue` (`review-queue`); each connection as `<from>-<to>`, or by the `id` it was given; the way of failed items as `<station>-again`. `clock` takes `appear` and `hide`.
- **One item** is `item-17`, with `highlight`, `dim`, `pulse` and `focus`. `{item-17 highlight}` makes it larger, with its number on it. `{item-17 focus}` lets the camera go with it from place to place, until `{all focus}`. It must be in the picture at that word: it has set off, has not reached its end, and is not one of those behind a "+38". `etoki check` says where it is.
- Show the instance whole (`visible: true` or `{line appear}`), as items only show with it. Hide what comes later with `{auto-check hide}` on the first word, together with its queue and connections.
- Parameter `throughput: 8` adds to each end how many arrive in a unit, on average over the 8 units before.

Up to six places in a row and three beneath each other stay large enough; keep labels to one or two words. When it does not fit, `etoki check` says by how much.

## Telling it

1. **Let it run well first.** Without a calm line, nobody sees that the next one is jammed.
2. **Change one thing per Beat**, and stop the clock where the change has had its effect: that is the settled frame.
3. **Point at one place** with `highlight` while it piles up. The movement shows the rest, so say why it happens instead of what moves. `{line dim}` takes every highlight away again; put it where the next idea begins.
4. **Follow one item** by number for the human size of a queue: eleven hours of waiting for one hour of work.
5. Give a play 4 to 8 seconds. Many hours in few seconds is a blur, so play long stretches only when the shape of the queue is the point.
