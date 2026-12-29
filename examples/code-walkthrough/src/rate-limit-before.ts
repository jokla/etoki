export function allow(
  hits: number[],
  now: number,
  windowMs: number,
  limit: number,
): boolean {
  const recent = hits.filter(
    (t) => now - t < windowMs,
  );
  // Bug: allows limit + 1 requests.
  return recent.length <= limit;
}
