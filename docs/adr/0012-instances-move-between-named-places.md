# Instances move between places that the stage names

An instance had one `area` for the whole Script. To keep something in view while explaining something else, it has to go aside and come back. The stage now names `places` beside the `area`, and one Cue goes there: `{logo move corner 1s}`, `{logo move home 1s}`. The Cue holds no numbers, as with an Assembly's `views`. This is hard to take back once Scripts use it.

The instance is laid out once, in its own area, and the finished drawing is moved and scaled as a whole, keeping its shape. Components know nothing of it, so it works for every Plugin, and labels stay where they belong.

## Considered Options

- **Lay the Component out again in the changing area:** a diagram would jump as its lines wrap differently on the way.
- **Two instances, one hidden as the other appears:** needs nothing new, but the eye loses the thing, which is what the movement is for.
- **`focus` on part of the stage:** moves the camera, and with it everything else.

## Consequences

Text gets smaller with the drawing, so a place is for something already understood, not for reading.

`etoki check` lets a moved instance lie over the empty part of another one's area, but not on an element drawn there. What a picture shows it cannot see.

In the Presentation, a small moved picture is company: a drag elsewhere on the stage no longer turns it, and a Pause does not say so. Taken hold of directly, it still turns.
