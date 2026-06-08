/**
 * SeededRandom - Deterministic PRNG for reproducible simulations
 *
 * Uses the mulberry32 algorithm for fast, high-quality random numbers.
 * All simulation RNG should go through this to ensure reproducibility.
 */

export class SeededRandom {
  private state: number;
  private initialSeed: number;

  constructor(seed: number = Date.now()) {
    this.initialSeed = seed;
    this.state = seed;
  }

  /**
   * Get the initial seed used to create this generator
   */
  getSeed(): number {
    return this.initialSeed;
  }

  /**
   * Reset to the initial seed state
   */
  reset(): void {
    this.state = this.initialSeed;
  }

  /**
   * Set a new seed and reset state
   */
  setSeed(seed: number): void {
    this.initialSeed = seed;
    this.state = seed;
  }

  /**
   * Generate next random number in [0, 1)
   * Uses mulberry32 algorithm
   */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Generate random integer in [min, max] inclusive
   */
  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /**
   * Generate random float in [min, max)
   */
  nextFloat(min: number, max: number): number {
    return this.next() * (max - min) + min;
  }

  /**
   * Returns true with the given probability (0-1)
   */
  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /**
   * Pick a random element from an array
   */
  pick<T>(array: readonly T[]): T {
    if (array.length === 0) {
      throw new Error("Cannot pick from empty array");
    }
    return array[Math.floor(this.next() * array.length)];
  }

  /**
   * Pick a random element from an array, or undefined if empty
   */
  pickOrUndefined<T>(array: readonly T[]): T | undefined {
    if (array.length === 0) return undefined;
    return array[Math.floor(this.next() * array.length)];
  }

  /**
   * Pick N random elements from an array (no duplicates)
   */
  pickN<T>(array: readonly T[], n: number): T[] {
    if (n >= array.length) {
      return this.shuffle([...array]);
    }

    const result: T[] = [];
    const indices = new Set<number>();

    while (result.length < n) {
      const index = Math.floor(this.next() * array.length);
      if (!indices.has(index)) {
        indices.add(index);
        result.push(array[index]);
      }
    }

    return result;
  }

  /**
   * Shuffle an array in place using Fisher-Yates algorithm
   */
  shuffle<T>(array: T[]): T[] {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  /**
   * Create a shuffled copy of an array
   */
  shuffled<T>(array: readonly T[]): T[] {
    return this.shuffle([...array]);
  }

  /**
   * Weighted random selection from an array of { item, weight } objects
   */
  pickWeighted<T>(items: readonly { item: T; weight: number }[]): T {
    if (items.length === 0) {
      throw new Error("Cannot pick from empty weighted array");
    }

    const totalWeight = items.reduce((sum, { weight }) => sum + weight, 0);
    if (totalWeight <= 0) {
      throw new Error("Total weight must be positive");
    }

    let random = this.next() * totalWeight;
    for (const { item, weight } of items) {
      random -= weight;
      if (random <= 0) {
        return item;
      }
    }

    // Fallback to last item (shouldn't happen with proper weights)
    return items[items.length - 1].item;
  }

  /**
   * Weighted random selection using a map of weights
   */
  pickWeightedMap<K extends string | number>(weights: Record<K, number>): K {
    const entries = Object.entries(weights) as [K, number][];
    const items = entries.map(([item, weight]) => ({ item, weight }));
    return this.pickWeighted(items);
  }

  /**
   * Generate a random gaussian (normal) distributed number
   * Uses Box-Muller transform
   */
  nextGaussian(mean = 0, stdDev = 1): number {
    const u1 = this.next();
    const u2 = this.next();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return z0 * stdDev + mean;
  }

  /**
   * Generate a UUID v4 (random)
   */
  uuid(): string {
    const hex = "0123456789abcdef";
    let result = "";

    for (let i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) {
        result += "-";
      } else if (i === 14) {
        result += "4"; // Version 4
      } else if (i === 19) {
        result += hex[(this.nextInt(0, 15) & 0x3) | 0x8]; // Variant
      } else {
        result += hex[this.nextInt(0, 15)];
      }
    }

    return result;
  }

  /**
   * Roll dice: e.g., roll(3, 6) rolls 3d6
   */
  roll(count: number, sides: number): number {
    let total = 0;
    for (let i = 0; i < count; i++) {
      total += this.nextInt(1, sides);
    }
    return total;
  }
}

// Global seeded random instance for the simulation
let globalRandom: SeededRandom | null = null;

/**
 * Get the global seeded random instance
 */
export function getGlobalRandom(): SeededRandom {
  if (!globalRandom) {
    globalRandom = new SeededRandom(12345);
  }
  return globalRandom;
}

/**
 * Set the global seed for all simulation RNG
 */
export function setGlobalSeed(seed: number): void {
  globalRandom = new SeededRandom(seed);
}

/**
 * Create a replacement for Math.random that uses the global seeded random
 */
export function createSeededMathRandom(): () => number {
  return () => getGlobalRandom().next();
}

export default SeededRandom;
