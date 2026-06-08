/**
 * Orbit angle utilities for PoE-like tree generation.
 * Must match the angle table used by poeTreeParser.v2
 */

/**
 * Compute orbit angle lookup tables for all orbits.
 * Special handling for orbits with 16 and 40 skills (PoE uses non-uniform angles).
 */
export function computeOrbitAngles(skillsPerOrbit: number[]): Record<number, number[]> {
  const degrees: Record<number, number[]> = {};

  for (let orbit = 0; orbit < skillsPerOrbit.length; orbit++) {
    const skills = skillsPerOrbit[orbit];
    degrees[orbit] = [];

    // Special case: 16 slots uses PoE's non-uniform angles
    if (skills === 16) {
      degrees[orbit] = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
      continue;
    }

    // Special case: 40 slots uses PoE's non-uniform angles
    if (skills === 40) {
      degrees[orbit] = [
        0, 10, 20, 30, 40, 45, 50, 60, 70, 80,
        90, 100, 110, 120, 130, 135, 140, 150, 160, 170,
        180, 190, 200, 210, 220, 225, 230, 240, 250, 260,
        270, 280, 290, 300, 310, 315, 320, 330, 340, 350
      ];
      continue;
    }

    // Regular uniform distribution
    const step = 360 / skills;
    for (let i = 0; i < skills; i++) {
      degrees[orbit].push(i * step);
    }
  }

  return degrees;
}

/**
 * Find the closest orbitIndex for a given angle (in degrees) on a specific orbit.
 * Handles wraparound (360° = 0°).
 */
export function closestOrbitIndex(orbitAngles: number[], angleDeg: number): number {
  // Normalize angle to [0, 360)
  let a = angleDeg % 360;
  if (a < 0) a += 360;

  let best = 0;
  let bestDiff = Infinity;

  for (let i = 0; i < orbitAngles.length; i++) {
    const d = Math.abs(orbitAngles[i] - a);
    // Consider wraparound distance
    const diff = Math.min(d, 360 - d);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }

  return best;
}

/**
 * Convert degrees to radians.
 */
export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Convert radians to degrees.
 */
export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Normalize angle to [0, 360) range.
 */
export function normalizeAngle(angleDeg: number): number {
  let a = angleDeg % 360;
  if (a < 0) a += 360;
  return a;
}

/**
 * Get angle in degrees from point A to point B.
 */
export function angleBetweenPoints(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return radToDeg(Math.atan2(dy, dx));
}
