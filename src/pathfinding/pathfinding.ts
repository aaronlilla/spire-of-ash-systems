/**
 * Pathfinding utilities for passive trees
 *
 * Uses Dijkstra's algorithm to find shortest paths
 */

import type { BakedTree } from './tree';
import { neighbors } from './tree';

export interface PathResult {
  path: string[];
  cost: number;
}

/**
 * Find shortest path from any allocated node to target node
 */
export function findShortestPath(
  tree: BakedTree,
  allocatedNodeIds: Set<string>,
  targetNodeId: string
): PathResult | null {
  if (allocatedNodeIds.has(targetNodeId)) {
    return { path: [targetNodeId], cost: 0 };
  }

  // Dijkstra's algorithm
  const distances: Record<string, number> = {};
  const previous: Record<string, string | null> = {};
  const unvisited = new Set<string>();

  // Initialize
  for (const nodeId of Object.keys(tree.nodesById)) {
    distances[nodeId] = Infinity;
    previous[nodeId] = null;
    unvisited.add(nodeId);
  }

  // Set distance to 0 for all allocated nodes (multi-source Dijkstra)
  for (const nodeId of allocatedNodeIds) {
    distances[nodeId] = 0;
  }

  while (unvisited.size > 0) {
    // Find node with minimum distance
    let current: string | null = null;
    let minDist = Infinity;
    for (const nodeId of unvisited) {
      if (distances[nodeId] < minDist) {
        minDist = distances[nodeId];
        current = nodeId;
      }
    }

    if (current === null || distances[current] === Infinity) {
      // No path found
      break;
    }

    unvisited.delete(current);

    // If we reached the target, reconstruct path
    if (current === targetNodeId) {
      const path: string[] = [];
      let node: string | null = current;
      while (node !== null) {
        path.unshift(node);
        node = previous[node];
        // Stop if we hit an allocated node (we don't need to show the full path through allocated nodes)
        if (node && allocatedNodeIds.has(node)) {
          break;
        }
      }
      return { path, cost: distances[current] };
    }

    // Update neighbors
    for (const neighbor of neighbors(tree, current)) {
      if (!unvisited.has(neighbor)) continue;

      const node = tree.nodesById[neighbor];
      const cost = node?.kind === 'travel' ? 0 : 1;
      const newDist = distances[current] + cost;

      if (newDist < distances[neighbor]) {
        distances[neighbor] = newDist;
        previous[neighbor] = current;
      }
    }
  }

  return null; // No path found
}
