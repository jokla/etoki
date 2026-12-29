import { allow } from './rate-limit-before.ts';

export function checkHappyPath(): boolean {
  // Two hits inside window, limit is 3.
  const ok = allow([10, 20], 30, 100, 3);
  return ok === true;
}

export function checkAtLimit(): boolean {
  // Three hits already used, limit is 3.
  const blocked = allow([10, 20, 30], 40, 100, 3);
  return blocked === false;
}
