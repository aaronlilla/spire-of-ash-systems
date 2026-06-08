/**
 * Minimal Highway Nodes: Phase B-C-D implementation (eev7 spec)
 * Implements the minimal node policy: only create nodes at junctions, corners, anchors, endpoints.
 */

import type { Vec2, TravelNode, GeneratorSettings, NodeArchetype } from './types';
import type { HighwayPolyline, HighwayNetworkGeometry } from './highwayPolyline';
import { SeededRNG } from './utils/rng';
import { angleBetweenPoints, normalizeAngle } from './utils/orbitAngles';

export interface RequiredNode {
  pos: Vec2;
  role: 'junction' | 'corner' | 'anchor' | 'endpoint';
  polylineId?: string;
  anchorId?: string;
  degree?: number;
}

export interface MinimalHighwayNetwork {
  nodes: Map<string, TravelNode>;
  anchors: Map<string, Vec2>;  // anchor id -> position
  requiredNodes: RequiredNode[];
}

/**
 * Phase B: Choose cluster anchors along highways (cluster-driven density).
 * Returns candidate anchor points along polylines.
 */
export function selectClusterAnchors(
  geometry: HighwayNetworkGeometry,
  settings: GeneratorSettings,
  rng: SeededRNG
): Map<string, Vec2> {  // anchor id -> position
  const anchors = new Map<string, Vec2>();
  const anchorSpacingMin = settings.anchorSpacingMin ?? 420;
  const targetClusterCount = settings.targetClusterCount ?? 200;

  // Track existing features for clearance scoring
  const spatialHash = new SpatialHash(100);

  // Collect candidate anchors from all polylines
  const candidates: Array<{ pos: Vec2; clearance: number; polylineId: string; arcLength: number }> = [];

  for (const polyline of geometry.polylines) {
    // Compute arc-length parametrization
    const arcLengths = computeArcLengths(polyline.points);
    const totalLength = arcLengths[arcLengths.length - 1];

    // Generate candidate anchor points by arc-length spacing
    for (let s = anchorSpacingMin; s < totalLength - anchorSpacingMin; s += anchorSpacingMin) {
      const pos = interpolateByArcLength(polyline.points, arcLengths, s);
      if (!pos) continue;

      // Score by available clearance (query spatial hash)
      const clearance = spatialHash.queryClearance(pos, 400); // 400 unit clearance radius
      candidates.push({
        pos,
        clearance,
        polylineId: polyline.id,
        arcLength: s,
      });
    }

    // Add endpoints as potential anchors
    if (polyline.points.length > 0) {
      const firstPos = polyline.points[0];
      const lastPos = polyline.points[polyline.points.length - 1];
      candidates.push({
        pos: firstPos,
        clearance: spatialHash.queryClearance(firstPos, 400),
        polylineId: polyline.id,
        arcLength: 0,
      });
      if (polyline.points.length > 1) {
        candidates.push({
          pos: lastPos,
          clearance: spatialHash.queryClearance(lastPos, 400),
          polylineId: polyline.id,
          arcLength: totalLength,
        });
      }
    }
  }

  // Sort by clearance (prefer more clearance)
  candidates.sort((a, b) => b.clearance - a.clearance);

  // Pick anchors until we hit targetClusterCount
  for (let i = 0; i < Math.min(targetClusterCount, candidates.length); i++) {
    const candidate = candidates[i];
    
    // Check minimum spacing from already-placed anchors
    let tooClose = false;
    for (const existingPos of anchors.values()) {
      const dist = Math.hypot(candidate.pos.x - existingPos.x, candidate.pos.y - existingPos.y);
      if (dist < anchorSpacingMin) {
        tooClose = true;
        break;
      }
    }

    if (!tooClose) {
      const anchorId = `anchor_${anchors.size}`;
      anchors.set(anchorId, candidate.pos);
      spatialHash.insert(candidate.pos);
    }
  }

  return anchors;
}

/**
 * Phase C: Create minimal required highway travel nodes.
 * A node is required if it's: junction, corner (turn > threshold), anchor, or endpoint.
 * Also inserts intermediate nodes if needed for edge length or curve error constraints.
 */
export function createMinimalRequiredNodes(
  geometry: HighwayNetworkGeometry,
  anchors: Map<string, Vec2>,
  settings: GeneratorSettings,
  rng: SeededRNG
): MinimalHighwayNetwork {
  const nodes = new Map<string, TravelNode>();
  const requiredNodes: RequiredNode[] = [];
  let nodeIdCounter = 0;

  const cornerAngleDeg = settings.cornerAngleDeg ?? 14;
  const maxEdgeLen = settings.maxEdgeLen ?? 750;
  const curveMaxError = settings.curveMaxError ?? 45;

  // Spatial dedupe (Phase D) - reuse nodes within epsilon
  const spatialHash = new SpatialHash(settings.minNodeDist ?? 100);
  const nodeMap = new Map<string, string>(); // position key -> node id

  // Helper function for spatial dedupe (defined before use)
  const getOrCreateNodeAtPos = (pos: Vec2, role: RequiredNode['role']): string => {
    const key = `${pos.x.toFixed(1)},${pos.y.toFixed(1)}`;
    
    // Check spatial hash for nearby node
    const nearby = spatialHash.queryNearby(pos, settings.minNodeDist ?? 100);
    if (nearby) {
      const existingId = nodeMap.get(nearby);
      if (existingId) {
        // Merge roles: keep the more important one
        const existingNode = nodes.get(existingId);
        if (existingNode && existingNode.role) {
          if (role === 'junction' || role === 'anchor') {
            existingNode.role = role;
          }
        }
        return existingId;
      }
    }

    // Create new node
    const nodeId = `HW_${nodeIdCounter++}`;
    nodeMap.set(key, nodeId);
    spatialHash.insert(pos, key);
    
    // Create the TravelNode now
    const stat = computeNodeStat(pos, rng);
    nodes.set(nodeId, {
      id: nodeId,
      pos,
      stat,
      neighbors: [],
      role,
    });
    
    return nodeId;
  };

  // 1. Add junction nodes
  for (const [jid, pos] of geometry.junctions.entries()) {
    const nodeId = getOrCreateNodeAtPos(pos, 'junction');
    requiredNodes.push({ pos, role: 'junction' });
  }

  // 2. Add endpoint nodes (first and last points of each polyline)
  for (const polyline of geometry.polylines) {
    if (polyline.points.length === 0) continue;
    
    const firstPos = polyline.points[0];
    const lastPos = polyline.points[polyline.points.length - 1];

    // Check if endpoints are not already junctions
    const isFirstJunction = Array.from(geometry.junctions.values()).some(
      j => Math.hypot(j.x - firstPos.x, j.y - firstPos.y) < 50
    );
    const isLastJunction = Array.from(geometry.junctions.values()).some(
      j => Math.hypot(j.x - lastPos.x, j.y - lastPos.y) < 50
    );

    if (!isFirstJunction) {
      const nodeId = getOrCreateNodeAtPos(firstPos, 'endpoint');
      requiredNodes.push({ pos: firstPos, role: 'endpoint', polylineId: polyline.id });
    }
    if (!isLastJunction && polyline.points.length > 1) {
      const nodeId = getOrCreateNodeAtPos(lastPos, 'endpoint');
      requiredNodes.push({ pos: lastPos, role: 'endpoint', polylineId: polyline.id });
    }
  }

  // 3. Detect corners along polylines (turn angle > threshold)
  for (const polyline of geometry.polylines) {
    if (polyline.points.length < 3) continue;

    for (let i = 1; i < polyline.points.length - 1; i++) {
      const prev = polyline.points[i - 1];
      const curr = polyline.points[i];
      const next = polyline.points[i + 1];

      const angle1 = angleBetweenPoints(prev.x, prev.y, curr.x, curr.y);
      const angle2 = angleBetweenPoints(curr.x, curr.y, next.x, next.y);
      const turnAngle = Math.abs(normalizeAngle(angle2 - angle1));
      
      // Handle wraparound
      const actualTurn = turnAngle > 180 ? 360 - turnAngle : turnAngle;

      if (actualTurn > cornerAngleDeg) {
        const nodeId = getOrCreateNodeAtPos(curr, 'corner');
        requiredNodes.push({ pos: curr, role: 'corner', polylineId: polyline.id });
      }
    }
  }

  // 4. Add anchor nodes (for cluster attachment)
  for (const [anchorId, pos] of anchors.entries()) {
    const nodeId = getOrCreateNodeAtPos(pos, 'anchor');
    requiredNodes.push({ pos, role: 'anchor', anchorId, polylineId: undefined });
  }

  // 5. Adaptive refinement: insert intermediate nodes between required nodes
  // if edge length > maxEdgeLen or curve error > curveMaxError
  // (Simplified for now - full implementation would refine based on curve error)
  const refinedRequiredNodes = [...requiredNodes];
  
  // Add intermediate nodes if edge length exceeds maxEdgeLen
  for (const polyline of geometry.polylines) {
    const polylineRequiredNodes = refinedRequiredNodes.filter(rn => rn.polylineId === polyline.id);
    
    // Sort by position along polyline
    polylineRequiredNodes.sort((a, b) => {
      const distA = Math.hypot(a.pos.x - polyline.points[0].x, a.pos.y - polyline.points[0].y);
      const distB = Math.hypot(b.pos.x - polyline.points[0].x, b.pos.y - polyline.points[0].y);
      return distA - distB;
    });

    // Check each segment and insert intermediate nodes if needed
    for (let i = 0; i < polylineRequiredNodes.length - 1; i++) {
      const a = polylineRequiredNodes[i];
      const b = polylineRequiredNodes[i + 1];
      const dist = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y);
      
      if (dist > maxEdgeLen) {
        // Insert intermediate nodes
        const steps = Math.ceil(dist / maxEdgeLen);
        for (let j = 1; j < steps; j++) {
          const t = j / steps;
          const intermediatePos: Vec2 = {
            x: a.pos.x + t * (b.pos.x - a.pos.x),
            y: a.pos.y + t * (b.pos.y - a.pos.y),
          };
          const nodeId = getOrCreateNodeAtPos(intermediatePos, 'travel');
          refinedRequiredNodes.push({
            pos: intermediatePos,
            role: 'travel',
            polylineId: polyline.id,
          });
        }
      }
    }
  }

  // 6. Build edges between nodes along polylines
  for (const polyline of geometry.polylines) {
    const polylineNodes: TravelNode[] = [];
    for (const reqNode of refinedRequiredNodes) {
      if (reqNode.polylineId === polyline.id) {
        const nodeKey = `${reqNode.pos.x.toFixed(1)},${reqNode.pos.y.toFixed(1)}`;
        const nodeId = nodeMap.get(nodeKey);
        if (nodeId) {
          const node = nodes.get(nodeId);
          if (node) polylineNodes.push(node);
        }
      }
    }

    // Sort nodes along polyline by distance from start
    polylineNodes.sort((a, b) => {
      const distA = Math.hypot(a.pos.x - polyline.points[0].x, a.pos.y - polyline.points[0].y);
      const distB = Math.hypot(b.pos.x - polyline.points[0].x, b.pos.y - polyline.points[0].y);
      return distA - distB;
    });

    // Connect adjacent nodes
    for (let i = 0; i < polylineNodes.length - 1; i++) {
      const a = polylineNodes[i];
      const b = polylineNodes[i + 1];
      if (!a.neighbors.includes(b.id)) {
        a.neighbors.push(b.id);
        b.neighbors.push(a.id);
      }
    }
  }

  return { nodes, anchors, requiredNodes: refinedRequiredNodes };
}


/**
 * Compute arc-length parametrization of a polyline.
 */
function computeArcLengths(points: Vec2[]): number[] {
  const lengths = [0];
  let total = 0;

  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    total += Math.hypot(dx, dy);
    lengths.push(total);
  }

  return lengths;
}

/**
 * Interpolate position along polyline by arc length.
 */
function interpolateByArcLength(points: Vec2[], arcLengths: number[], targetLength: number): Vec2 | null {
  if (points.length === 0 || arcLengths.length === 0) return null;
  if (targetLength <= 0) return points[0];
  if (targetLength >= arcLengths[arcLengths.length - 1]) return points[points.length - 1];

  // Find segment containing target length
  for (let i = 1; i < arcLengths.length; i++) {
    if (targetLength <= arcLengths[i]) {
      const t = (targetLength - arcLengths[i - 1]) / (arcLengths[i] - arcLengths[i - 1]);
      return {
        x: points[i - 1].x + t * (points[i].x - points[i - 1].x),
        y: points[i - 1].y + t * (points[i].y - points[i - 1].y),
      };
    }
  }

  return points[points.length - 1];
}

/**
 * Simple spatial hash for clearance queries.
 */
class SpatialHash {
  private cellSize: number;
  private grid: Map<string, Vec2[]>;

  constructor(cellSize: number) {
    this.cellSize = cellSize;
    this.grid = new Map();
  }

  private cellKey(pos: Vec2): string {
    const cx = Math.floor(pos.x / this.cellSize);
    const cy = Math.floor(pos.y / this.cellSize);
    return `${cx},${cy}`;
  }

  insert(pos: Vec2, id?: string): void {
    const key = this.cellKey(pos);
    const bucket = this.grid.get(key) ?? [];
    bucket.push(pos);
    this.grid.set(key, bucket);
  }

  queryClearance(pos: Vec2, radius: number): number {
    const cx = Math.floor(pos.x / this.cellSize);
    const cy = Math.floor(pos.y / this.cellSize);
    const checkRadius = Math.ceil(radius / this.cellSize);
    let minDist = radius;

    for (let dx = -checkRadius; dx <= checkRadius; dx++) {
      for (let dy = -checkRadius; dy <= checkRadius; dy++) {
        const key = `${cx + dx},${cy + dy}`;
        const bucket = this.grid.get(key);
        if (!bucket) continue;

        for (const otherPos of bucket) {
          const dist = Math.hypot(pos.x - otherPos.x, pos.y - otherPos.y);
          if (dist < minDist) minDist = dist;
        }
      }
    }

    return minDist;
  }

  queryNearby(pos: Vec2, radius: number): string | null {
    const cx = Math.floor(pos.x / this.cellSize);
    const cy = Math.floor(pos.y / this.cellSize);
    const checkRadius = Math.ceil(radius / this.cellSize);

    for (let dx = -checkRadius; dx <= checkRadius; dx++) {
      for (let dy = -checkRadius; dy <= checkRadius; dy++) {
        const key = `${cx + dx},${cy + dy}`;
        const bucket = this.grid.get(key);
        if (!bucket) continue;

        for (const otherPos of bucket) {
          const dist = Math.hypot(pos.x - otherPos.x, pos.y - otherPos.y);
          if (dist <= radius) {
            return `${otherPos.x.toFixed(1)},${otherPos.y.toFixed(1)}`;
          }
        }
      }
    }

    return null;
  }
}

/**
 * Compute node stat based on position (STR/DEX/INT wedges).
 */
function computeNodeStat(pos: Vec2, rng: SeededRNG): NodeArchetype {
  const angle = (Math.atan2(pos.y, pos.x) * 180) / Math.PI;
  const normalizedAngle = normalizeAngle(angle);

  // STR: 165-225, DEX: 255-315, INT: 30-90
  if (normalizedAngle >= 165 && normalizedAngle <= 225) return 'TRAVEL_STR';
  if (normalizedAngle >= 255 && normalizedAngle <= 315) return 'TRAVEL_DEX';
  if ((normalizedAngle >= 0 && normalizedAngle <= 90) || normalizedAngle >= 330) return 'TRAVEL_INT';
  
  return 'TRAVEL_MIX';
}


