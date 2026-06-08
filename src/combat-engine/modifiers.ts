import type { Modifier, StatBuckets } from "./types";

/**
 * Collect modifiers for a given statId into buckets.
 * This engine assumes:
 * - flat and set are raw numbers
 * - inc and more are in percent points (20 = +20%)
 */
export function emptyBuckets(): StatBuckets {
  return { flat: 0, inc: 0, more: [] };
}

export function addToBuckets(b: StatBuckets, m: Modifier) {
  switch (m.op) {
    case "flat":
      b.flat += m.value;
      break;
    case "inc":
      b.inc += m.value;
      break;
    case "more":
      b.more.push(m.value);
      break;
    case "cap":
      b.cap = b.cap === undefined ? m.value : Math.min(b.cap, m.value);
      break;
    case "set":
      b.set = b.set === undefined ? m.value : m.value; // last set wins
      break;
  }
}

export function evalBuckets(base: number, b: StatBuckets): number {
  if (b.set !== undefined) return b.set;

  let v = base + b.flat;
  v *= 1 + b.inc / 100;

  for (const more of b.more) {
    v *= 1 + more / 100;
  }

  if (b.cap !== undefined) v = Math.min(v, b.cap);
  return v;
}






