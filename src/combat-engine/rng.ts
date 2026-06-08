/**
 * Deterministic RNG so sim results are reproducible.
 * mulberry32 is compact and good enough for gameplay simulations.
 */
export function mulberry32(seed: number) {
  let t = seed >>> 0;
  return function next(): number {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RNG {
  nextFloat(): number;
  nextInt(max: number): number;
  nextInt(min: number, max: number): number;
}

export function createRng(seed: number): RNG {
  const next = mulberry32(seed);
  return {
    nextFloat: () => next(),
    nextInt: (minOrMax: number, max?: number) => {
      const min = max === undefined ? 0 : minOrMax;
      const high = max === undefined ? minOrMax - 1 : max;
      return Math.floor(next() * (high - min + 1)) + min;
    },
  };
}

export function rollChance(rng: () => number, chance: number): boolean {
  if (chance <= 0) return false;
  if (chance >= 1) return true;
  return rng() < chance;
}

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}






