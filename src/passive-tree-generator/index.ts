/**
 * Main Tree Generator (v7 Prefab + Socket Grammar)
 * Coordinates highway generation, cluster placement, and compilation.
 */

import type {
  PoeTree,
  PoeTreeNode,
  PoeTreeGroup,
  GeneratorSettings,
  Prefab,
  GenerationStats,
} from './types';
import { generateHighwayNetwork } from './highwayGenerator';
import { buildHighwayGeometry } from './highwayPolyline';
import { selectClusterAnchors, createMinimalRequiredNodes } from './highwayMinimalNodes';
import { pruneUselessNodes } from './nodePruning';
import { relaxGroupPositions } from './relaxation';
import { placeClusters } from './clusterPlacement';
import { compilePrefab, createPrefabGroup } from './prefabCompiler';
import { computeOrbitAngles, degToRad } from './utils/orbitAngles';
import { SeededRNG } from './utils/rng';
import { validateTree, printValidationReport } from './validation';
import { createGenLog, startPhase, endPhase, printGenLog } from './genLog';
import type { GenLog } from './genLog';
import type { Vec2 } from './types';

// Export types
export type * from './types';
export { computeOrbitAngles, closestOrbitIndex, degToRad, radToDeg, normalizeAngle, angleBetweenPoints } from './utils/orbitAngles';
export { SeededRNG } from './utils/rng';
export { validateTree, printValidationReport } from './validation';
export { loadAllPrefabs } from './prefabLoader';
export { createGenLog, startPhase, endPhase, printGenLog } from './genLog';
export type { GenLog, FailureReason } from './genLog';
export type { DebugMode, DebugNodeKind, DebugInfo } from './debugOverlayTypes';
export { DEBUG_NODE_COLORS } from './debugOverlayTypes';

// Export new pipeline modules (eev7 spec)
export { buildHighwayGeometry } from './highwayPolyline';
export type { HighwayNetworkGeometry, HighwayPolyline } from './highwayPolyline';
export { selectClusterAnchors, createMinimalRequiredNodes } from './highwayMinimalNodes';
export type { MinimalHighwayNetwork, RequiredNode } from './highwayMinimalNodes';
export { pruneUselessNodes, countRemovableNodes } from './nodePruning';
export { relaxGroupPositions } from './relaxation';

// Re-export v6/v10 settings and classes for backwards compatibility
export { DEFAULT_SETTINGS, type TreeSettings } from './settings';
export { PrefabTreeGeneratorV10 } from './prefabTreeGenerator';
export { PrefabCatalog, EXAMPLE_HIGHWAY_PREFABS, EXAMPLE_CLUSTER_PREFABS, DEFAULT_SOCKET_GRAMMAR } from './prefabLoader';
export type { HighwayPiece, ClusterPiece, SocketGrammar } from './prefabTypes';

/**
 * Default generator settings.
 * Enhanced with eev7 spec defaults.
 */
export function getDefaultSettings(): GeneratorSettings {
  return {
    // Layout settings
    // NOTE: These are in PoE "tree units" (same scale as the official JSON groups).
    // Official PoE tree spans ~[-11k..+12k] with 715 groups.
    // We need MORE rings and MORE spokes to match the density.
    ringRadii: [1500, 3000, 4500, 6000, 7500, 9000, 10500],
    spokesPerWedge: 12,
    // PoE average neighbor distance is ~240 in unscaled coords (see official JSON sampling).
    travelSpacing: 200,
    clusterSpacing: 120,
    maxEdgeLen: 800,
    minNodeDist: 100,
    minAttachSpacing: 300,

    // Highway settings
    ringArcStepDeg: 3,
    bridgeChance: 0.25,

    // Cluster settings (MASSIVELY increased to match PoE density)
    clusterTierWeights: {
      small: 0.5,
      medium: 0.3,
      large: 0.15,
      mega: 0.05,
    },
    targetClusterCount: 200,  // Increased from 40 to match PoE's ~700 groups
    prefabCooldownWindow: 3,

    // Geometry settings
    attachGap: 80,
    clusterIconPad: 40,

    // RNG
    seed: Date.now(),

    // Enhanced settings for eev7 spec
    treeRadius: 11000,
    anchorSpacingMin: 420,      // Minimum spacing between cluster anchors along highways
    cornerAngleDeg: 14,         // Threshold angle for corner detection
    curveMaxError: 45,          // Max deviation from straight for curve segmentation
    corridorRadius: 320,        // Highway corridor radius for collision checking
    ringCount: 3,               // Number of ring highways
    diagonalBridgeCount: 4,     // Number of diagonal bridges
    microLoopCount: 3,          // Number of micro-loops
    relaxIterations: 28,        // Number of relaxation iterations
    relaxMaxStep: 50,           // Max step size for relaxation
    pruneAngleDeg: 8,           // Angle threshold for pruning degree-2 nodes
    wheelChance: 0.05,          // Chance to place wheel prefabs
    enableMirroring: true,      // Enable prefab mirroring
    enableVariants: true,       // Enable prefab variants
  };
}

/**
 * Standard PoE tree constants.
 */
// IMPORTANT: Must exactly match the official PoE tree constants
// (see data.constants in the official SkillTree.json).
const POE_CONSTANTS = {
  orbitRadii: [0, 82, 162, 335, 493, 662, 846],
  skillsPerOrbit: [1, 6, 16, 16, 40, 72, 72],
};

/**
 * Generate a complete PoE-like passive tree.
 */
export async function generateTree(
  prefabs: Prefab[],
  settings: GeneratorSettings = getDefaultSettings(),
  options: { log?: boolean; useNewPipeline?: boolean } = {}
): Promise<PoeTree> {
  const log = options.log ?? true;
  const useNewPipeline = options.useNewPipeline ?? true; // Default to new pipeline
  const rng = new SeededRNG(settings.seed);
  const orbitAngles = computeOrbitAngles(POE_CONSTANTS.skillsPerOrbit);
  
  // Create GenLog for eev7 spec
  const genLog = createGenLog();

  let highway: { nodes: Map<string, any>; anchors?: Map<string, Vec2> };
  let clusterPlacements: any[] = [];
  let anchorMap = new Map<number, Vec2>(); // groupId -> anchor position (for relaxation)

  if (useNewPipeline) {
    // ========================================================================
    // NEW PIPELINE (eev7 spec): Phases A-H
    // ========================================================================

    // Phase A: Build continuous highway geometry
    if (log) console.log('[Phase A] Building highway geometry...');
    startPhase(genLog, 'phase_a_geometry');
    const geometry = buildHighwayGeometry(settings, rng);
    endPhase(genLog, 'phase_a_geometry');

    // Phase B: Choose cluster anchors
    if (log) console.log('[Phase B] Selecting cluster anchors...');
    startPhase(genLog, 'phase_b_anchors');
    const anchors = selectClusterAnchors(geometry, settings, rng);
    endPhase(genLog, 'phase_b_anchors');
    genLog.counts.anchors = anchors.size;

    // Phase C-D: Create minimal required highway nodes (with spatial dedupe)
    if (log) console.log('[Phase C-D] Creating minimal highway nodes...');
    startPhase(genLog, 'phase_cd_nodes');
    const minimalNetwork = createMinimalRequiredNodes(geometry, anchors, settings, rng);
    highway = { nodes: minimalNetwork.nodes, anchors: minimalNetwork.anchors };
    endPhase(genLog, 'phase_cd_nodes');
    genLog.counts.travel = highway.nodes.size;
    genLog.counts.junction = Array.from(minimalNetwork.requiredNodes).filter(n => n.role === 'junction').length;

    if (log) console.log(`Highway generated: ${highway.nodes.size} travel nodes, ${anchors.size} anchors`);

    // Phase E: Attach clusters from prefab library
    if (log) console.log('[Phase E] Placing clusters...');
    startPhase(genLog, 'phase_e_clusters');
    
    clusterPlacements = placeClusters({
      highwayNodes: highway.nodes,
      placements: [],
      prefabs,
      settings,
      orbitRadii: POE_CONSTANTS.orbitRadii,
      orbitAngles,
      rng,
    });
    endPhase(genLog, 'phase_e_clusters');
    genLog.counts.clustersPlaced = clusterPlacements.length;
    genLog.counts.clustersAttempted = settings.targetClusterCount;

    if (log) console.log(`Clusters placed: ${clusterPlacements.length}/${settings.targetClusterCount}`);

    // Phase F: Prune useless highway nodes (optional)
    if (log) console.log('[Phase F] Pruning useless nodes...');
    startPhase(genLog, 'phase_f_pruning');
    const beforePrune = highway.nodes.size;
    highway.nodes = pruneUselessNodes(highway.nodes, settings);
    const afterPrune = highway.nodes.size;
    endPhase(genLog, 'phase_f_pruning');
    if (log) console.log(`Pruned ${beforePrune - afterPrune} nodes (${beforePrune} -> ${afterPrune})`);

  } else {
    // ========================================================================
    // LEGACY PIPELINE (for backwards compatibility)
    // ========================================================================
    if (log) console.log('Generating highway network (legacy)...');
    startPhase(genLog, 'highway_network');
    highway = generateHighwayNetwork(settings, rng);
    endPhase(genLog, 'highway_network');
    genLog.counts.travel = highway.nodes.size;

    if (log) console.log(`Highway generated: ${highway.nodes.size} travel nodes`);

    if (log) console.log('Placing clusters...');
    startPhase(genLog, 'cluster_placement');
    clusterPlacements = placeClusters({
      highwayNodes: highway.nodes,
      placements: [],
      prefabs,
      settings,
      orbitRadii: POE_CONSTANTS.orbitRadii,
      orbitAngles,
      rng,
    });
    endPhase(genLog, 'cluster_placement');
    genLog.counts.clustersPlaced = clusterPlacements.length;
    genLog.counts.clustersAttempted = settings.targetClusterCount;

    if (log) console.log(`Clusters placed: ${clusterPlacements.length}/${settings.targetClusterCount}`);
  }

  // Build tree structure
  startPhase(genLog, 'tree_compilation');
  const tree: PoeTree = {
    constants: POE_CONSTANTS,
    groups: {},
    nodes: {},
    // Without this, poeTreeParser.v2 defaults to a bogus scale=3.
    // This matches the official SkillTree.json (last zoom level = 0.3835).
    imageZoomLevels: [0.1246, 0.2109, 0.2972, 0.3835],
    __debug: {
      settings,
      stats: {
        travelNodeCount: highway.nodes.size,
        clusterNodeCount: 0,
        groupCount: 0,
        edgeCount: 0,
        clustersPlaced: clusterPlacements.length,
        clustersAttempted: 0,
        maxEdgeLength: 0,
      },
      genLog,
    },
  };

  let nodeIdCounter = 0;
  const nodeIdMap = new Map<string, string>(); // highway node id -> tree node id

  // Add highway nodes as a single group (group 0)
  tree.groups['0'] = {
    x: 0,
    y: 0,
    orbits: [0], // Highway nodes are all at orbit 0 (center of their implicit groups)
  };

  for (const hwNode of highway.nodes.values()) {
    const treeNodeId = String(nodeIdCounter++);
    nodeIdMap.set(hwNode.id, treeNodeId);

    // Highway nodes are positioned absolutely, not in orbits
    // We'll use a special encoding: put them at the center of individual groups
    const groupId = String(Object.keys(tree.groups).length);
    tree.groups[groupId] = {
      x: hwNode.pos.x,
      y: hwNode.pos.y,
      orbits: [0],
    };

    tree.nodes[treeNodeId] = {
      group: parseInt(groupId),
      orbit: 0,
      orbitIndex: 0,
      name: generateTravelNodeName(hwNode.stat),
      stats: generateTravelNodeStats(hwNode.stat),
      out: [],
    };
  }

  // Add edges between highway nodes
  for (const hwNode of highway.nodes.values()) {
    const fromId = nodeIdMap.get(hwNode.id)!;

    for (const neighborId of hwNode.neighbors) {
      const toId = nodeIdMap.get(neighborId);
      if (!toId) continue;

      // Add edge (only one direction to avoid duplicates)
      if (fromId < toId && !tree.nodes[fromId].out.includes(toId)) {
        tree.nodes[fromId].out.push(toId);
        tree.nodes[toId].out.push(fromId);
      }
    }
  }

  // Add cluster nodes
  for (const placement of clusterPlacements) {
    const prefab = prefabs.find((p) => p.id === placement.prefabId);
    if (!prefab) continue;

    // Compile prefab
    const groupId = Object.keys(tree.groups).length;
    const compiled = compilePrefab(prefab, groupId, placement.groupCenter, placement.rotationDeg, {
      orbitRadii: POE_CONSTANTS.orbitRadii,
      orbitAngles,
    });

    // Add group
    tree.groups[String(groupId)] = createPrefabGroup(prefab, placement.groupCenter);

    // Track anchor position for relaxation (Phase G)
    const attachNode = highway.nodes.get(placement.attachNodeId);
    if (attachNode) {
      anchorMap.set(groupId, attachNode.pos);
    }

    // Add nodes with remapped IDs
    const clusterNodeIdMap = new Map<string, string>(); // prefab key -> tree node id

    for (const [prefabKey, node] of Object.entries(compiled.nodes)) {
      const treeNodeId = String(nodeIdCounter++);
      clusterNodeIdMap.set(prefabKey, treeNodeId);

      tree.nodes[treeNodeId] = {
        ...node,
        out: [], // Will be populated below
      };
    }

    // Add edges within cluster
    for (const [prefabKey, node] of Object.entries(compiled.nodes)) {
      const fromId = clusterNodeIdMap.get(prefabKey)!;

      for (const targetKey of node.out) {
        const toId = clusterNodeIdMap.get(targetKey);
        if (!toId) continue;

        if (!tree.nodes[fromId].out.includes(toId)) {
          tree.nodes[fromId].out.push(toId);
        }
      }
    }

    // Connect cluster to highway
    const attachNodeId = nodeIdMap.get(placement.attachNodeId);
    const socketNodeId = clusterNodeIdMap.get(placement.socketNodeId);

    if (attachNodeId && socketNodeId) {
      if (!tree.nodes[attachNodeId].out.includes(socketNodeId)) {
        tree.nodes[attachNodeId].out.push(socketNodeId);
        tree.nodes[socketNodeId].out.push(attachNodeId);
      }
    }
  }

  // Phase G: Relaxation pass (group-level only)
  if (useNewPipeline && (settings.relaxIterations ?? 0) > 0) {
    if (log) console.log('[Phase G] Relaxation pass...');
    startPhase(genLog, 'phase_g_relaxation');
    relaxGroupPositions(tree, settings, anchorMap);
    endPhase(genLog, 'phase_g_relaxation');
    if (log) console.log('Relaxation complete');
  }

  // Update stats and GenLog
  endPhase(genLog, 'tree_compilation');
  const finalGroupCount = Object.keys(tree.groups).length;
  const finalNodeCount = Object.keys(tree.nodes).length;
  const finalEdgeCount = Object.values(tree.nodes).reduce((sum, node) => sum + (node.out?.length ?? 0), 0) / 2;
  
  tree.__debug!.stats!.groupCount = finalGroupCount;
  tree.__debug!.stats!.clusterNodeCount = nodeIdCounter - highway.nodes.size;
  
  genLog.counts.nodes = finalNodeCount;
  genLog.counts.groups = finalGroupCount;
  genLog.counts.edges = Math.floor(finalEdgeCount);

  if (log) console.log('Tree generation complete!');

  // Phase H: Validate & report (always compute so the UI can show metrics)
  startPhase(genLog, 'phase_h_validation');
  const validationResult = validateTree(tree);
  endPhase(genLog, 'phase_h_validation');
  tree.__debug!.validation = validationResult;
  
  // Update GenLog with validation results
  genLog.warnings = validationResult.warnings;
  if (validationResult.maxEdge) {
    genLog.worstOffenders.longestEdge = validationResult.maxEdge;
  }
  if (validationResult.minPair) {
    genLog.worstOffenders.closestPair = validationResult.minPair;
  }
  
  // Compute distributions
  for (const node of Object.values(tree.nodes)) {
    const degree = node.out?.length ?? 0;
    genLog.distributions.nodeDegrees[degree] = (genLog.distributions.nodeDegrees[degree] ?? 0) + 1;
  }
  
  for (const group of Object.values(tree.groups)) {
    const orbitsKey = JSON.stringify(group.orbits.sort());
    genLog.distributions.groupOrbits[orbitsKey] = (genLog.distributions.groupOrbits[orbitsKey] ?? 0) + 1;
  }

  if (log) {
    printValidationReport(validationResult);
    printGenLog(genLog);
  }

  return tree;
}

/**
 * Helper: Generate travel node name.
 */
function generateTravelNodeName(stat: string): string {
  const names: Record<string, string> = {
    TRAVEL_STR: '+5 Strength',
    TRAVEL_DEX: '+5 Dexterity',
    TRAVEL_INT: '+5 Intelligence',
    TRAVEL_MIX: '+5 to all Attributes',
  };
  return names[stat] || 'Travel';
}

/**
 * Helper: Generate travel node stats.
 */
function generateTravelNodeStats(stat: string): string[] {
  const stats: Record<string, string[]> = {
    TRAVEL_STR: ['+5 to Strength'],
    TRAVEL_DEX: ['+5 to Dexterity'],
    TRAVEL_INT: ['+5 to Intelligence'],
    TRAVEL_MIX: ['+5 to all Attributes'],
  };
  return stats[stat] || [];
}

/**
 * Export tree to JSON file.
 */
export function exportTreeToJson(tree: PoeTree): string {
  return JSON.stringify(tree, null, 2);
}
