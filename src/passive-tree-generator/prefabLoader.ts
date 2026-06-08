// Prefab loading system for v6/v7 prefab-based generator
import type { HighwayPiece, ClusterPiece, SocketGrammar } from './prefabTypes';
import type { Prefab } from './types';

// Import v7 prefabs statically for browser environment
import CL_CHAIN_4_A from './prefabs/CL_CHAIN_4_A.json';
import CL_CHAIN_4_B from './prefabs/CL_CHAIN_4_B.json';
import CL_CHAIN_5_A from './prefabs/CL_CHAIN_5_A.json';
import CL_CHAIN_6_A from './prefabs/CL_CHAIN_6_A.json';
import CL_FORK_6_A from './prefabs/CL_FORK_6_A.json';
import CL_FORK_7_A from './prefabs/CL_FORK_7_A.json';
import CL_FORK_7_B from './prefabs/CL_FORK_7_B.json';
import CL_WHEEL_8_A from './prefabs/CL_WHEEL_8_A.json';
import CL_WHEEL_10_A from './prefabs/CL_WHEEL_10_A.json';
import CL_WHEEL_12_A from './prefabs/CL_WHEEL_12_A.json';
import CL_RICH_WHEEL_16_A from './prefabs/CL_RICH_WHEEL_16_A.json';

/**
 * Load all v7 prefabs from the library.
 */
export function loadAllPrefabs(): Prefab[] {
  return [
    CL_CHAIN_4_A,
    CL_CHAIN_4_B,
    CL_CHAIN_5_A,
    CL_CHAIN_6_A,
    CL_FORK_6_A,
    CL_FORK_7_A,
    CL_FORK_7_B,
    CL_WHEEL_8_A,
    CL_WHEEL_10_A,
    CL_WHEEL_12_A,
    CL_RICH_WHEEL_16_A,
  ] as Prefab[];
}

// Example prefabs (v6 system - for backwards compatibility)
// In production, these would be loaded from /prefabs/ directory

export const EXAMPLE_HIGHWAY_PREFABS: HighwayPiece[] = [
  {
    id: "HW_STRAIGHT_600",
    kind: "highway",
    family: "straight",
    spacingHint: 240,
    path: [
      { x: 0, y: 0 },
      { x: 600, y: 0 }
    ],
    sockets: [
      { type: "HW_END", at: 0.0, dir: { x: -1, y: 0 }, angleRange: [-15, 15] },
      { type: "HW_END", at: 1.0, dir: { x: 1, y: 0 }, angleRange: [-15, 15] }
    ],
    attachmentPoints: [
      { t: 0.5, side: "either", tags: ["mid"] }
    ]
  },
  {
    id: "HW_STRAIGHT_1200",
    kind: "highway",
    family: "straight",
    spacingHint: 240,
    path: [
      { x: 0, y: 0 },
      { x: 1200, y: 0 }
    ],
    sockets: [
      { type: "HW_END", at: 0.0, dir: { x: -1, y: 0 }, angleRange: [-15, 15] },
      { type: "HW_END", at: 1.0, dir: { x: 1, y: 0 }, angleRange: [-15, 15] }
    ],
    attachmentPoints: [
      { t: 0.33, side: "either", tags: ["mid"] },
      { t: 0.67, side: "either", tags: ["mid"] }
    ]
  },
  {
    id: "HW_CURVE_GENTLE_60_L",
    kind: "highway",
    family: "curve",
    spacingHint: 240,
    path: [
      { x: 0, y: 0 },
      { x: 400, y: -40 },
      { x: 760, y: -220 },
      { x: 980, y: -560 }
    ],
    sockets: [
      { type: "HW_END", at: 0.0, dir: { x: -1, y: 0 }, angleRange: [-30, 30] },
      { type: "HW_END", at: 1.0, dir: { x: 0.6, y: -0.8 }, angleRange: [-30, 30] }
    ],
    attachmentPoints: [
      { t: 0.35, side: "either", tags: ["mid"] },
      { t: 0.65, side: "either", tags: ["mid"] }
    ]
  },
  {
    id: "HW_T_JUNCTION",
    kind: "highway",
    family: "junction",
    spacingHint: 240,
    path: [
      { x: -400, y: 0 },
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 0, y: 400 }
    ],
    sockets: [
      { type: "HW_END", at: 0.0, dir: { x: -1, y: 0 }, angleRange: [-15, 15] },
      { type: "HW_END", at: 0.5, dir: { x: 1, y: 0 }, angleRange: [-15, 15] },
      { type: "HW_BRANCH", at: 1.0, dir: { x: 0, y: 1 }, angleRange: [-30, 30] }
    ],
    attachmentPoints: [
      { t: 0.25, side: "either", tags: ["junction"] },
      { t: 0.75, side: "either", tags: ["junction"] },
      { t: 1.0, side: "either", tags: ["junction"] }
    ]
  },
  {
    id: "HW_RING_ARC_60",
    kind: "highway",
    family: "ring_arc",
    spacingHint: 240,
    path: [
      { x: 1000, y: 0 },
      { x: 966, y: 259 },
      { x: 866, y: 500 },
      { x: 707, y: 707 },
      { x: 500, y: 866 },
      { x: 259, y: 966 },
      { x: 0, y: 1000 }
    ],
    sockets: [
      { type: "HW_RING_JOIN", at: 0.0, dir: { x: 0, y: -1 }, angleRange: [-20, 20] },
      { type: "HW_RING_JOIN", at: 1.0, dir: { x: -0.5, y: -0.866 }, angleRange: [-20, 20] }
    ],
    attachmentPoints: [
      { t: 0.2, side: "either", tags: ["ring"] },
      { t: 0.4, side: "either", tags: ["ring"] },
      { t: 0.6, side: "either", tags: ["ring"] },
      { t: 0.8, side: "either", tags: ["ring"] }
    ]
  },
  {
    id: "HW_SPOKE_MED",
    kind: "highway",
    family: "spoke",
    spacingHint: 240,
    path: [
      { x: 0, y: 0 },
      { x: 0, y: -800 },
      { x: 0, y: -1600 }
    ],
    sockets: [
      { type: "HW_SPOKE_JOIN", at: 0.0, dir: { x: 0, y: -1 }, angleRange: [-20, 20] },
      { type: "HW_RING_JOIN", at: 1.0, dir: { x: 0, y: -1 }, angleRange: [-20, 20] }
    ],
    attachmentPoints: [
      { t: 0.5, side: "left", tags: ["spoke"] },
      { t: 0.5, side: "right", tags: ["spoke"] }
    ]
  }
];

export const EXAMPLE_CLUSTER_PREFABS: ClusterPiece[] = [
  {
    id: "CL_CHAIN_7",
    kind: "cluster",
    family: "chain",
    maxOrbitUsed: 2,
    groupOrbits: [0, 2],
    backgroundKey: "PSGroupBackground1",
    footprintRadius: 420,
    slots: [
      { orbit: 2, orbitIndex: 0, role: "entry" },
      { orbit: 2, orbitIndex: 1, role: "small" },
      { orbit: 2, orbitIndex: 2, role: "small" },
      { orbit: 2, orbitIndex: 3, role: "small" },
      { orbit: 2, orbitIndex: 4, role: "small" },
      { orbit: 2, orbitIndex: 5, role: "small" },
      { orbit: 2, orbitIndex: 6, role: "notable" }
    ],
    edges: [
      { a: 0, b: 1 },
      { a: 1, b: 2 },
      { a: 2, b: 3 },
      { a: 3, b: 4 },
      { a: 4, b: 5 },
      { a: 5, b: 6 }
    ],
    entrySlot: 0
  },
  {
    id: "CL_RING_ARC_10_WITH_2_NOTABLES",
    kind: "cluster",
    family: "ring_arc",
    maxOrbitUsed: 3,
    groupOrbits: [0, 2, 3],
    backgroundKey: "PSGroupBackground2",
    footprintRadius: 620,
    slots: [
      { orbit: 2, orbitIndex: 0, role: "entry" },
      { orbit: 2, orbitIndex: 1, role: "small" },
      { orbit: 2, orbitIndex: 2, role: "small" },
      { orbit: 2, orbitIndex: 3, role: "small" },
      { orbit: 2, orbitIndex: 4, role: "small" },
      { orbit: 2, orbitIndex: 5, role: "small" },
      { orbit: 2, orbitIndex: 6, role: "small" },
      { orbit: 2, orbitIndex: 7, role: "small" },
      { orbit: 2, orbitIndex: 8, role: "small" },
      { orbit: 2, orbitIndex: 9, role: "small" },
      { orbit: 3, orbitIndex: 2, role: "notable" },
      { orbit: 3, orbitIndex: 8, role: "notable" }
    ],
    edges: [
      { a: 0, b: 1 },
      { a: 1, b: 2 },
      { a: 2, b: 3 },
      { a: 3, b: 4 },
      { a: 4, b: 5 },
      { a: 5, b: 6 },
      { a: 6, b: 7 },
      { a: 7, b: 8 },
      { a: 8, b: 9 },
      { a: 3, b: 10 },
      { a: 7, b: 11 }
    ],
    entrySlot: 0
  },
  {
    id: "CL_STUB_4",
    kind: "cluster",
    family: "stub",
    maxOrbitUsed: 2,
    groupOrbits: [0, 2],
    backgroundKey: "PSGroupBackground1",
    footprintRadius: 320,
    slots: [
      { orbit: 2, orbitIndex: 0, role: "entry" },
      { orbit: 2, orbitIndex: 1, role: "small" },
      { orbit: 2, orbitIndex: 2, role: "small" },
      { orbit: 2, orbitIndex: 3, role: "notable" }
    ],
    edges: [
      { a: 0, b: 1 },
      { a: 1, b: 2 },
      { a: 2, b: 3 }
    ],
    entrySlot: 0
  },
  {
    id: "CL_FORK_9",
    kind: "cluster",
    family: "fork",
    maxOrbitUsed: 2,
    groupOrbits: [0, 2],
    backgroundKey: "PSGroupBackground1",
    footprintRadius: 480,
    slots: [
      { orbit: 2, orbitIndex: 0, role: "entry" },
      { orbit: 2, orbitIndex: 1, role: "small" },
      { orbit: 2, orbitIndex: 2, role: "small" },
      { orbit: 2, orbitIndex: 3, role: "notable" },
      { orbit: 2, orbitIndex: 14, role: "notable" },
      { orbit: 2, orbitIndex: 15, role: "small" },
      { orbit: 2, orbitIndex: 12, role: "small" },
      { orbit: 2, orbitIndex: 11, role: "small" },
      { orbit: 2, orbitIndex: 10, role: "small" }
    ],
    edges: [
      { a: 0, b: 1 },
      { a: 1, b: 2 },
      { a: 2, b: 3 },
      { a: 1, b: 5 },
      { a: 5, b: 6 },
      { a: 6, b: 7 },
      { a: 7, b: 8 },
      { a: 8, b: 4 }
    ],
    entrySlot: 0
  },
  {
    id: "CL_CHAIN_5",
    kind: "cluster",
    family: "chain",
    maxOrbitUsed: 2,
    groupOrbits: [0, 2],
    backgroundKey: "PSGroupBackground1",
    footprintRadius: 380,
    slots: [
      { orbit: 2, orbitIndex: 0, role: "entry" },
      { orbit: 2, orbitIndex: 1, role: "small" },
      { orbit: 2, orbitIndex: 2, role: "small" },
      { orbit: 2, orbitIndex: 3, role: "small" },
      { orbit: 2, orbitIndex: 4, role: "notable" }
    ],
    edges: [
      { a: 0, b: 1 },
      { a: 1, b: 2 },
      { a: 2, b: 3 },
      { a: 3, b: 4 }
    ],
    entrySlot: 0
  }
];

export const DEFAULT_SOCKET_GRAMMAR: SocketGrammar = {
  rules: [
    { from: "HW_END", to: "HW_END", weight: 1.0, maxUses: 999 },
    { from: "HW_BRANCH", to: "HW_END", weight: 0.35, maxUses: 120 },
    { from: "HW_BRANCH", to: "HW_BRANCH", weight: 0.15, maxUses: 40 },
    { from: "HW_BRANCH", to: "CL_ENTRY", weight: 1.4, maxUses: 999 },
    { from: "HW_RING_JOIN", to: "HW_RING_JOIN", weight: 0.9, maxUses: 200 },
    { from: "HW_SPOKE_JOIN", to: "HW_RING_JOIN", weight: 0.7, maxUses: 120 },
    { from: "HW_DIAGONAL_JOIN", to: "HW_RING_JOIN", weight: 0.35, maxUses: 20 }
  ]
};

// Prefab catalog registry
export class PrefabCatalog {
  private highwayPieces: Map<string, HighwayPiece> = new Map();
  private clusterPieces: Map<string, ClusterPiece> = new Map();
  private grammar: SocketGrammar = DEFAULT_SOCKET_GRAMMAR;

  constructor() {
    // Load example prefabs
    for (const prefab of EXAMPLE_HIGHWAY_PREFABS) {
      this.highwayPieces.set(prefab.id, prefab);
    }
    for (const prefab of EXAMPLE_CLUSTER_PREFABS) {
      this.clusterPieces.set(prefab.id, prefab);
    }
  }

  getHighwayPiece(id: string): HighwayPiece | undefined {
    return this.highwayPieces.get(id);
  }

  getClusterPiece(id: string): ClusterPiece | undefined {
    return this.clusterPieces.get(id);
  }

  getHighwayPiecesByFamily(family: string): HighwayPiece[] {
    return Array.from(this.highwayPieces.values()).filter(p => p.family === family);
  }

  getClusterPiecesByFamily(family: string): ClusterPiece[] {
    return Array.from(this.clusterPieces.values()).filter(p => p.family === family);
  }

  getAllHighwayPieces(): HighwayPiece[] {
    return Array.from(this.highwayPieces.values());
  }

  getAllClusterPieces(): ClusterPiece[] {
    return Array.from(this.clusterPieces.values());
  }

  getGrammar(): SocketGrammar {
    return this.grammar;
  }

  setGrammar(grammar: SocketGrammar) {
    this.grammar = grammar;
  }

  // Load prefabs from JSON files (for future use)
  async loadPrefabsFromDirectory(path: string): Promise<void> {
    // TODO: Implement JSON file loading
    // In production, this would fetch from /prefabs/ directory
    console.log(`TODO: Load prefabs from ${path}`);
  }
}

