import type { Modifier } from "./types";

/**
 * Minimal runtime APIs for passive trees.
 *
 * IMPORTANT:
 * - The generator produces a "baked" tree that includes geometry (node positions, optional bezier edges).
 * - This file defines a superset of fields so the renderer can draw the tree, while the stat engine
 *   can remain blissfully unaware of geometry.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface BakedTreeNode {
  id: string;
  kind: "travel" | "small" | "notable" | "keystone" | "cluster_socket" | "jewel_socket";
  wheelId: string;

  /** World-space position (required for rendering). */
  pos?: Vec2;

  /** Gameplay data */
  mods: Modifier[];
  name?: string;
  tags?: string[];
}

export interface BakedTreeEdge {
  from: string;
  to: string;

  /** Rendering hint. */
  style?: "line" | "bezier";
  c1?: Vec2;
  c2?: Vec2;
}

export interface BakedTree {
  treeId: string;
  version: string;

  /** Optional world metadata used by the generator / renderer. */
  world?: { width: number; height: number; padding: number };

  nodesById: Record<string, BakedTreeNode>;
  edges: BakedTreeEdge[];
}

export function collectAllocatedModifiers(tree: BakedTree, allocatedNodeIds: string[]): Modifier[] {
  const mods: Modifier[] = [];
  for (const id of allocatedNodeIds) {
    const n = tree.nodesById[id];
    if (!n) continue;
    mods.push(...(n.mods ?? []));
  }
  return mods;
}

export function neighbors(tree: BakedTree, nodeId: string): string[] {
  const out: string[] = [];
  for (const e of tree.edges) {
    if (e.from === nodeId) out.push(e.to);
    else if (e.to === nodeId) out.push(e.from);
  }
  return out;
}
