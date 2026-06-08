/**
 * Phase G: Relaxation pass (group-level only)
 * Repels cluster footprints from each other and from highway corridors,
 * while keeping clusters tethered to their anchors.
 */

import type { PoeTree, PoeTreeGroup, Vec2, GeneratorSettings } from './types';

export interface RelaxationOptions {
  iterations?: number;
  maxStep?: number;
  corridorRadius?: number;
  treeRadius?: number;
}

/**
 * Relaxation pass: group-level position adjustment.
 * Repels clusters from each other and from highway corridors.
 */
export function relaxGroupPositions(
  tree: PoeTree,
  settings: GeneratorSettings,
  anchorMap: Map<number, Vec2> // groupId -> anchor position (keeps clusters tethered)
): void {
  const iterations = settings.relaxIterations ?? 28;
  const maxStep = settings.relaxMaxStep ?? 50;
  const corridorRadius = settings.corridorRadius ?? 320;
  const treeRadius = settings.treeRadius ?? 11000;

  // Only relax cluster groups (not highway groups at orbit 0)
  const clusterGroups: Array<{ id: number; group: PoeTreeGroup; anchor?: Vec2 }> = [];
  
  for (const [groupIdStr, group] of Object.entries(tree.groups)) {
    const groupId = parseInt(groupIdStr);
    // Skip highway groups (they're at individual node positions)
    if (groupId === 0 || group.orbits.includes(0)) continue;
    
    clusterGroups.push({
      id: groupId,
      group,
      anchor: anchorMap.get(groupId),
    });
  }

  if (clusterGroups.length === 0) return;

  // Estimate footprint radius for each cluster (based on max orbit)
  const getFootprintRadius = (group: PoeTreeGroup): number => {
    const maxOrbit = Math.max(...(group.orbits || [1]));
    const orbitRadius = tree.constants.orbitRadii[maxOrbit] || 162;
    return orbitRadius * 1.5; // Add padding
  };

  // Relaxation loop
  const DAMPING = 0.85;
  const CLUSTER_REPEL = 0.1;
  const CORRIDOR_REPEL = 0.15;
  const ANCHOR_SPRING = 0.05;

  for (let iter = 0; iter < iterations; iter++) {
    const positions = new Map<number, { x: number; y: number; vx: number; vy: number; radius: number }>();

    // Initialize positions with velocities
    for (const { id, group, anchor } of clusterGroups) {
      positions.set(id, {
        x: group.x,
        y: group.y,
        vx: 0,
        vy: 0,
        radius: getFootprintRadius(group),
      });
    }

    // Compute repulsion forces
    for (const [idA, posA] of positions.entries()) {
      // Cluster-cluster repulsion
      for (const [idB, posB] of positions.entries()) {
        if (idA >= idB) continue;

        const dx = posA.x - posB.x;
        const dy = posA.y - posB.y;
        const dist = Math.hypot(dx, dy);
        const minDist = posA.radius + posB.radius + 100; // Minimum spacing

        if (dist < minDist && dist > 0.001) {
          const force = CLUSTER_REPEL * (minDist - dist) / dist;
          posA.vx += dx * force;
          posA.vy += dy * force;
          posB.vx -= dx * force;
          posB.vy -= dy * force;
        }
      }

      // Highway corridor repulsion (simplified: repel from origin/center)
      // In a full implementation, we'd check distance to actual highway polylines
      const distFromCenter = Math.hypot(posA.x, posA.y);
      const minDistFromHighway = posA.radius + corridorRadius;
      
      // Simplified: if too close to center, push outward
      if (distFromCenter < minDistFromHighway && distFromCenter > 0.001) {
        const force = CORRIDOR_REPEL * (minDistFromHighway - distFromCenter) / distFromCenter;
        posA.vx += (posA.x / distFromCenter) * force;
        posA.vy += (posA.y / distFromCenter) * force;
      }

      // Anchor spring (keep clusters tethered to their anchors)
      const clusterInfo = clusterGroups.find(c => c.id === idA);
      if (clusterInfo?.anchor) {
        const anchor = clusterInfo.anchor;
        const dx = posA.x - anchor.x;
        const dy = posA.y - anchor.y;
        const dist = Math.hypot(dx, dy);
        
        // Spring back toward anchor if drifted too far
        if (dist > 200) {
          const force = ANCHOR_SPRING * dist;
          posA.vx -= (dx / dist) * force;
          posA.vy -= (dy / dist) * force;
        }
      }
    }

    // Apply velocities with damping and constraints
    for (const [id, pos] of positions.entries()) {
      // Damping
      pos.vx *= DAMPING;
      pos.vy *= DAMPING;

      // Clamp step size
      const stepSize = Math.hypot(pos.vx, pos.vy);
      if (stepSize > maxStep) {
        const scale = maxStep / stepSize;
        pos.vx *= scale;
        pos.vy *= scale;
      }

      // Update position
      let newX = pos.x + pos.vx;
      let newY = pos.y + pos.vy;

      // Boundary constraint
      const distFromCenter = Math.hypot(newX, newY);
      const maxDist = treeRadius - 500;
      if (distFromCenter > maxDist) {
        const scale = maxDist / distFromCenter;
        newX *= scale;
        newY *= scale;
      }

      // Update group position
      const group = tree.groups[String(id)];
      if (group) {
        group.x = Math.round(newX);
        group.y = Math.round(newY);
      }
    }
  }
}




