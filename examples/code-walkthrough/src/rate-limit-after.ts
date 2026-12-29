export function allow(
  hits: number[],
  now: number,
  windowMs: number,
  limit: number,
): boolean {
  if (limit <= 0) return false;
  const recent = hits.filter(
    (t) => now - t < windowMs,
  );
  return recent.length < limit;
}
