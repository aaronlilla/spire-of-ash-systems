/**
 * Anchored Cluster Placement: attaches prefab clusters to highway nodes
 * with proper orientation and collision avoidance.
 */

import type {
  Prefab,
  TravelNode,
  Vec2,
  GeneratorSettings,
  ClusterPlacement,
  CompiledPrefab,
} from './types';
import { compilePrefab, createPrefabGroup } from './prefabCompiler';
import { angleBetweenPoints, degToRad, normalizeAngle } from './utils/orbitAngles';
import { SeededRNG } from './utils/rng';

export interface ClusterPlacementContext {
  highwayNodes: Map<string, TravelNode>;
  placements: ClusterPlacement[];
  prefabs: Prefab[];
  settings: GeneratorSettings;
  orbitRadii: number[];
  orbitAngles: Record<number, number[]>;
  rng: SeededRNG;
}

/**
 * Place clusters along the highway network.
 */
export function placeClusters(context: ClusterPlacementContext): ClusterPlacement[] {
  const { highwayNodes, settings, rng, prefabs } = context;
  const placements: ClusterPlacement[] = [];
  const recentPrefabs: string[] = []; // Track recent prefabs for cooldown

  // Build list of eligible attach points
  const attachPoints = buildAttachPointList(highwayNodes, settings);

  let attempts = 0;
  const maxAttempts = settings.targetClusterCount * 3;

  while (placements.length < settings.targetClusterCount && attempts < maxAttempts) {
    attempts++;

    // Pick a random attach point
    const attachNode = rng.choose(attachPoints);
    if (!attachNode) break;

    // Try to place a cluster here
    const placement = tryPlaceCluster(attachNode, context, recentPrefabs);
    if (placement) {
      placements.push(placement);

      // Update prefab cooldown
      recentPrefabs.push(placement.prefabId);
      if (recentPrefabs.length > settings.prefabCooldownWindow) {
        recentPrefabs.shift();
      }

      // Remove attach point and nearby points (enforce spacing)
      removeNearbyAttachPoints(
        attachPoints,
        attachNode,
        settings.minAttachSpacing,
        highwayNodes
      );
    }
  }

  return placements;
}

/**
 * Build list of eligible highway nodes for cluster attachment.
 */
function buildAttachPointList(
  highwayNodes: Map<string, TravelNode>,
  settings: GeneratorSettings
): TravelNode[] {
  const points: TravelNode[] = [];

  for (const node of highwayNodes.values()) {
    // Exclude start node (center)
    if (node.pos.x === 0 && node.pos.y === 0) continue;

    // Exclude major junctions (degree >= 3)
    if (node.neighbors.length >= 3) continue;

    points.push(node);
  }

  return points;
}

/**
 * Try to place a cluster at an attach point.
 */
function tryPlaceCluster(
  attachNode: TravelNode,
  context: ClusterPlacementContext,
  recentPrefabs: string[]
): ClusterPlacement | null {
  const { highwayNodes, placements, prefabs, settings, orbitRadii, orbitAngles, rng } = context;

  // Choose prefab (filter out recently used)
  const availablePrefabs = prefabs.filter((p) => !recentPrefabs.includes(p.id));
  if (availablePrefabs.length === 0) return null;

  const prefab = rng.choose(availablePrefabs);

  // Compute local frame at attach point
  const frame = computeLocalFrame(attachNode, highwayNodes);
  if (!frame) return null;

  // Choose side (left or right) with fewer nearby clusters
  const side = chooseSide(attachNode.pos, frame, placements, rng);

  // Compute cluster group center
  const footprintRadius = orbitRadii[prefab.maxOrbit] + settings.clusterIconPad;
  const groupCenter: Vec2 = {
    x: attachNode.pos.x + side.x * (footprintRadius + settings.attachGap),
    y: attachNode.pos.y + side.y * (footprintRadius + settings.attachGap),
  };

  // Check collision with existing clusters
  if (checkClusterCollision(groupCenter, footprintRadius, placements, orbitRadii, settings)) {
    return null;
  }

  // Orient prefab so socket faces the highway
  const socket = prefab.sockets.find((s) => s.role === 'entry');
  if (!socket) return null;

  const desiredAngle = angleBetweenPoints(groupCenter.x, groupCenter.y, attachNode.pos.x, attachNode.pos.y);
  const rotationDeg = normalizeAngle(desiredAngle - socket.angleDeg);

  // Compile prefab to get actual socket position
  const groupId = placements.length + 1000; // Offset to avoid collision with highway node IDs
  const compiled = compilePrefab(prefab, groupId, groupCenter, rotationDeg, {
    orbitRadii,
    orbitAngles,
  });

  const socketPos = compiled.socketPositions[socket.id];
  if (!socketPos) return null;

  // Check edge length
  const edgeLen = Math.hypot(
    socketPos.x - attachNode.pos.x,
    socketPos.y - attachNode.pos.y
  );

  if (edgeLen > settings.maxEdgeLen) {
    // Try sliding group center inward
    const slideDir: Vec2 = {
      x: attachNode.pos.x - groupCenter.x,
      y: attachNode.pos.y - groupCenter.y,
    };
    const slideDist = Math.hypot(slideDir.x, slideDir.y);
    slideDir.x /= slideDist;
    slideDir.y /= slideDist;

    const slideAmount = edgeLen - settings.maxEdgeLen;
    const newCenter: Vec2 = {
      x: groupCenter.x + slideDir.x * slideAmount,
      y: groupCenter.y + slideDir.y * slideAmount,
    };

    // Check collision again after sliding
    if (checkClusterCollision(newCenter, footprintRadius, placements, orbitRadii, settings)) {
      return null;
    }

    // Update group center
    groupCenter.x = newCenter.x;
    groupCenter.y = newCenter.y;
  }

  // Create placement
  const placement: ClusterPlacement = {
    groupId,
    groupCenter,
    prefabId: prefab.id,
    rotationDeg,
    attachNodeId: attachNode.id,
    socketNodeId: socket.id,
    footprintRadius,
  };

  return placement;
}

/**
 * Compute local coordinate frame at attach point.
 */
function computeLocalFrame(
  attachNode: TravelNode,
  highwayNodes: Map<string, TravelNode>
): { tangent: Vec2; normalL: Vec2; normalR: Vec2 } | null {
  if (attachNode.neighbors.length < 1) return null;

  // Get neighbors
  const neighbors = attachNode.neighbors.map((id) => highwayNodes.get(id)!).filter(Boolean);
  if (neighbors.length === 0) return null;

  let tangent: Vec2;

  if (neighbors.length === 1) {
    // End of highway, use direction from neighbor to attach node
    const n = neighbors[0];
    tangent = {
      x: attachNode.pos.x - n.pos.x,
      y: attachNode.pos.y - n.pos.y,
    };
  } else {
    // Use average direction
    const prev = neighbors[0];
    const next = neighbors[1];
    tangent = {
      x: next.pos.x - prev.pos.x,
      y: next.pos.y - prev.pos.y,
    };
  }

  // Normalize tangent
  const len = Math.hypot(tangent.x, tangent.y);
  tangent.x /= len;
  tangent.y /= len;

  // Compute normals (perpendicular to tangent)
  const normalL: Vec2 = { x: -tangent.y, y: tangent.x };
  const normalR: Vec2 = { x: tangent.y, y: -tangent.x };

  return { tangent, normalL, normalR };
}

/**
 * Choose side (left or right) for cluster placement.
 */
function chooseSide(
  attachPos: Vec2,
  frame: { normalL: Vec2; normalR: Vec2 },
  placements: ClusterPlacement[],
  rng: SeededRNG
): Vec2 {
  // Count nearby clusters on each side
  const checkRadius = 500;
  let leftCount = 0;
  let rightCount = 0;

  for (const placement of placements) {
    const dx = placement.groupCenter.x - attachPos.x;
    const dy = placement.groupCenter.y - attachPos.y;
    const dist = Math.hypot(dx, dy);

    if (dist < checkRadius) {
      // Determine which side
      const dot = dx * frame.normalL.x + dy * frame.normalL.y;
      if (dot > 0) leftCount++;
      else rightCount++;
    }
  }

  // Prefer side with fewer clusters
  if (leftCount < rightCount) return frame.normalL;
  if (rightCount < leftCount) return frame.normalR;

  // Equal, choose randomly
  return rng.next() < 0.5 ? frame.normalL : frame.normalR;
}

/**
 * Check if cluster footprint collides with existing clusters.
 */
function checkClusterCollision(
  center: Vec2,
  radius: number,
  placements: ClusterPlacement[],
  orbitRadii: number[],
  settings: GeneratorSettings
): boolean {
  for (const placement of placements) {
    // Use the recorded footprint radius of the already-placed cluster.
    // (Older versions used a hardcoded estimate, which caused overlaps.)
    const otherRadius = placement.footprintRadius ?? 200;

    const dx = center.x - placement.groupCenter.x;
    const dy = center.y - placement.groupCenter.y;
    const dist = Math.hypot(dx, dy);

    const minDist = radius + otherRadius + settings.clusterSpacing;
    if (dist < minDist) return true;
  }

  return false;
}

/**
 * Remove attach points near a placed cluster.
 */
function removeNearbyAttachPoints(
  attachPoints: TravelNode[],
  placedNode: TravelNode,
  minSpacing: number,
  highwayNodes: Map<string, TravelNode>
) {
  // BFS to find nodes within minSpacing along highway
  const visited = new Set<string>();
  const queue: Array<{ node: TravelNode; dist: number }> = [{ node: placedNode, dist: 0 }];

  while (queue.length > 0) {
    const { node, dist } = queue.shift()!;
    if (visited.has(node.id)) continue;
    visited.add(node.id);

    // Remove from attach points
    const idx = attachPoints.findIndex((n) => n.id === node.id);
    if (idx !== -1) attachPoints.splice(idx, 1);

    // Continue BFS if within spacing
    if (dist < minSpacing) {
      for (const neighborId of node.neighbors) {
        const neighbor = highwayNodes.get(neighborId);
        if (!neighbor || visited.has(neighborId)) continue;

        const edgeDist = Math.hypot(
          neighbor.pos.x - node.pos.x,
          neighbor.pos.y - node.pos.y
        );
        queue.push({ node: neighbor, dist: dist + edgeDist });
      }
    }
  }
}
