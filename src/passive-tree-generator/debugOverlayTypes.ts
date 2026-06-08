/**
 * Debug overlay types for eev7 spec.
 * Defines debug modes, node kinds, and debug info for visualization.
 */

export type DebugMode =
  | "OFF"
  | "COUNTS"
  | "ANCHORS"
  | "CORRIDORS"
  | "OVERLAPS"
  | "EDGE_LENGTHS"
  | "DEGREES"
  | "FULL";

export type DebugNodeKind =
  | "TRAVEL"
  | "ANCHOR"
  | "JUNCTION"
  | "CORNER"
  | "PRUNABLE"
  | "CL_ENTRY"
  | "CL_SMALL"
  | "CL_NOTABLE"
  | "CL_KEYSTONE"
  | "ISSUE_LONG_EDGE"
  | "ISSUE_CLOSE_PAIR";

export interface DebugInfo {
  kind: DebugNodeKind;
  color: number;     // 0xRRGGBB
  notes?: string[];
}

// Color mappings for debug node kinds (eev7 spec)
// Note: Colors are in 0xRRGGBB format
export const DEBUG_NODE_COLORS: Record<DebugNodeKind, number> = {
  TRAVEL: 0x666666,        // gray
  ANCHOR: 0xFFFF00,        // bright yellow
  JUNCTION: 0x00FFFF,      // cyan
  CORNER: 0xFF8800,        // orange
  PRUNABLE: 0x888888,      // gray
  CL_ENTRY: 0x00FF00,      // bright green
  CL_SMALL: 0x8800FF,      // purple
  CL_NOTABLE: 0xFFFFFF,    // white
  CL_KEYSTONE: 0xFF00FF,   // hot pink
  ISSUE_LONG_EDGE: 0xFF0000, // bright red
  ISSUE_CLOSE_PAIR: 0x0000FF, // blue
};

