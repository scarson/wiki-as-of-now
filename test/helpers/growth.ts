// ABOUTME: Test helper — asserts that a function's running time grows about linearly with input size.
// ABOUTME: Compares growth instead of wall-clock limits, so a slow or loaded machine does not fail the test.
import { expect } from "vitest";

/** Times below this are noise: a run has to exceed it before its growth is judged. */
const NOISE_FLOOR_MS = 25;
const ATTEMPTS = 3;

function fastestMs(run: () => void): number {
  let best = Infinity;
  for (let i = 0; i < ATTEMPTS; i++) {
    const start = performance.now();
    run();
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

/**
 * Runs `fn` on inputs of size `n` and `4n`. Linear work takes about 4x as long and quadratic
 * work about 16x; the limit of 8x separates the two. Pick `n` large enough that quadratic work
 * at `4n` takes well over 8 x NOISE_FLOOR_MS.
 */
export function expectLinearGrowth(fn: (input: string) => void, makeInput: (n: number) => string, n: number): void {
  const small = makeInput(n);
  const large = makeInput(4 * n);
  const smallMs = fastestMs(() => fn(small));
  const largeMs = fastestMs(() => fn(large));
  expect(largeMs, `n: ${smallMs.toFixed(1)} ms, 4n: ${largeMs.toFixed(1)} ms`).toBeLessThan(
    8 * Math.max(smallMs, NOISE_FLOOR_MS)
  );
}
