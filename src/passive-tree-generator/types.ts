/**
 * Types for the v7 prefab-based tree generator.
 */

// ============================================================================
// Prefab Schema v2 (Angle-first)
// ============================================================================

export type NodeArchetype =
  | 'TRAVEL_STR'
  | 'TRAVEL_DEX'
  | 'TRAVEL_INT'
  | 'TRAVEL_MIX'
  | 'SMALL'
  | 'NOTABLE'
  | 'KEYSTONE'
  | 'JEWEL'
  | 'MASTERY';

export type PrefabTier = 'small' | 'medium' | 'large' | 'mega';

export interface PrefabSocket {
  id: string;
  orbit: number;
  angleDeg: number;
  role: 'entry' | 'exit' | 'connector';
}

export interface PrefabNode {
  key: string;
  role: 'small' | 'notable' | 'keystone' | 'jewel' | 'mastery';
  orbit: number;
  angleDeg: number;
  archetype: NodeArchetype;
}

export interface Prefab {
  id: string;
  tier: PrefabTier;
  maxOrbit: number;
  background: string;
  sockets: PrefabSocket[];
  nodes: PrefabNode[];
  edges: [string, string][];
}

// ============================================================================
// PoE Tree JSON format (output)
// ============================================================================

export interface PoeTreeNode {
  group: number;
  orbit: number;
  orbitIndex: number;
  name?: string;
  icon?: string;
  isNotable?: boolean;
  isKeystone?: boolean;
  isJewelSocket?: boolean;
  stats?: string[];
  out: string[];
}

export interface PoeTreeGroup {
  x: number;
  y: number;
  orbits: number[];
  background?: string;
}

export interface PoeTree {
  constants: {
    orbitRadii: number[];
    skillsPerOrbit: number[];
  };
  groups: Record<string, PoeTreeGroup>;
  nodes: Record<string, PoeTreeNode>;
  imageZoomLevels?: number[];
  sprites?: any; // For official PoE tree compatibility
  __debug?: {
    settings?: GeneratorSettings;
    stats?: GenerationStats;
    validation?: any; // ValidationResult from validation.ts
    genLog?: any; // GenLog from genLog.ts (eev7 spec)
  };
}

// ============================================================================
// Generator Settings
// ============================================================================

export interface GeneratorSettings {
  // Layout settings (existing)
  ringRadii: number[];
  spokesPerWedge: number;
  travelSpacing: number;
  clusterSpacing: number;
  maxEdgeLen: number;
  minNodeDist: number;
  minAttachSpacing: number;

  // Highway settings (existing)
  ringArcStepDeg: number;
  bridgeChance: number;

  // Cluster settings (existing)
  clusterTierWeights: Record<PrefabTier, number>;
  targetClusterCount: number;
  prefabCooldownWindow: number;

  // Geometry settings (existing)
  attachGap: number;
  clusterIconPad: number;

  // RNG
  seed: number;

  // Enhanced settings for eev7 spec (optional for backward compatibility)
  treeRadius?: number;
  anchorSpacingMin?: number;    // Minimum spacing between cluster anchors along highways
  cornerAngleDeg?: number;      // Threshold angle for corner detection
  curveMaxError?: number;       // Max deviation from straight for curve segmentation
  corridorRadius?: number;      // Highway corridor radius for collision checking
  ringCount?: number;           // Number of ring highways
  diagonalBridgeCount?: number; // Number of diagonal bridges
  microLoopCount?: number;      // Number of micro-loops
  relaxIterations?: number;     // Number of relaxation iterations
  relaxMaxStep?: number;        // Max step size for relaxation
  pruneAngleDeg?: number;       // Angle threshold for pruning degree-2 nodes
  wheelChance?: number;         // Chance to place wheel prefabs
  enableMirroring?: boolean;    // Enable prefab mirroring
  enableVariants?: boolean;     // Enable prefab variants
}

export interface GenerationStats {
  travelNodeCount: number;
  clusterNodeCount: number;
  groupCount: number;
  edgeCount: number;
  clustersPlaced: number;
  clustersAttempted: number;
  maxEdgeLength: number;
}

// ============================================================================
// Internal types for generation
// ============================================================================

export interface Vec2 {
  x: number;
  y: number;
}

export interface TravelNode {
  id: string;
  pos: Vec2;
  stat: NodeArchetype;
  neighbors: string[];
  // Enhanced for eev7 minimal node policy
  role?: 'junction' | 'corner' | 'anchor' | 'endpoint' | 'travel' | 'prunable';
}

export interface ClusterPlacement {
  groupId: number;
  groupCenter: Vec2;
  prefabId: string;
  rotationDeg: number;
  attachNodeId: string;
  socketNodeId: string;
  footprintRadius: number;
}

export interface CompiledPrefab {
  prefab: Prefab;
  groupId: number;
  groupCenter: Vec2;
  rotationDeg: number;
  nodes: Record<string, PoeTreeNode>;
  socketPositions: Record<string, Vec2>;
}
