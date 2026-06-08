/**
 * Highway Polyline: continuous curve representation for Phase A (eev7 spec)
 * Represents highways as continuous curves before discretization.
 */

import type { Vec2, GeneratorSettings } from './types';
import { SeededRNG } from './utils/rng';
import { degToRad, normalizeAngle } from './utils/orbitAngles';

export interface HighwayPolyline {
  id: string;
  points: Vec2[];  // Continuous curve points
  type: 'ring' | 'spoke' | 'bridge' | 'loop';
  wedgeIndex?: number;  // For spoke types (0=STR, 1=DEX, 2=INT)
  ringIndex?: number;   // For ring types
}

export interface HighwayNetworkGeometry {
  polylines: HighwayPolyline[];
  junctions: Map<string, Vec2>;  // junction id -> position
  polylineConnections: Map<string, string[]>;  // polyline id -> connected polyline ids
}

/**
 * Build continuous highway geometry (Phase A - eev7 spec).
 * Creates polylines for rings, spokes, and bridges without creating nodes yet.
 */
export function buildHighwayGeometry(
  settings: GeneratorSettings,
  rng: SeededRNG
): HighwayNetworkGeometry {
  const polylines: HighwayPolyline[] = [];
  const junctions = new Map<string, Vec2>();
  const polylineConnections = new Map<string, string[]>();

  const { ringRadii, spokesPerWedge } = settings;
  const wedges = [
    { name: 'STR', centerAngle: 225 },
    { name: 'DEX', centerAngle: 315 },
    { name: 'INT', centerAngle: 90 },
  ];

  const wedgeAngleSpan = 120;

  // Build ring polylines
  for (let r = 0; r < ringRadii.length; r++) {
    const radius = ringRadii[r];
    const polyline: HighwayPolyline = {
      id: `ring_${r}`,
      type: 'ring',
      ringIndex: r,
      points: generateRingPoints(radius, wedges, spokesPerWedge, rng),
    };
    polylines.push(polyline);
  }

  // Build spoke polylines (from center to each ring intersection)
  for (let w = 0; w < wedges.length; w++) {
    const wedge = wedges[w];
    const startAngle = wedge.centerAngle - wedgeAngleSpan / 2;

    for (let s = 0; s < spokesPerWedge; s++) {
      const t = (s + 0.5) / spokesPerWedge;
      const baseAngle = startAngle + t * wedgeAngleSpan;
      const jitter = (rng.next() - 0.5) * 10;
      const angle = normalizeAngle(baseAngle + jitter);

      const spokePoints: Vec2[] = [{ x: 0, y: 0 }]; // Start at center
      for (let r = 0; r < ringRadii.length; r++) {
        const radius = ringRadii[r];
        spokePoints.push({
          x: radius * Math.cos(degToRad(angle)),
          y: radius * Math.sin(degToRad(angle)),
        });
      }

      const polyline: HighwayPolyline = {
        id: `spoke_${w}_${s}`,
        type: 'spoke',
        wedgeIndex: w,
        points: spokePoints,
      };
      polylines.push(polyline);
    }
  }

  // Add diagonal bridges (with some randomness)
  const bridgeCount = settings.diagonalBridgeCount ?? 4;
  for (let i = 0; i < bridgeCount; i++) {
    // Simple bridge: connect two random points on different rings
    if (ringRadii.length < 2) break;
    const r1 = rng.nextInt(0, ringRadii.length - 1);
    let r2 = rng.nextInt(0, ringRadii.length - 1);
    while (r2 === r1 && ringRadii.length > 1) {
      r2 = rng.nextInt(0, ringRadii.length - 1);
    }

    const angle1 = rng.next() * 360;
    const angle2 = normalizeAngle(angle1 + 45 + (rng.next() - 0.5) * 30);

    const polyline: HighwayPolyline = {
      id: `bridge_${i}`,
      type: 'bridge',
      points: [
        {
          x: ringRadii[r1] * Math.cos(degToRad(angle1)),
          y: ringRadii[r1] * Math.sin(degToRad(angle1)),
        },
        {
          x: ringRadii[r2] * Math.cos(degToRad(angle2)),
          y: ringRadii[r2] * Math.sin(degToRad(angle2)),
        },
      ],
    };
    polylines.push(polyline);
  }

  // Identify junctions (where polylines intersect)
  for (let i = 0; i < polylines.length; i++) {
    const p1 = polylines[i];
    const connections: string[] = [];

    for (let j = i + 1; j < polylines.length; j++) {
      const p2 = polylines[j];
      const junction = findPolylineIntersection(p1, p2, 50); // 50 unit tolerance
      if (junction) {
        const jid = `junction_${i}_${j}`;
        junctions.set(jid, junction);
        connections.push(p2.id);
        const p2Connections = polylineConnections.get(p2.id) ?? [];
        p2Connections.push(p1.id);
        polylineConnections.set(p2.id, p2Connections);
      }
    }
    if (connections.length > 0) {
      polylineConnections.set(p1.id, connections);
    }
  }

  return { polylines, junctions, polylineConnections };
}

/**
 * Generate points for a ring polyline (not perfectly circular, allow gaps).
 */
function generateRingPoints(
  radius: number,
  wedges: Array<{ centerAngle: number }>,
  spokesPerWedge: number,
  rng: SeededRNG
): Vec2[] {
  const points: Vec2[] = [];
  const stepDeg = 5; // Approximate step size in degrees

  for (let i = 0; i < 360; i += stepDeg) {
    // Add some variation to make it not perfectly circular
    const angle = i + (rng.next() - 0.5) * 2;
    points.push({
      x: radius * Math.cos(degToRad(angle)),
      y: radius * Math.sin(degToRad(angle)),
    });
  }

  return points;
}

/**
 * Find intersection point between two polylines (within tolerance).
 */
function findPolylineIntersection(
  p1: HighwayPolyline,
  p2: HighwayPolyline,
  tolerance: number
): Vec2 | null {
  for (const pt1 of p1.points) {
    for (const pt2 of p2.points) {
      const dist = Math.hypot(pt1.x - pt2.x, pt1.y - pt2.y);
      if (dist < tolerance) {
        // Return average position
        return {
          x: (pt1.x + pt2.x) / 2,
          y: (pt1.y + pt2.y) / 2,
        };
      }
    }
  }
  return null;
}


