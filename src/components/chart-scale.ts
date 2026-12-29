/** The scale of a chart: what turns a value into a place along its axis. */
export interface Scale {
  min: number;
  max: number;
  /** 0 at the start of the axis, 1 at its end. */
  at(value: number): number;
}

/**
 * The scale that holds all of `values`, which are those of every Version, so that it never moves
 * during a change. It starts at zero: an amount drawn as a length would mislead otherwise. `max` widens it.
 */
export function scaleFromZero(values: readonly number[], max = 0): Scale {
  // Where everything is zero, any end does.
  const end = Math.max(max, ...values) || 1;
  return { min: 0, max: end, at: (value) => value / end };
}
