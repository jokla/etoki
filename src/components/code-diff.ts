/**
 * Deterministic LCS line diff for transitioning between two versions of a code excerpt.
 * Unchanged lines stay matched (sliding from `fromIndex` to `toIndex`), removed lines fade out,
 * and added lines fade in.
 */

export type DiffEntry<T> =
  | { kind: 'stay'; fromIndex: number; toIndex: number; from: T; to: T }
  | { kind: 'remove'; fromIndex: number; from: T }
  | { kind: 'add'; toIndex: number; to: T };

export function diffLines<T extends { text: string }>(from: readonly T[], to: readonly T[]): DiffEntry<T>[] {
  const n = from.length;
  const m = to.length;
  if (n === 0) return to.map((item, toIndex) => ({ kind: 'add', toIndex, to: item }));
  if (m === 0) return from.map((item, fromIndex) => ({ kind: 'remove', fromIndex, from: item }));

  // Bottom-up LCS table so backtracking emits matches deterministically from start to end.
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    const row = dp[i]!;
    const next = dp[i + 1]!;
    for (let j = m - 1; j >= 0; j--) {
      row[j] = from[i]!.text === to[j]!.text ? next[j + 1]! + 1 : Math.max(next[j]!, row[j + 1]!);
    }
  }

  const out: DiffEntry<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (from[i]!.text === to[j]!.text) {
      out.push({ kind: 'stay', fromIndex: i, toIndex: j, from: from[i]!, to: to[j]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      out.push({ kind: 'remove', fromIndex: i, from: from[i]! });
      i++;
    } else {
      out.push({ kind: 'add', toIndex: j, to: to[j]! });
      j++;
    }
  }
  while (i < n) {
    out.push({ kind: 'remove', fromIndex: i, from: from[i]! });
    i++;
  }
  while (j < m) {
    out.push({ kind: 'add', toIndex: j, to: to[j]! });
    j++;
  }
  return out;
}
