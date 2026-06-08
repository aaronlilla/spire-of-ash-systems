// Tree generation settings based on documentation/treegen/v6
export interface TreeSettings {
  seed: string;

  // size
  targetClusterCount: number;
  targetNodeCount?: number;

  // disk
  treeRadius: number;

  // highways
  ringCount: 2 | 3 | 4;
  ringRadii: number[];
  spokesPerWedge: number;
  diagonalBridgeCount: number;
  microLoopCount: number;

  travelSpacing: number;
  corridorRadius: number;

  // spatial
  clusterIconPad: number;
  clusterBgPad: number;
  maxEdgeLen: number;
  relaxIterations: number;
  relaxMaxStep: number;

  // variety
  enableMirroring: boolean;
  enableVariants: boolean;
  templateCooldown: number;
  wheelChance: number;
  keystonePocketChance: number;

  // quadrants / gradient
  wedgeAnglesDeg: { STR: number; DEX: number; INT: number };
  wedgeSoftnessDeg: number;
  wedgeBiasStrength: number;
}

export const DEFAULT_SETTINGS: TreeSettings = {
  seed: "demo-seed",
  targetClusterCount: 220,
  treeRadius: 11000,

  ringCount: 3,
  ringRadii: [2800, 5200, 8200],
  spokesPerWedge: 3,
  diagonalBridgeCount: 4,
  microLoopCount: 5,

  travelSpacing: 240,
  corridorRadius: 320,

  clusterIconPad: 80,
  clusterBgPad: 140,
  maxEdgeLen: 750,
  relaxIterations: 28,
  relaxMaxStep: 50,

  enableMirroring: true,
  enableVariants: true,
  templateCooldown: 8,
  wheelChance: 0.05,
  keystonePocketChance: 0.02,

  wedgeAnglesDeg: { STR: -150, DEX: -30, INT: 90 },
  wedgeSoftnessDeg: 70,
  wedgeBiasStrength: 0.75,
};

