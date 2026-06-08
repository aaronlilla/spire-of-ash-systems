// Prefab type definitions based on documentation/treegen/v6
export type Vec2 = { x: number; y: number };

export type SocketType =
  | "HW_END"
  | "HW_BRANCH"
  | "HW_RING_JOIN"
  | "HW_SPOKE_JOIN"
  | "HW_DIAGONAL_JOIN"
  | "CL_ENTRY"
  | "CL_THROUGH"
  | "CL_BRANCH_OUT";

export type NodeRole =
  | "entry"
  | "travel"
  | "small"
  | "notable"
  | "keystone"
  | "mastery"
  | "socket";

export interface Socket {
  type: SocketType;
  /** 0..1 position along highway path (for highways) or local anchor (for clusters) */
  at?: number;
  dir?: Vec2;            // highway sockets need this
  angleRange?: [number, number];
  clearanceRadius?: number;
  maxDegree?: number;
  tags?: string[];
}

export interface HighwayPiece {
  id: string;
  kind: "highway";
  family: string;
  spacingHint?: number;
  path: Vec2[];
  sockets: Socket[];
  attachmentPoints: { t: number; side: "left" | "right" | "either"; tags?: string[] }[];
}

export interface ClusterSlot {
  orbit: number;
  orbitIndex: number;
  role: NodeRole;
  optional?: boolean;
}

export interface ClusterEdge { a: number; b: number }

export interface ClusterPiece {
  id: string;
  kind: "cluster";
  family: string;
  maxOrbitUsed: number;
  groupOrbits: number[];
  backgroundKey?: string;
  footprintRadius: number;
  slots: ClusterSlot[];
  edges: ClusterEdge[];
  entrySlot: number;
  variants?: Array<{
    id: string;
    enableOptionalSlots?: number[];
    disableOptionalSlots?: number[];
  }>;
}

export interface GrammarRule {
  from: SocketType;
  to: SocketType;
  weight: number;
  maxUses?: number;
  constraints?: Record<string, any>;
}

export interface SocketGrammar { 
  rules: GrammarRule[];
}

