/**
 * Minimal modifier type used by the passive-tree runtime model (tree.ts).
 *
 * In the full game this is the same `Modifier` shape used by the combat /
 * stat engine (see ../combat-engine/types.ts). It is reproduced here as a
 * small standalone definition so the pathfinding sample is self-contained.
 */

export type Scope = "self" | "allies" | "enemies";
export type Op = "flat" | "inc" | "more" | "cap" | "set";

export interface Modifier {
  statId: string;
  op: Op;
  value: number;
  scope: Scope;
  condition?: string;
  source?: string;
  tags?: string[];
}
