/** How many triangles shapes or pieces have: the one figure the Part sheet and the checks both report. */
export function countTriangles(items: Iterable<{ readonly indices: ArrayLike<number> }>): number {
  let total = 0;
  for (const { indices } of items) total += Math.floor(indices.length / 3);
  return total;
}
