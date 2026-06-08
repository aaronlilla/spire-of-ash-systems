/**
 * Tree validation and auto-fix utilities.
 * Enhanced for eev7 spec with GenLog structure and failure reason tracking.
 */

import type { PoeTree, PoeTreeNode, Vec2, GenerationStats } from './types';
import { computeOrbitAngles, degToRad } from './utils/orbitAngles';

export type ValidationWarning =
  | { type: "LONG_EDGE"; a: string; b: string; len: number }
  | { type: "CLOSE_PAIR"; a: string; b: string; dist: number }
  | { type: "SLOT_COLLISION"; group: number; orbit: number; orbitIndex: number; nodes: string[] }
  | { type: "DISCONNECTED"; unreachableCount: number };

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: ValidationWarning[];
  stats: GenerationStats;
  // Enhanced metrics from eev7 spec
  edgeCount: number;
  maxEdge: { a: string; b: string; len: number } | null;
  minPair: { a: string; b: string; dist: number } | null;
}

/**
 * Compute node positions for validation (matching renderer logic).
 */
function computeNodePositions(tree: PoeTree): Map<string, Vec2> {
  const positions = new Map<string, Vec2>();
  const { nodes, groups, constants } = tree;
  const { orbitRadii, skillsPerOrbit } = constants;
  const orbitAngles = computeOrbitAngles(skillsPerOrbit);

  for (const [nodeId, node] of Object.entries(nodes)) {
    const group = groups[String(node.group)];
    if (!group) continue;

    const orbit = node.orbit ?? 0;
    const orbitIndex = node.orbitIndex ?? 0;

    if (orbit < 0 || orbit >= orbitRadii.length) continue;
    if (orbitIndex < 0 || orbitIndex >= skillsPerOrbit[orbit]) continue;

    // Compute position (same as renderer)
    const angleDeg = orbitAngles[orbit][orbitIndex];
    const rad = degToRad(angleDeg);
    const r = orbitRadii[orbit];
    const pos: Vec2 = {
      x: group.x + r * Math.cos(rad),
      y: group.y + r * Math.sin(rad),
    };
    positions.set(nodeId, pos);
  }

  return positions;
}

/**
 * Validate a generated tree and compute statistics.
 * Enhanced for eev7 spec with structured warnings and enhanced metrics.
 */
export function validateTree(tree: PoeTree): ValidationResult {
  const errors: string[] = [];
  const warnings: ValidationWarning[] = [];

  const { nodes, groups, constants } = tree;
  const { orbitRadii, skillsPerOrbit } = constants;
  const maxEdgeLen = tree.__debug?.settings?.maxEdgeLen ?? 750;
  const minNodeDist = tree.__debug?.settings?.minNodeDist ?? 100;

  // Compute positions
  const positions = computeNodePositions(tree);

  // 1. Validate all nodes reference valid groups
  for (const [nodeId, node] of Object.entries(nodes)) {
    const group = groups[String(node.group)];
    if (!group) {
      errors.push(`Node ${nodeId} references missing group ${node.group}`);
      continue;
    }

    // 2. Validate orbit and orbitIndex ranges
    const orbit = node.orbit ?? 0;
    const orbitIndex = node.orbitIndex ?? 0;

    if (orbit < 0 || orbit >= orbitRadii.length) {
      errors.push(`Node ${nodeId} has invalid orbit ${orbit}`);
      continue;
    }

    if (orbitIndex < 0 || orbitIndex >= skillsPerOrbit[orbit]) {
      errors.push(`Node ${nodeId} has invalid orbitIndex ${orbitIndex} for orbit ${orbit}`);
      continue;
    }
  }

  // 3. Validate edges and compute edge metrics (eev7 spec)
  const seenEdges = new Set<string>();
  let edgeCount = 0;
  let maxEdge: { a: string; b: string; len: number } | null = null;
  let maxEdgeLength = 0;

  for (const [nodeId, node] of Object.entries(nodes)) {
    const out = node.out ?? [];

    for (const targetId of out) {
      // Check target exists
      if (!nodes[targetId]) {
        errors.push(`Edge ${nodeId} -> ${targetId} references missing node ${targetId}`);
        continue;
      }

      // Count unique edges
      const edgeKey = nodeId < targetId ? `${nodeId}-${targetId}` : `${targetId}-${nodeId}`;
      if (seenEdges.has(edgeKey)) continue;
      seenEdges.add(edgeKey);
      edgeCount++;

      // Check edge length
      const posA = positions.get(nodeId);
      const posB = positions.get(targetId);
      if (!posA || !posB) continue;

      const dx = posB.x - posA.x;
      const dy = posB.y - posA.y;
      const dist = Math.hypot(dx, dy);

      if (dist > maxEdgeLength) {
        maxEdgeLength = dist;
        maxEdge = { a: nodeId, b: targetId, len: dist };
      }

      if (dist > maxEdgeLen) {
        warnings.push({ type: "LONG_EDGE", a: nodeId, b: targetId, len: dist });
      }
    }
  }

  // 4. Check node overlaps (eev7 spec - closest pairs)
  const nodeIds = Array.from(positions.keys());
  let minPair: { a: string; b: string; dist: number } | null = null;

  for (let i = 0; i < nodeIds.length; i++) {
    const idA = nodeIds[i];
    const posA = positions.get(idA);
    if (!posA) continue;

    for (let j = i + 1; j < nodeIds.length; j++) {
      const idB = nodeIds[j];
      const posB = positions.get(idB);
      if (!posB) continue;

      const dx = posB.x - posA.x;
      const dy = posB.y - posA.y;
      const dist = Math.hypot(dx, dy);

      if (!minPair || dist < minPair.dist) {
        minPair = { a: idA, b: idB, dist };
      }

      if (dist < minNodeDist) {
        // Only add warning for close pairs
        warnings.push({ type: "CLOSE_PAIR", a: idA, b: idB, dist });
      }
    }
  }

  // 5. Check slot collisions within groups (eev7 spec)
  for (const [gidStr, group] of Object.entries(groups)) {
    const gid = parseInt(gidStr);
    const groupNodes: string[] = [];

    // Build list of nodes in this group
    for (const [nodeId, node] of Object.entries(nodes)) {
      if (node.group === gid) {
        groupNodes.push(nodeId);
      }
    }

    // Check for orbit slot collisions
    const slotMap = new Map<string, string[]>();
    for (const nodeId of groupNodes) {
      const node = nodes[nodeId];
      if (!node) continue;
      const key = `${node.orbit}:${node.orbitIndex}`;
      const arr = slotMap.get(key) ?? [];
      arr.push(nodeId);
      slotMap.set(key, arr);
    }

    for (const [key, arr] of slotMap.entries()) {
      if (arr.length > 1) {
        const [orbitStr, idxStr] = key.split(":");
        warnings.push({
          type: "SLOT_COLLISION",
          group: gid,
          orbit: parseInt(orbitStr),
          orbitIndex: parseInt(idxStr),
          nodes: arr,
        });
      }
    }
  }

  // Compute stats
  const stats: GenerationStats = {
    travelNodeCount: 0,
    clusterNodeCount: 0,
    groupCount: Object.keys(groups).length,
    edgeCount,
    clustersPlaced: tree.__debug?.stats?.clustersPlaced ?? 0,
    clustersAttempted: tree.__debug?.stats?.clustersAttempted ?? 0,
    maxEdgeLength,
  };

  // Count travel vs cluster nodes (rough heuristic)
  for (const node of Object.values(nodes)) {
    if (node.stats?.some((s) => s.includes('Strength') || s.includes('Dexterity') || s.includes('Intelligence'))) {
      stats.travelNodeCount++;
    } else {
      stats.clusterNodeCount++;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats,
    edgeCount,
    maxEdge,
    minPair,
  };
}

/**
 * Auto-fix tree violations (insert travel stubs for long edges).
 */
export function autoFixTree(tree: PoeTree): PoeTree {
  // TODO: Implement auto-fix logic
  // - Insert travel stub nodes for edges exceeding maxEdgeLen
  // - Adjust node positions to resolve overlaps
  return tree;
}

/**
 * Print validation report to console (enhanced for eev7 spec).
 */
export function printValidationReport(result: ValidationResult): void {
  console.log('=== Tree Validation Report ===');
  console.log(`Valid: ${result.valid ? 'YES' : 'NO'}`);
  console.log();

  if (result.errors.length > 0) {
    console.log(`Errors (${result.errors.length}):`);
    result.errors.forEach((err) => console.log(`  - ${err}`));
    console.log();
  }

  if (result.warnings.length > 0) {
    console.log(`Warnings (${result.warnings.length}):`);
    
    // Group warnings by type (eev7 spec)
    const byType = new Map<string, ValidationWarning[]>();
    for (const warn of result.warnings) {
      const arr = byType.get(warn.type) ?? [];
      arr.push(warn);
      byType.set(warn.type, arr);
    }

    for (const [type, warns] of byType.entries()) {
      console.log(`  ${type} (${warns.length}):`);
      warns.slice(0, 5).forEach((warn) => {
        if (warn.type === 'LONG_EDGE') {
          console.log(`    Edge ${warn.a} <-> ${warn.b}: ${warn.len.toFixed(1)}`);
        } else if (warn.type === 'CLOSE_PAIR') {
          console.log(`    Nodes ${warn.a} <-> ${warn.b}: ${warn.dist.toFixed(1)}`);
        } else if (warn.type === 'SLOT_COLLISION') {
          console.log(`    Group ${warn.group} orbit ${warn.orbit}[${warn.orbitIndex}]: nodes ${warn.nodes.join(', ')}`);
        }
      });
      if (warns.length > 5) {
        console.log(`    ... and ${warns.length - 5} more`);
      }
    }
    console.log();
  }

  console.log('=== Statistics ===');
  console.log(`Nodes: ${result.stats.travelNodeCount + result.stats.clusterNodeCount}`);
  console.log(`  - Travel nodes: ${result.stats.travelNodeCount}`);
  console.log(`  - Cluster nodes: ${result.stats.clusterNodeCount}`);
  console.log(`Groups: ${result.stats.groupCount}`);
  console.log(`Edges: ${result.edgeCount}`);
  if (result.maxEdge) {
    console.log(`Longest edge: ${result.maxEdge.len.toFixed(1)} (${result.maxEdge.a} <-> ${result.maxEdge.b})`);
  }
  if (result.minPair) {
    console.log(`Closest pair: ${result.minPair.dist.toFixed(1)} (${result.minPair.a} <-> ${result.minPair.b})`);
  }
  console.log(`Max edge length: ${result.stats.maxEdgeLength.toFixed(1)}`);
  console.log();
}
