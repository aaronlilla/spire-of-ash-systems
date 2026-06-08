/**
 * Node Pruning: Phase F implementation (eev7 spec)
 * Removes useless degree-2 travel nodes that are not junctions, anchors, or corners.
 */

import type { TravelNode, Vec2, GeneratorSettings } from './types';
import { angleBetweenPoints, normalizeAngle } from './utils/orbitAngles';

/**
 * Phase F: Prune useless highway nodes.
 * A degree-2 travel node is removable if:
 * - not junction
 * - not anchor
 * - not corner
 * - near-collinear with neighbors (< pruneAngleDeg)
 * - merge keeps edge lengths <= maxEdgeLen
 */
export function pruneUselessNodes(
  nodes: Map<string, TravelNode>,
  settings: GeneratorSettings
): Map<string, TravelNode> {
  const prunedNodes = new Map<string, TravelNode>(nodes);
  const pruneAngleDeg = settings.pruneAngleDeg ?? 8;
  const maxEdgeLen = settings.maxEdgeLen ?? 750;

  let changed = true;
  let iterations = 0;
  const maxIterations = 10; // Prevent infinite loops

  while (changed && iterations < maxIterations) {
    changed = false;
    iterations++;

    const toRemove: string[] = [];

    for (const [nodeId, node] of prunedNodes.entries()) {
      // Only consider degree-2 nodes
      if (node.neighbors.length !== 2) continue;

      // Don't prune if it's a junction, anchor, or corner
      if (node.role === 'junction' || node.role === 'anchor' || node.role === 'corner') {
        continue;
      }

      // Get neighbors
      const neighborA = prunedNodes.get(node.neighbors[0]);
      const neighborB = prunedNodes.get(node.neighbors[1]);

      if (!neighborA || !neighborB) continue;

      // Check if near-collinear (angle between segments < threshold)
      const angle1 = angleBetweenPoints(neighborA.pos.x, neighborA.pos.y, node.pos.x, node.pos.y);
      const angle2 = angleBetweenPoints(node.pos.x, node.pos.y, neighborB.pos.x, neighborB.pos.y);
      const turnAngle = Math.abs(normalizeAngle(angle2 - angle1));
      const actualTurn = turnAngle > 180 ? 360 - turnAngle : turnAngle;

      if (actualTurn > pruneAngleDeg) continue; // Not collinear enough

      // Check if merge would keep edge length <= maxEdgeLen
      const mergedEdgeLen = Math.hypot(
        neighborB.pos.x - neighborA.pos.x,
        neighborB.pos.y - neighborA.pos.y
      );

      if (mergedEdgeLen > maxEdgeLen) continue; // Would create too long edge

      // Safe to remove - merge edges
      toRemove.push(nodeId);

      // Remove node from neighbor lists and connect neighbors directly
      neighborA.neighbors = neighborA.neighbors.filter(id => id !== nodeId);
      neighborB.neighbors = neighborB.neighbors.filter(id => id !== nodeId);

      if (!neighborA.neighbors.includes(neighborB.id)) {
        neighborA.neighbors.push(neighborB.id);
        neighborB.neighbors.push(neighborA.id);
      }

      changed = true;
    }

    // Remove pruned nodes
    for (const nodeId of toRemove) {
      prunedNodes.delete(nodeId);
    }
  }

  return prunedNodes;
}

/**
 * Count removable nodes (for statistics).
 */
export function countRemovableNodes(nodes: Map<string, TravelNode>, settings: GeneratorSettings): number {
  const pruneAngleDeg = settings.pruneAngleDeg ?? 8;
  const maxEdgeLen = settings.maxEdgeLen ?? 750;
  let count = 0;

  for (const node of nodes.values()) {
    if (node.neighbors.length !== 2) continue;
    if (node.role === 'junction' || node.role === 'anchor' || node.role === 'corner') continue;

    const neighborA = nodes.get(node.neighbors[0]);
    const neighborB = nodes.get(node.neighbors[1]);
    if (!neighborA || !neighborB) continue;

    const angle1 = angleBetweenPoints(neighborA.pos.x, neighborA.pos.y, node.pos.x, node.pos.y);
    const angle2 = angleBetweenPoints(node.pos.x, node.pos.y, neighborB.pos.x, neighborB.pos.y);
    const turnAngle = Math.abs(normalizeAngle(angle2 - angle1));
    const actualTurn = turnAngle > 180 ? 360 - turnAngle : turnAngle;

    if (actualTurn > pruneAngleDeg) continue;

    const mergedEdgeLen = Math.hypot(
      neighborB.pos.x - neighborA.pos.x,
      neighborB.pos.y - neighborA.pos.y
    );

    if (mergedEdgeLen > maxEdgeLen) continue;

    count++;
  }

  return count;
}




