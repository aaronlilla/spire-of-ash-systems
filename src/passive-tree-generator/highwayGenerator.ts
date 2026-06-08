/**
 * Highway Network Generator: creates a round-ish PoE-style travel node network
 * with 3 wedges (STR, DEX, INT) connected by rings and spokes.
 */

import type { TravelNode, Vec2, NodeArchetype, GeneratorSettings } from './types';
import { degToRad, normalizeAngle } from './utils/orbitAngles';
import { SeededRNG } from './utils/rng';

export interface HighwayNetwork {
  nodes: Map<string, TravelNode>;
  startNodeId: string;
}

/**
 * Generate a highway network with round-ish layout and 3 wedges.
 */
export function generateHighwayNetwork(
  settings: GeneratorSettings,
  rng: SeededRNG
): HighwayNetwork {
  const nodes = new Map<string, TravelNode>();
  let nodeIdCounter = 0;

  // Spatial merge to prevent near-duplicate nodes when multiple arc builders
  // land in the same place (this was a major source of "double lines" and
  // microscopic overlaps).
  const mergeDist = Math.max(6, settings.minNodeDist * 0.25);
  const cellSize = mergeDist;
  const grid = new Map<string, string[]>(); // cellKey -> node ids

  function cellKey(p: Vec2): string {
    const cx = Math.floor(p.x / cellSize);
    const cy = Math.floor(p.y / cellSize);
    return `${cx},${cy}`;
  }

  function nearbyNode(pos: Vec2): TravelNode | null {
    const cx = Math.floor(pos.x / cellSize);
    const cy = Math.floor(pos.y / cellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const key = `${cx + dx},${cy + dy}`;
        const bucket = grid.get(key);
        if (!bucket) continue;
        for (const id of bucket) {
          const n = nodes.get(id);
          if (!n) continue;
          const d = Math.hypot(n.pos.x - pos.x, n.pos.y - pos.y);
          if (d <= mergeDist) return n;
        }
      }
    }
    return null;
  }

  const createNode = (pos: Vec2, stat: NodeArchetype): TravelNode => {
    const id = `HW_${nodeIdCounter++}`;
    const node: TravelNode = {
      id,
      pos,
      stat,
      neighbors: [],
    };
    nodes.set(id, node);
    const k = cellKey(pos);
    const bucket = grid.get(k) ?? [];
    bucket.push(id);
    grid.set(k, bucket);
    return node;
  };

  const getOrCreateNode = (pos: Vec2, stat: NodeArchetype): TravelNode => {
    const found = nearbyNode(pos);
    if (found) return found;
    return createNode(pos, stat);
  };

  const addEdge = (a: TravelNode, b: TravelNode) => {
    if (!a.neighbors.includes(b.id)) a.neighbors.push(b.id);
    if (!b.neighbors.includes(a.id)) b.neighbors.push(a.id);
  };

  // Create center start node
  const startNode = createNode({ x: 0, y: 0 }, 'TRAVEL_MIX');

  // Wedge definitions (angle ranges in degrees)
  const wedges = [
    { name: 'STR', centerAngle: 225, stat: 'TRAVEL_STR' as NodeArchetype },
    { name: 'DEX', centerAngle: 315, stat: 'TRAVEL_DEX' as NodeArchetype },
    { name: 'INT', centerAngle: 90, stat: 'TRAVEL_INT' as NodeArchetype },
  ];

  const { ringRadii, spokesPerWedge, travelSpacing, bridgeChance } = settings;

  // Calculate angle range per wedge (360 / 3 = 120 degrees)
  const wedgeAngleSpan = 120;

  // Build spokes for each wedge
  const spokeNodes: TravelNode[][][] = []; // [wedgeIdx][spokeIdx][ringIdx]

  for (let w = 0; w < wedges.length; w++) {
    const wedge = wedges[w];
    spokeNodes[w] = [];

    // Generate spoke angles within the wedge
    const spokeAngles: number[] = [];
    const startAngle = wedge.centerAngle - wedgeAngleSpan / 2;

    for (let s = 0; s < spokesPerWedge; s++) {
      // Distribute spokes evenly with small random jitter
      const t = (s + 0.5) / spokesPerWedge;
      const baseAngle = startAngle + t * wedgeAngleSpan;
      const jitter = (rng.next() - 0.5) * 10; // ±5 degrees
      spokeAngles.push(normalizeAngle(baseAngle + jitter));
    }

    // Create nodes along each spoke
    for (let s = 0; s < spokeAngles.length; s++) {
      const angle = spokeAngles[s];
      const rad = degToRad(angle);
      spokeNodes[w][s] = [];

      let prevNode = startNode;

      for (let r = 0; r < ringRadii.length; r++) {
        const radius = ringRadii[r];
        const pos: Vec2 = {
          x: radius * Math.cos(rad),
          y: radius * Math.sin(rad),
        };

        // Determine stat based on wedge (with gradient blending at boundaries)
        const stat = computeWedgeStat(angle, wedges, rng);
        const node = getOrCreateNode(pos, stat);
        spokeNodes[w][s][r] = node;

        // Connect to previous node along spoke (or start node)
        if (r === 0) {
          // First ring connects to center
          insertTravelStubs(prevNode, node, travelSpacing, nodes, getOrCreateNode);
        } else {
          insertTravelStubs(spokeNodes[w][s][r - 1], node, travelSpacing, nodes, getOrCreateNode);
        }
      }
    }
  }

  // Build ring arcs (connect adjacent spokes)
  for (let r = 0; r < ringRadii.length; r++) {
    const ringRadius = ringRadii[r];
    const arcStepDeg = (travelSpacing / ringRadius) * (180 / Math.PI);

    // For each wedge, connect spokes around the ring
    for (let w = 0; w < wedges.length; w++) {
      for (let s = 0; s < spokesPerWedge - 1; s++) {
        const nodeA = spokeNodes[w][s][r];
        const nodeB = spokeNodes[w][s + 1][r];
        connectArc(nodeA, nodeB, ringRadius, arcStepDeg, nodes, getOrCreateNode, wedges, rng);
      }

      // Connect last spoke of this wedge to first spoke of next wedge
      const nextW = (w + 1) % wedges.length;
      const nodeA = spokeNodes[w][spokesPerWedge - 1][r];
      const nodeB = spokeNodes[nextW][0][r];
      connectArc(nodeA, nodeB, ringRadius, arcStepDeg, nodes, getOrCreateNode, wedges, rng);
    }
  }

  // Add random bridges between rings
  for (let w = 0; w < wedges.length; w++) {
    for (let s = 0; s < spokesPerWedge; s++) {
      for (let r = 0; r < ringRadii.length - 1; r++) {
        if (rng.next() < bridgeChance) {
          const nodeA = spokeNodes[w][s][r];
          const nodeB = spokeNodes[w][s][r + 1];

          // Find nearby spoke in next ring to create diagonal bridge
          const nextSpoke = (s + (rng.next() < 0.5 ? 1 : -1) + spokesPerWedge) % spokesPerWedge;
          const bridgeTarget = spokeNodes[w][nextSpoke][r + 1];

          insertTravelStubs(nodeA, bridgeTarget, travelSpacing, nodes, getOrCreateNode);
        }
      }
    }
  }

  return {
    nodes,
    startNodeId: startNode.id,
  };
}

/**
 * Compute stat for a node based on its angle and wedge boundaries.
 * Uses smooth blending at wedge boundaries.
 */
function computeWedgeStat(
  angleDeg: number,
  wedges: Array<{ centerAngle: number; stat: NodeArchetype }>,
  rng: SeededRNG
): NodeArchetype {
  // Find closest wedge
  let closestWedge = wedges[0];
  let minDist = Infinity;

  for (const wedge of wedges) {
    const dist = Math.abs(normalizeAngle(angleDeg - wedge.centerAngle + 180) - 180);
    if (dist < minDist) {
      minDist = dist;
      closestWedge = wedge;
    }
  }

  // If we're close to wedge center (within 40 degrees), use pure stat
  if (minDist < 40) {
    return closestWedge.stat;
  }

  // Otherwise blend with TRAVEL_MIX or adjacent wedge
  return rng.next() < 0.5 ? closestWedge.stat : 'TRAVEL_MIX';
}

/**
 * Connect two nodes along an arc with intermediate travel nodes.
 */
function connectArc(
  nodeA: TravelNode,
  nodeB: TravelNode,
  radius: number,
  arcStepDeg: number,
  nodes: Map<string, TravelNode>,
  createNode: (pos: Vec2, stat: NodeArchetype) => TravelNode,
  wedges: Array<{ centerAngle: number; stat: NodeArchetype }>,
  rng: SeededRNG
) {
  const angleA = Math.atan2(nodeA.pos.y, nodeA.pos.x);
  const angleB = Math.atan2(nodeB.pos.y, nodeB.pos.x);

  let angleDiff = angleB - angleA;
  // Handle wraparound
  if (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
  if (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;

  const steps = Math.max(1, Math.floor(Math.abs(angleDiff) / degToRad(arcStepDeg)));

  let prevNode = nodeA;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const angle = angleA + t * angleDiff;
    const pos: Vec2 = {
      x: radius * Math.cos(angle),
      y: radius * Math.sin(angle),
    };

    const angleDeg = normalizeAngle((angle * 180) / Math.PI);
    const stat = computeWedgeStat(angleDeg, wedges, rng);
    const node = createNode(pos, stat);

    prevNode.neighbors.push(node.id);
    node.neighbors.push(prevNode.id);
    prevNode = node;
  }

  // Connect last node to nodeB
  prevNode.neighbors.push(nodeB.id);
  nodeB.neighbors.push(prevNode.id);
}

/**
 * Insert travel stub nodes between two nodes if distance exceeds spacing.
 */
function insertTravelStubs(
  nodeA: TravelNode,
  nodeB: TravelNode,
  spacing: number,
  nodes: Map<string, TravelNode>,
  createNode: (pos: Vec2, stat: NodeArchetype) => TravelNode
) {
  const dx = nodeB.pos.x - nodeA.pos.x;
  const dy = nodeB.pos.y - nodeA.pos.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= spacing * 1.5) {
    // Direct connection
    nodeA.neighbors.push(nodeB.id);
    nodeB.neighbors.push(nodeA.id);
    return;
  }

  // Insert intermediate nodes
  const steps = Math.ceil(dist / spacing);
  let prevNode = nodeA;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const pos: Vec2 = {
      x: nodeA.pos.x + dx * t,
      y: nodeA.pos.y + dy * t,
    };

    // Use same stat as nodeA (travel nodes are boring)
    const node = createNode(pos, nodeA.stat);

    prevNode.neighbors.push(node.id);
    node.neighbors.push(prevNode.id);
    prevNode = node;
  }

  // Connect last stub to nodeB
  prevNode.neighbors.push(nodeB.id);
  nodeB.neighbors.push(prevNode.id);
}
