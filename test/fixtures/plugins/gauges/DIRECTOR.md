# Gauges

Draws a meter: a labelled bar filled to a Model's value.

- Model type `gauges/meter`: `label`, `value` and `max` (default 100).
- Component `gauges/meter` draws one meter Model. Its element `level` supports `fill`,
  which grows the bar from empty to the value, e.g. `{level fill 1s}`.
