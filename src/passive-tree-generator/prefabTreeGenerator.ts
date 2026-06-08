/**
 * Prefab-Based Tree Generator V10
 * Based on documentation/treegen/v6
 * 
 * Core idea: Assemble prebuilt orbital pieces (prefabs) via socket grammar
 * - Load highway and cluster prefabs from catalog
 * - Build macro highway plan using prefab pieces
 * - Materialize highways into travel nodes
 * - Attach cluster prefabs to highway attachment points
 * - Spatial polish (collision, corridors, relaxation)
 * - Validation and repair
 */

import type { HighwayPiece, ClusterPiece, Vec2, SocketGrammar, NodeRole } from './prefabTypes';
import type { TreeSettings } from './settings';
import { DEFAULT_SETTINGS } from './settings';
import { PrefabCatalog, DEFAULT_SOCKET_GRAMMAR } from './prefabLoader';

interface GeneratedNode {
  skill: number;
  name: string;
  icon: string;
  stats?: string[];
  group: number;
  orbit: number;
  orbitIndex: number;
  out: number[];
  in: number[];
  isNotable?: boolean;
  isKeystone?: boolean;
  isJewelSocket?: boolean;
  classStartIndex?: number;
  ascendancyName?: string;
  grantedStrength?: number;
  grantedDexterity?: number;
  grantedIntelligence?: number;
}

interface GeneratedGroup {
  x: number;
  y: number;
  orbits: number[];
  nodes: number[];
  background?: {
    image: string;
    isHalfImage?: boolean;
  };
}

type ThemeTag = 'STR' | 'DEX' | 'INT' | 'STR/DEX' | 'STR/INT' | 'DEX/INT';

interface PlacedHighwayPiece {
  prefab: HighwayPiece;
  transform: {
    position: Vec2;
    rotation: number; // degrees
    mirror?: boolean;
  };
  worldPath: Vec2[];
  sockets: Array<{ socket: any; worldPos: Vec2; worldDir: Vec2 }>;
  attachmentPoints: Array<{ point: any; worldPos: Vec2; worldNormal: Vec2 }>;
}

interface PlacedClusterPiece {
  prefab: ClusterPiece;
  groupId: number;
  transform: {
    position: Vec2;
    rotation: number; // orbitIndex offset
    variant?: string;
  };
  nodeIds: number[];
  gatewayNodeId: number;
  anchorTravelNodeId: number;
  themeTag: ThemeTag;
}

interface TravelNode {
  nodeId: number;
  groupId: number;
  x: number;
  y: number;
  region: ThemeTag;
}

// Spatial hash for deduplication
type Point = { x: number; y: number };

class SpatialHash {
  private cell: number;
  private buckets: Map<string, string[]> = new Map();
  private pos: Map<string, Point> = new Map();

  constructor(cellSize: number) {
    this.cell = Math.max(1, cellSize);
  }

  private keyFor(p: Point): string {
    const cx = Math.floor(p.x / this.cell);
    const cy = Math.floor(p.y / this.cell);
    return `${cx},${cy}`;
  }

  insert(id: string, p: Point) {
    this.pos.set(id, p);
    const k = this.keyFor(p);
    const arr = this.buckets.get(k) ?? [];
    arr.push(id);
    this.buckets.set(k, arr);
  }

  findNear(p: Point, eps: number): string | null {
    const cx = Math.floor(p.x / this.cell);
    const cy = Math.floor(p.y / this.cell);
    const eps2 = eps * eps;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const k = `${cx + dx},${cy + dy}`;
        const ids = this.buckets.get(k);
        if (!ids) continue;

        for (const id of ids) {
          const q = this.pos.get(id);
          if (!q) continue;
          const ddx = q.x - p.x;
          const ddy = q.y - p.y;
          if (ddx * ddx + ddy * ddy <= eps2) return id;
        }
      }
    }
    return null;
  }

  getPos(id: string): Point | undefined {
    return this.pos.get(id);
  }
}

export class PrefabTreeGeneratorV10 {
  private nodeIdCounter = 1;
  private groupIdCounter = 0;
  private nodes: Record<number, GeneratedNode> = {};
  private groups: Record<number, GeneratedGroup> = {};

  // PoE constants
  private constants = {
    orbitRadii: [0, 82, 162, 335, 493, 662, 846],
    skillsPerOrbit: [1, 6, 16, 16, 40, 72, 72]
  };

  // Settings
  private settings: TreeSettings;

  // Prefab catalog
  private catalog: PrefabCatalog;

  // Macro highway plan
  private placedHighways: PlacedHighwayPiece[] = [];
  private travelNodes: TravelNode[] = [];
  private travelSegments: Array<{ from: TravelNode; to: TravelNode }> = [];

  // Clusters
  private placedClusters: PlacedClusterPiece[] = [];

  // Spatial systems
  private travelNodeHash: SpatialHash;
  private obstacles: Array<{ x: number; y: number; r: number }> = [];

  // RNG
  private rngState: number;

  constructor(settings?: Partial<TreeSettings>) {
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.catalog = new PrefabCatalog();
    this.rngState = this.hashSeed(this.settings.seed);
    this.travelNodeHash = new SpatialHash(80);
  }

  generate(): any {
    console.log('=== GENERATING PREFAB-BASED SKILL TREE V10 ===');
    console.log('Based on documentation/treegen/v6 (Prefab + Socket Grammar)');
    console.log(`Seed: ${this.settings.seed}`);
    console.log(`Tree Radius: ${this.settings.treeRadius}`);
    console.log(`Target Clusters: ${this.settings.targetClusterCount}`);

    // Step 1: Build macro highway plan
    this.buildMacroHighwayPlan();

    // Step 2: Materialize highways into travel nodes
    this.materializeHighways();

    // Step 3: Reserve corridors around highways
    this.reserveCorridors();

    // Step 4: Attach clusters
    this.attachClusters();

    // Step 5: Spatial polish (relaxation + optional rerouting)
    this.spatialPolish();

    // Step 6: Validate and repair
    this.validateAndRepair();

    // Step 7: Serialize to JSON
    const bounds = this.computeBounds();

    console.log(`\n=== GENERATION COMPLETE ===`);
    console.log(`Placed highways: ${this.placedHighways.length}`);
    console.log(`Travel nodes: ${this.travelNodes.length}`);
    console.log(`Placed clusters: ${this.placedClusters.length}`);
    console.log(`Total groups: ${Object.keys(this.groups).length}`);
    console.log(`Total nodes: ${Object.keys(this.nodes).length}`);

    return this.buildOutput(bounds);
  }

  // ============================================================================
  // STEP 1: Build Macro Highway Plan
  // ============================================================================

  private buildMacroHighwayPlan(): void {
    console.log('\n[1/7] Building macro highway plan...');

    // 1.1 Place hub
    const hub = this.createHubPiece();
    const hubPlacement: PlacedHighwayPiece = {
      prefab: hub,
      transform: { position: { x: 0, y: 0 }, rotation: 0 },
      worldPath: this.transformPath(hub.path, { position: { x: 0, y: 0 }, rotation: 0 }),
      sockets: [],
      attachmentPoints: []
    };
    this.placedHighways.push(hubPlacement);

    // 1.2 Create macro rings
    for (let ringIdx = 0; ringIdx < this.settings.ringCount; ringIdx++) {
      const radius = this.settings.ringRadii[ringIdx];
      const numArcs = 4 + ringIdx * 2; // More arcs for outer rings
      
      // Only create ring if we have enough arcs (skip if too sparse)
      if (numArcs >= 2) {
        for (let arcIdx = 0; arcIdx < numArcs; arcIdx++) {
          const angleStart = (arcIdx / numArcs) * 2 * Math.PI;
          const angleEnd = ((arcIdx + 1) / numArcs) * 2 * Math.PI;
          const arcDegrees = (angleEnd - angleStart) * 180 / Math.PI;
          
          // Use appropriate ring arc prefab based on arc size
          let ringArc = this.catalog.getHighwayPiece("HW_RING_ARC_60");
          if (arcDegrees < 45) ringArc = this.catalog.getHighwayPiece("HW_RING_ARC_30") || ringArc;
          else if (arcDegrees > 90) ringArc = this.catalog.getHighwayPiece("HW_RING_ARC_90") || ringArc;
          
          if (!ringArc) {
            // Fallback: use straight as ring arc
            ringArc = this.catalog.getHighwayPiece("HW_STRAIGHT_600") || this.catalog.getAllHighwayPieces()[0];
          }
          
          if (ringArc) {
            const centerAngle = (angleStart + angleEnd) / 2;
            const placement = this.placeRingArc(ringArc, radius, centerAngle, arcDegrees);
            if (placement) {
              this.placedHighways.push(placement);
            }
          }
        }
      }
    }

    // 1.3 Add spokes from hub to rings
    const spokeAngles = [
      this.settings.wedgeAnglesDeg.INT * Math.PI / 180,
      this.settings.wedgeAnglesDeg.DEX * Math.PI / 180,
      this.settings.wedgeAnglesDeg.STR * Math.PI / 180
    ];

    for (let wedgeIdx = 0; wedgeIdx < spokeAngles.length; wedgeIdx++) {
      const angle = spokeAngles[wedgeIdx];
      for (let i = 0; i < this.settings.spokesPerWedge; i++) {
        const spoke = this.catalog.getHighwayPiece("HW_SPOKE_MED") || this.catalog.getHighwayPiece("HW_STRAIGHT_1200");
        if (spoke) {
          const ringIdx = Math.min(i, this.settings.ringRadii.length - 1);
          const targetRadius = this.settings.ringRadii[ringIdx];
          
          // Place spoke from hub outward
          const startRadius = i === 0 ? 0 : (i > 0 ? this.settings.ringRadii[ringIdx - 1] : 0);
          const placement = this.placeSpoke(spoke, angle, startRadius, targetRadius);
          if (placement) {
            this.placedHighways.push(placement);
          }
        }
      }
    }

    // 1.4 Add diagonal bridges
    for (let i = 0; i < this.settings.diagonalBridgeCount; i++) {
      const bridge = this.catalog.getHighwayPiece("HW_STRAIGHT_1200");
      if (bridge) {
        const placement = this.placeDiagonalBridge(bridge, i);
        if (placement && !this.wouldCreateTooManyCrossings(placement)) {
          this.placedHighways.push(placement);
        }
      }
    }

    // 1.5 Compute world paths and sockets for all placed highways
    for (const placed of this.placedHighways) {
      placed.worldPath = this.transformPath(placed.prefab.path, placed.transform);
      placed.sockets = this.computeWorldSockets(placed);
      placed.attachmentPoints = this.computeWorldAttachmentPoints(placed);
    }

    console.log(`  Placed ${this.placedHighways.length} highway pieces`);
  }

  private createHubPiece(): HighwayPiece {
    // Create a hub with paths in 3 directions (one per quadrant)
    const hubPath: Vec2[] = [{ x: 0, y: 0 }]; // Center
    
    // Add paths outward for each quadrant
    const angles = [
      this.settings.wedgeAnglesDeg.INT * Math.PI / 180,
      this.settings.wedgeAnglesDeg.DEX * Math.PI / 180,
      this.settings.wedgeAnglesDeg.STR * Math.PI / 180
    ];

    for (const angle of angles) {
      const length = 400;
      hubPath.push({
        x: Math.cos(angle) * length,
        y: Math.sin(angle) * length
      });
    }

    return {
      id: "HW_HUB",
      kind: "highway",
      family: "junction",
      spacingHint: 240,
      path: hubPath,
      sockets: [
        { type: "HW_END", at: 0.0, dir: { x: 0, y: 0 } }, // Center
        { type: "HW_SPOKE_JOIN", at: 0.33, dir: { x: Math.cos(angles[0]), y: Math.sin(angles[0]) } },
        { type: "HW_SPOKE_JOIN", at: 0.67, dir: { x: Math.cos(angles[1]), y: Math.sin(angles[1]) } },
        { type: "HW_SPOKE_JOIN", at: 1.0, dir: { x: Math.cos(angles[2]), y: Math.sin(angles[2]) } }
      ],
      attachmentPoints: [
        { t: 0.5, side: "either", tags: ["hub"] }
      ]
    };
  }

  private placeRingArc(prefab: HighwayPiece, radius: number, centerAngle: number, arcDegrees: number): PlacedHighwayPiece | null {
    // Place ring arc at radius with center angle
    // For ring arcs, we want to place them along the circle
    // The prefab path should be transformed to follow the arc
    
    // Add jitter to radius for organic look
    const jitter = (this.random() - 0.5) * 200;
    const finalRadius = Math.max(radius * 0.7, radius + jitter);
    
    // Place at start of arc
    const startX = Math.cos(centerAngle - arcDegrees * Math.PI / 360) * finalRadius;
    const startY = Math.sin(centerAngle - arcDegrees * Math.PI / 360) * finalRadius;
    const rotation = (centerAngle * 180 / Math.PI) + 90;

    return {
      prefab,
      transform: { position: { x: startX, y: startY }, rotation },
      worldPath: [],
      sockets: [],
      attachmentPoints: []
    };
  }

  private placeSpoke(prefab: HighwayPiece, angle: number, startRadius: number, targetRadius: number): PlacedHighwayPiece | null {
    // Place spoke from startRadius to targetRadius along angle
    const startX = Math.cos(angle) * startRadius;
    const startY = Math.sin(angle) * startRadius;
    const rotation = (angle * 180 / Math.PI) + 90;

    // Add small jitter for organic look
    const jitter = (this.random() - 0.5) * 100;
    const jitterAngle = angle + (this.random() - 0.5) * 0.1;
    const finalX = Math.cos(jitterAngle) * startRadius + Math.cos(jitterAngle + Math.PI / 2) * jitter;
    const finalY = Math.sin(jitterAngle) * startRadius + Math.sin(jitterAngle + Math.PI / 2) * jitter;

    // Note: Prefab path length will be handled during materialization
    // The placement here just positions the prefab start point

    return {
      prefab,
      transform: { position: { x: finalX, y: finalY }, rotation },
      worldPath: [],
      sockets: [],
      attachmentPoints: []
    };
  }

  private getPathLength(path: Vec2[]): number {
    if (path.length < 2) return 0;
    let length = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const dx = path[i + 1].x - path[i].x;
      const dy = path[i + 1].y - path[i].y;
      length += Math.sqrt(dx * dx + dy * dy);
    }
    return length;
  }

  private placeDiagonalBridge(prefab: HighwayPiece, index: number): PlacedHighwayPiece | null {
    // Place diagonals between rings
    const ring1 = this.settings.ringRadii[Math.floor(index % this.settings.ringRadii.length)];
    const ring2 = this.settings.ringRadii[Math.min(Math.floor(index % this.settings.ringRadii.length) + 1, this.settings.ringRadii.length - 1)];
    
    const angle1 = (index * 0.7) % (2 * Math.PI);
    const angle2 = ((index * 0.7) + 0.5) % (2 * Math.PI);

    const x1 = Math.cos(angle1) * ring1;
    const y1 = Math.sin(angle1) * ring1;
    const x2 = Math.cos(angle2) * ring2;
    const y2 = Math.sin(angle2) * ring2;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const rotation = Math.atan2(dy, dx) * 180 / Math.PI;

    return {
      prefab,
      transform: { position: { x: x1, y: y1 }, rotation },
      worldPath: [],
      sockets: [],
      attachmentPoints: []
    };
  }

  private transformPath(path: Vec2[], transform: { position: Vec2; rotation: number; mirror?: boolean }): Vec2[] {
    const cos = Math.cos(transform.rotation * Math.PI / 180);
    const sin = Math.sin(transform.rotation * Math.PI / 180);
    const mirror = transform.mirror ? -1 : 1;

    return path.map(p => {
      const rotated = {
        x: p.x * cos - p.y * sin * mirror,
        y: p.x * sin * mirror + p.y * cos
      };
      return {
        x: rotated.x + transform.position.x,
        y: rotated.y + transform.position.y
      };
    });
  }

  private computeWorldSockets(placed: PlacedHighwayPiece): Array<{ socket: any; worldPos: Vec2; worldDir: Vec2 }> {
    const sockets: Array<{ socket: any; worldPos: Vec2; worldDir: Vec2 }> = [];

    for (const socket of placed.prefab.sockets) {
      if (socket.at !== undefined) {
        const t = socket.at;
        const path = placed.worldPath;
        if (path.length >= 2) {
          const worldPos = this.interpolateAlongPath(path, t);

          // Compute direction at this point
          const eps = 0.01;
          const t1 = Math.max(0, t - eps);
          const t2 = Math.min(1, t + eps);
          const p1 = this.interpolateAlongPath(path, t1);
          const p2 = this.interpolateAlongPath(path, t2);
          
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.sqrt(dx * dx + dy * dy);
          const worldDir = len > 0 ? { x: dx / len, y: dy / len } : (socket.dir || { x: 1, y: 0 });

          sockets.push({ socket, worldPos, worldDir });
        } else if (path.length === 1) {
          // Single point path
          sockets.push({
            socket,
            worldPos: path[0],
            worldDir: socket.dir || { x: 1, y: 0 }
          });
        }
      }
    }

    return sockets;
  }

  private computeWorldAttachmentPoints(placed: PlacedHighwayPiece): Array<{ point: any; worldPos: Vec2; worldNormal: Vec2 }> {
    const points: Array<{ point: any; worldPos: Vec2; worldNormal: Vec2 }> = [];

    for (const attachPoint of placed.prefab.attachmentPoints) {
      const t = attachPoint.t;
      const path = placed.worldPath;
      if (path.length >= 2) {
        const worldPos = this.interpolateAlongPath(path, t);

        // Compute tangent direction at this point
        const eps = 0.01;
        const t1 = Math.max(0, t - eps);
        const t2 = Math.min(1, t + eps);
        const p1 = this.interpolateAlongPath(path, t1);
        const p2 = this.interpolateAlongPath(path, t2);
        
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        const tangent = len > 0 ? { x: dx / len, y: dy / len } : { x: 1, y: 0 };
        
        // Perpendicular normal (left or right)
        const worldNormal = attachPoint.side === 'left' 
          ? { x: -tangent.y, y: tangent.x }
          : attachPoint.side === 'right'
          ? { x: tangent.y, y: -tangent.x }
          : (this.random() > 0.5 ? { x: -tangent.y, y: tangent.x } : { x: tangent.y, y: -tangent.x });

        points.push({ point: attachPoint, worldPos, worldNormal });
      } else if (path.length === 1) {
        // Single point - use default normal
        const defaultNormal = { x: 1, y: 0 };
        points.push({ point: attachPoint, worldPos: path[0], worldNormal: defaultNormal });
      }
    }

    return points;
  }

  private wouldCreateTooManyCrossings(placement: PlacedHighwayPiece): boolean {
    // Simplified crossing check
    if (placement.worldPath.length < 2) return false;
    
    let crossings = 0;
    for (const existing of this.placedHighways) {
      if (existing.worldPath.length < 2) continue;
      
      for (let i = 0; i < placement.worldPath.length - 1; i++) {
        for (let j = 0; j < existing.worldPath.length - 1; j++) {
          if (this.segmentsIntersect(
            placement.worldPath[i],
            placement.worldPath[i + 1],
            existing.worldPath[j],
            existing.worldPath[j + 1]
          )) {
            crossings++;
            if (crossings > 2) return true;
          }
        }
      }
    }
    return false;
  }

  private segmentsIntersect(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2): boolean {
    const orient = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const o1 = orient(p1, p2, p3);
    const o2 = orient(p1, p2, p4);
    const o3 = orient(p3, p4, p1);
    const o4 = orient(p3, p4, p2);
    return (o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0);
  }

  // ============================================================================
  // STEP 2: Materialize Highways into Travel Nodes
  // ============================================================================

  private materializeHighways(): void {
    console.log('\n[2/7] Materializing highways into travel nodes...');

    const defaultSpacing = this.settings.travelSpacing || 240;

    for (const placed of this.placedHighways) {
      // Ensure world path is computed
      if (placed.worldPath.length === 0) {
        placed.worldPath = this.transformPath(placed.prefab.path, placed.transform);
      }
      
      const path = placed.worldPath;
      if (path.length < 2) continue;

      // Use prefab spacing hint or default
      const spacing = placed.prefab.spacingHint || defaultSpacing;

      // Resample entire path at travel spacing
      const totalLength = this.getPathLength(path);
      if (totalLength < spacing) {
        // Very short path, just add both endpoints
        const startNode = this.getOrCreateTravelNodeAt(path[0].x, path[0].y, this.getThemeAt(path[0].x, path[0].y));
        const endNode = this.getOrCreateTravelNodeAt(path[path.length - 1].x, path[path.length - 1].y, this.getThemeAt(path[path.length - 1].x, path[path.length - 1].y));
        
        if (startNode.groupId !== endNode.groupId) {
          this.addTravelSegment(startNode, endNode);
        }
        continue;
      }

      // Subdivide entire polyline at uniform spacing
      const numPoints = Math.max(2, Math.ceil(totalLength / spacing) + 1);
      const travelNodesOnPath: TravelNode[] = [];
      
      for (let p = 0; p < numPoints; p++) {
        const t = p / (numPoints - 1);
        const point = this.interpolateAlongPath(path, t);
        const node = this.getOrCreateTravelNodeAt(point.x, point.y, this.getThemeAt(point.x, point.y));
        
        // Dedupe within this path
        if (!travelNodesOnPath.find(n => n.groupId === node.groupId)) {
          travelNodesOnPath.push(node);
        }
      }

      // Create segments between consecutive nodes
      for (let i = 0; i < travelNodesOnPath.length - 1; i++) {
        this.addTravelSegment(travelNodesOnPath[i], travelNodesOnPath[i + 1]);
      }
    }

    console.log(`  Created ${this.travelNodes.length} travel nodes`);
    console.log(`  Created ${this.travelSegments.length} travel segments`);
  }

  private interpolateAlongPath(path: Vec2[], t: number): Vec2 {
    if (t <= 0) return path[0];
    if (t >= 1) return path[path.length - 1];

    // Calculate cumulative distances
    const distances: number[] = [0];
    let totalDist = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const dx = path[i + 1].x - path[i].x;
      const dy = path[i + 1].y - path[i].y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      totalDist += dist;
      distances.push(totalDist);
    }

    // Find segment
    const targetDist = totalDist * t;
    let segmentIdx = 0;
    for (let i = 0; i < distances.length - 1; i++) {
      if (targetDist >= distances[i] && targetDist <= distances[i + 1]) {
        segmentIdx = i;
        break;
      }
    }

    // Interpolate within segment
    const segStartDist = distances[segmentIdx];
    const segEndDist = distances[segmentIdx + 1];
    const segLength = segEndDist - segStartDist;
    const segT = segLength > 0 ? (targetDist - segStartDist) / segLength : 0;

    const start = path[segmentIdx];
    const end = path[Math.min(segmentIdx + 1, path.length - 1)];
    
    return {
      x: start.x + (end.x - start.x) * segT,
      y: start.y + (end.y - start.y) * segT
    };
  }

  private addTravelSegment(from: TravelNode, to: TravelNode): void {
    // Check if segment already exists
    if (!this.travelSegments.find(s => 
      (s.from.groupId === from.groupId && s.to.groupId === to.groupId) ||
      (s.from.groupId === to.groupId && s.to.groupId === from.groupId)
    )) {
      this.travelSegments.push({ from, to });
    }
  }

  private getOrCreateTravelNodeAt(x: number, y: number, theme: ThemeTag): TravelNode {
    const snappedX = Math.round(x);
    const snappedY = Math.round(y);
    const point: Point = { x: snappedX, y: snappedY };

    // Check spatial hash
    const existingId = this.travelNodeHash.findNear(point, 50);
    if (existingId) {
      const existingNode = this.travelNodes.find(n => String(n.groupId) === existingId);
      if (existingNode) {
        return existingNode;
      }
    }

    // Create new travel node
    const groupId = this.groupIdCounter++;
    const nodeId = this.nodeIdCounter++;
    const groupIdStr = String(groupId);

    this.groups[groupId] = {
      x: snappedX,
      y: snappedY,
      orbits: [0],
      nodes: [nodeId]
    };

    const stats: string[] = [];
    let icon: string;
    let name: string;

    if (theme === 'STR' || theme === 'STR/DEX' || theme === 'STR/INT') {
      stats.push('+5 to Strength');
      icon = 'Art/2DArt/SkillIcons/passives/plusstrength.png';
      name = 'Strength';
    } else if (theme === 'DEX' || theme === 'DEX/INT') {
      stats.push('+5 to Dexterity');
      icon = 'Art/2DArt/SkillIcons/passives/plusdexterity.png';
      name = 'Dexterity';
    } else {
      stats.push('+5 to Intelligence');
      icon = 'Art/2DArt/SkillIcons/passives/plusintelligence.png';
      name = 'Intelligence';
    }

    this.nodes[nodeId] = {
      skill: nodeId,
      name,
      icon,
      stats,
      group: groupId,
      orbit: 0,
      orbitIndex: 0,
      out: [],
      in: [],
      grantedStrength: theme === 'STR' ? 5 : 0,
      grantedDexterity: theme === 'DEX' ? 5 : 0,
      grantedIntelligence: theme === 'INT' ? 5 : 0
    };

    const travelNode: TravelNode = {
      nodeId,
      groupId,
      x: snappedX,
      y: snappedY,
      region: theme
    };

    this.travelNodeHash.insert(groupIdStr, point);
    this.travelNodes.push(travelNode);
    
    return travelNode;
  }

  private getThemeAt(x: number, y: number): ThemeTag {
    const angle = Math.atan2(y, x);
    const angleDeg = (angle * 180) / Math.PI;

    const distToInt = Math.min(Math.abs(angleDeg - this.settings.wedgeAnglesDeg.INT), Math.abs(angleDeg - (this.settings.wedgeAnglesDeg.INT + 360)));
    const distToDex = Math.min(Math.abs(angleDeg - this.settings.wedgeAnglesDeg.DEX), Math.abs(angleDeg - (this.settings.wedgeAnglesDeg.DEX + 360)));
    const distToStr = Math.min(Math.abs(angleDeg - this.settings.wedgeAnglesDeg.STR), Math.abs(angleDeg - (this.settings.wedgeAnglesDeg.STR + 360)));

    if (distToInt < distToDex && distToInt < distToStr) return 'INT';
    if (distToDex < distToStr) return 'DEX';
    return 'STR';
  }

  // ============================================================================
  // STEP 3: Reserve Corridors
  // ============================================================================

  private reserveCorridors(): void {
    console.log('\n[3/7] Reserving corridors around highways...');

    // Add corridor obstacles for each highway segment
    for (const segment of this.travelSegments) {
      const corridorRadius = this.settings.corridorRadius;
      // Store corridor as obstacle (simplified: use segment midpoint)
      const midX = (segment.from.x + segment.to.x) / 2;
      const midY = (segment.from.y + segment.to.y) / 2;
      this.obstacles.push({ x: midX, y: midY, r: corridorRadius });
    }

    console.log(`  Reserved ${this.travelSegments.length} corridor obstacles`);
  }

  // ============================================================================
  // STEP 4: Attach Clusters
  // ============================================================================

  private attachClusters(): void {
    console.log('\n[4/7] Attaching cluster prefabs...');

    // Collect all attachment points
    const allAttachmentPoints: Array<{ 
      point: any; 
      worldPos: Vec2; 
      worldNormal: Vec2;
      travelNode?: TravelNode;
      theme: ThemeTag;
    }> = [];

    for (const placed of this.placedHighways) {
      for (const attach of placed.attachmentPoints) {
        // Find nearest travel node
        const nearestTravel = this.travelNodes.reduce((closest, current) => {
          const distToCurrent = Math.sqrt((current.x - attach.worldPos.x) ** 2 + (current.y - attach.worldPos.y) ** 2);
          const distToClosest = closest ? Math.sqrt((closest.x - attach.worldPos.x) ** 2 + (closest.y - attach.worldPos.y) ** 2) : Infinity;
          return distToCurrent < distToClosest ? current : closest;
        }, undefined as TravelNode | undefined);

        if (nearestTravel) {
          allAttachmentPoints.push({
            point: attach.point,
            worldPos: attach.worldPos,
            worldNormal: attach.worldNormal,
            travelNode: nearestTravel,
            theme: this.getThemeAt(attach.worldPos.x, attach.worldPos.y)
          });
        }
      }
    }

    // Shuffle attachment points for random placement
    const shuffled = [...allAttachmentPoints].sort(() => this.random() - 0.5);

    let placedCount = 0;
    const targetCount = this.settings.targetClusterCount;

    for (const attach of shuffled) {
      if (placedCount >= targetCount) break;

      // Sample chance based on distance from center
      const distFromCenter = Math.sqrt(attach.worldPos.x ** 2 + attach.worldPos.y ** 2);
      const centerFactor = 1 - (distFromCenter / this.settings.treeRadius);
      const placeChance = 0.2 + centerFactor * 0.4; // 20-60% chance

      if (this.random() > placeChance) continue;
      if (!attach.travelNode) continue;

      // Choose cluster prefab
      const clusterPrefab = this.chooseClusterPrefab(attach.theme);
      if (!clusterPrefab) continue;

      // Calculate cluster position
      const offset = clusterPrefab.footprintRadius + this.settings.corridorRadius + 100;
      const clusterX = attach.worldPos.x + attach.worldNormal.x * offset;
      const clusterY = attach.worldPos.y + attach.worldNormal.y * offset;

      // Check boundary
      if (Math.sqrt(clusterX ** 2 + clusterY ** 2) > this.settings.treeRadius - 500) continue;

      // Check collision
      if (this.canPlaceClusterAt(clusterX, clusterY, clusterPrefab)) {
        const cluster = this.instantiateCluster(clusterPrefab, clusterX, clusterY, attach.theme, attach.travelNode);
        if (cluster) {
          this.placedClusters.push(cluster);
          placedCount++;

          // Add obstacle
          this.obstacles.push({
            x: clusterX,
            y: clusterY,
            r: clusterPrefab.footprintRadius
          });
        }
      }
    }

    console.log(`  Attached ${placedCount} clusters`);
  }

  private chooseClusterPrefab(theme: ThemeTag): ClusterPiece | undefined {
    const allClusters = this.catalog.getAllClusterPieces();
    if (allClusters.length === 0) return undefined;

    // Weighted selection based on size class
    const candidates = allClusters.filter(c => {
      // Rare clusters (wheels) have lower chance
      if (c.maxOrbitUsed >= 4 && this.random() > this.settings.wheelChance) return false;
      return true;
    });

    return candidates[Math.floor(this.random() * candidates.length)];
  }

  private canPlaceClusterAt(x: number, y: number, prefab: ClusterPiece): boolean {
    const clusterRadius = prefab.footprintRadius;
    const requiredDistance = clusterRadius + this.settings.corridorRadius;

    // Check boundary
    const distFromCenter = Math.sqrt(x ** 2 + y ** 2);
    if (distFromCenter + clusterRadius > this.settings.treeRadius) return false;

    // Check collision with existing obstacles
    for (const obstacle of this.obstacles) {
      const dx = x - obstacle.x;
      const dy = y - obstacle.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < clusterRadius + obstacle.r) return false;
    }

    // Check corridor clearance
    for (const segment of this.travelSegments) {
      const distToRail = this.distanceToLineSegment(
        { x, y },
        { x: segment.from.x, y: segment.from.y },
        { x: segment.to.x, y: segment.to.y }
      );
      if (distToRail < requiredDistance) return false;
    }

    return true;
  }

  private distanceToLineSegment(point: Vec2, lineStart: Vec2, lineEnd: Vec2): number {
    const dx = lineEnd.x - lineStart.x;
    const dy = lineEnd.y - lineStart.y;
    const length2 = dx * dx + dy * dy;

    if (length2 === 0) {
      const dx2 = point.x - lineStart.x;
      const dy2 = point.y - lineStart.y;
      return Math.sqrt(dx2 * dx2 + dy2 * dy2);
    }

    const t = Math.max(0, Math.min(1, ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / length2));
    const proj = {
      x: lineStart.x + t * dx,
      y: lineStart.y + t * dy
    };

    const dx2 = point.x - proj.x;
    const dy2 = point.y - proj.y;
    return Math.sqrt(dx2 * dx2 + dy2 * dy2);
  }

  private instantiateCluster(prefab: ClusterPiece, x: number, y: number, theme: ThemeTag, anchorTravel: TravelNode): PlacedClusterPiece | null {
    const groupId = this.groupIdCounter++;
    const nodeIds: number[] = [];
    const slotToNodeId: Record<number, number> = {};

    // Random rotation offset
    const rotation = Math.floor(this.random() * this.constants.skillsPerOrbit[prefab.maxOrbitUsed]);

    // Apply variant if enabled
    const enabledSlots = new Set<number>();
    if (this.settings.enableVariants && prefab.variants && prefab.variants.length > 0) {
      const variant = prefab.variants[Math.floor(this.random() * prefab.variants.length)];
      if (variant.enableOptionalSlots) {
        variant.enableOptionalSlots.forEach(idx => enabledSlots.add(idx));
      }
    }

    // Create group
    this.groups[groupId] = {
      x: Math.round(x),
      y: Math.round(y),
      orbits: prefab.groupOrbits,
      nodes: [],
      background: prefab.backgroundKey ? { image: prefab.backgroundKey, isHalfImage: false } : undefined
    };

    // Instantiate slots
    for (let i = 0; i < prefab.slots.length; i++) {
      const slot = prefab.slots[i];
      
      // Skip optional slots unless enabled
      if (slot.optional && !enabledSlots.has(i) && this.random() < 0.5) continue;

      const nodeId = this.nodeIdCounter++;
      nodeIds.push(nodeId);
      slotToNodeId[i] = nodeId;

      // Apply rotation
      const rotatedIndex = (slot.orbitIndex + rotation) % this.constants.skillsPerOrbit[slot.orbit];

      this.nodes[nodeId] = {
        skill: nodeId,
        name: this.generateNodeName(slot.role),
        icon: this.getIcon(theme, slot.role),
        stats: this.getStats(theme, slot.role),
        group: groupId,
        orbit: slot.orbit,
        orbitIndex: rotatedIndex,
        isNotable: slot.role === 'notable',
        isKeystone: slot.role === 'keystone',
        isJewelSocket: slot.role === 'mastery' || slot.role === 'jewel_socket',
        out: [],
        in: []
      };

      this.groups[groupId].nodes.push(nodeId);
    }

    // Create internal edges
    for (const edge of prefab.edges) {
      const a = slotToNodeId[edge.a];
      const b = slotToNodeId[edge.b];
      if (a && b) {
        this.connectNodes(a, b);
      }
    }

    // Find entry node (gateway)
    const gatewayNodeId = slotToNodeId[prefab.entrySlot] || nodeIds[0];

    // Connect cluster entry to highway
    if (anchorTravel && gatewayNodeId) {
      this.connectNodes(anchorTravel.nodeId, gatewayNodeId);
    }

    return {
      prefab,
      groupId,
      transform: { position: { x, y }, rotation, variant: this.settings.enableVariants ? 'v1' : undefined },
      nodeIds,
      gatewayNodeId,
      anchorTravelNodeId: anchorTravel.nodeId,
      themeTag: theme
    };
  }

  private generateNodeName(role: NodeRole): string {
    if (role === 'notable') return 'Notable';
    if (role === 'keystone') return 'Keystone';
    if (role === 'mastery') return 'Mastery';
    if (role === 'entry') return 'Entry';
    if (role === 'travel') return 'Travel';
    return 'Passive';
  }

  private getIcon(theme: ThemeTag, role: NodeRole): string {
    if (role === 'notable') return 'Art/2DArt/SkillIcons/passives/NotablePassive.png';
    if (role === 'keystone') return 'Art/2DArt/SkillIcons/passives/Keystone.png';
    if (role === 'mastery') return 'Art/2DArt/SkillIcons/passives/mastery.png';
    if (role === 'travel') {
      if (theme === 'STR' || theme === 'STR/DEX' || theme === 'STR/INT') {
        return 'Art/2DArt/SkillIcons/passives/plusstrength.png';
      } else if (theme === 'DEX' || theme === 'DEX/INT') {
        return 'Art/2DArt/SkillIcons/passives/plusdexterity.png';
      } else {
        return 'Art/2DArt/SkillIcons/passives/plusintelligence.png';
      }
    }
    return 'Art/2DArt/SkillIcons/passives/passivepoint.png';
  }

  private getStats(theme: ThemeTag, role: NodeRole): string[] {
    if (role === 'notable') return ['+20 to maximum Life', '+10% increased Damage'];
    if (role === 'keystone') return ['Keystone'];
    if (role === 'mastery') return ['Mastery effect'];
    if (role === 'travel') {
      if (theme === 'STR' || theme === 'STR/DEX' || theme === 'STR/INT') {
        return ['+5 to Strength'];
      } else if (theme === 'DEX' || theme === 'DEX/INT') {
        return ['+5 to Dexterity'];
      } else {
        return ['+5 to Intelligence'];
      }
    }
    // Small passives
    if (theme === 'STR' || theme === 'STR/DEX' || theme === 'STR/INT') {
      return ['+10 to Strength', '+10 to maximum Life'];
    } else if (theme === 'DEX' || theme === 'DEX/INT') {
      return ['+10 to Dexterity', '+5% increased Attack Speed'];
    } else {
      return ['+10 to Intelligence', '+10 to maximum Mana'];
    }
  }

  private connectNodes(a: number, b: number): void {
    if (!this.nodes[a] || !this.nodes[b]) return;
    if (a === b) return;

    if (!this.nodes[a].out) this.nodes[a].out = [];
    if (!this.nodes[a].in) this.nodes[a].in = [];
    if (!this.nodes[b].out) this.nodes[b].out = [];
    if (!this.nodes[b].in) this.nodes[b].in = [];

    if (!this.nodes[a].out.includes(b)) {
      this.nodes[a].out.push(b);
      this.nodes[b].in.push(a);
    }
    if (!this.nodes[b].out.includes(a)) {
      this.nodes[b].out.push(a);
      this.nodes[a].in.push(b);
    }
  }

  // ============================================================================
  // STEP 5: Spatial Polish
  // ============================================================================

  private spatialPolish(): void {
    console.log('\n[5/7] Spatial polish (relaxation)...');

    const ITERATIONS = this.settings.relaxIterations;
    const REPEL_FORCE = 0.3;
    const CORRIDOR_REPEL = 0.2;
    const DAMPING = 0.85;

    // Get cluster groups
    const clusterGroups: number[] = [];
    for (const cluster of this.placedClusters) {
      clusterGroups.push(cluster.groupId);
    }

    if (clusterGroups.length === 0) {
      console.log('  No clusters to relax');
      return;
    }

    // Track positions with velocity
    const positions = new Map<number, { x: number; y: number; vx: number; vy: number }>();
    for (const gid of clusterGroups) {
      const g = this.groups[gid];
      if (g) {
        positions.set(gid, { x: g.x, y: g.y, vx: 0, vy: 0 });
      }
    }

    // Travel positions for corridor repulsion
    const travelPositions = this.travelNodes.map(t => ({ x: t.x, y: t.y }));

    for (let iter = 0; iter < ITERATIONS; iter++) {
      // Reset velocities
      for (const pos of positions.values()) {
        pos.vx = 0;
        pos.vy = 0;
      }

      // Cluster-cluster repulsion
      for (let i = 0; i < clusterGroups.length; i++) {
        const gid1 = clusterGroups[i];
        const pos1 = positions.get(gid1);
        if (!pos1) continue;

        const cluster1 = this.placedClusters.find(c => c.groupId === gid1);
        const r1 = cluster1 ? cluster1.prefab.footprintRadius + 80 : 500;

        for (let j = i + 1; j < clusterGroups.length; j++) {
          const gid2 = clusterGroups[j];
          const pos2 = positions.get(gid2);
          if (!pos2) continue;

          const cluster2 = this.placedClusters.find(c => c.groupId === gid2);
          const r2 = cluster2 ? cluster2.prefab.footprintRadius + 80 : 500;

          const dx = pos1.x - pos2.x;
          const dy = pos1.y - pos2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const minDist = r1 + r2;

          if (dist < minDist && dist > 0.001) {
            const force = REPEL_FORCE * (minDist - dist) / dist;
            pos1.vx += dx * force;
            pos1.vy += dy * force;
            pos2.vx -= dx * force;
            pos2.vy -= dy * force;
          }
        }
      }

      // Cluster-travel corridor repulsion
      for (const pos of positions.values()) {
        const gid = Array.from(positions.keys()).find(id => positions.get(id) === pos);
        if (!gid) continue;
        const cluster = this.placedClusters.find(c => c.groupId === gid);
        const clusterRadius = cluster ? cluster.prefab.footprintRadius + 80 : 500;

        for (const travel of travelPositions) {
          const dx = pos.x - travel.x;
          const dy = pos.y - travel.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const minDist = clusterRadius + this.settings.corridorRadius;

          if (dist < minDist && dist > 0.001) {
            const force = CORRIDOR_REPEL * (minDist - dist) / dist;
            pos.vx += dx * force;
            pos.vy += dy * force;
          }
        }
      }

      // Apply velocities with damping and boundary constraint
      for (const [gid, pos] of positions.entries()) {
        pos.vx *= DAMPING;
        pos.vy *= DAMPING;

        // Clamp step size
        const stepSize = Math.sqrt(pos.vx ** 2 + pos.vy ** 2);
        if (stepSize > this.settings.relaxMaxStep) {
          const scale = this.settings.relaxMaxStep / stepSize;
          pos.vx *= scale;
          pos.vy *= scale;
        }

        let newX = pos.x + pos.vx;
        let newY = pos.y + pos.vy;

        // Boundary constraint
        const distFromCenter = Math.sqrt(newX ** 2 + newY ** 2);
        const maxDist = this.settings.treeRadius - 500;
        if (distFromCenter > maxDist) {
          const scale = maxDist / distFromCenter;
          newX *= scale;
          newY *= scale;
        }

        pos.x = newX;
        pos.y = newY;

        // Update group position
        const group = this.groups[gid];
        if (group) {
          group.x = Math.round(newX);
          group.y = Math.round(newY);
        }
      }
    }

    // Update obstacles after relaxation
    this.obstacles = [];
    for (const cluster of this.placedClusters) {
      const group = this.groups[cluster.groupId];
      if (group) {
        this.obstacles.push({
          x: group.x,
          y: group.y,
          r: cluster.prefab.footprintRadius
        });
      }
    }

    console.log(`  Completed ${ITERATIONS} relaxation iterations`);
  }

  // ============================================================================
  // STEP 6: Validate and Repair
  // ============================================================================

  private validateAndRepair(): void {
    console.log('\n[6/7] Validating and repairing...');

    // Ensure all edges are symmetric
    this.makeEdgesSymmetric();

    // 1) Connectivity check
    const startingNodes = Object.values(this.nodes).filter(n => n.classStartIndex != null);
    const startNode = startingNodes.length > 0 ? startingNodes[0] : Object.values(this.nodes)[0];
    
    if (!startNode) {
      console.warn('  ⚠️  No nodes found for connectivity check');
      return;
    }

    const visited = new Set<number>();
    const queue = [startNode.skill];
    visited.add(startNode.skill);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const node = this.nodes[current];
      if (!node) continue;

      for (const outId of node.out || []) {
        if (!visited.has(outId)) {
          visited.add(outId);
          queue.push(outId);
        }
      }
    }

    const totalNodes = Object.keys(this.nodes).length;
    const coverage = (visited.size / totalNodes) * 100;
    console.log(`  Connectivity: ${visited.size}/${totalNodes} nodes (${coverage.toFixed(1)}%)`);

    // 2) Degree sanity
    const deg = new Map<number, number>();
    for (const [id, n] of Object.entries(this.nodes)) {
      const nodeId = Number(id);
      deg.set(nodeId, (deg.get(nodeId) ?? 0) + (n.out?.length ?? 0));
      for (const outId of n.out ?? []) {
        deg.set(outId, (deg.get(outId) ?? 0) + 1);
      }
    }

    let highDegreeTravel = 0;
    for (const [nodeId, d] of deg.entries()) {
      const node = this.nodes[nodeId];
      if (!node) continue;
      const group = this.groups[node.group];
      const isTravel = group?.orbits?.length === 1 && group.orbits[0] === 0 && node.orbit === 0;

      if (isTravel && d > 4) {
        highDegreeTravel++;
      }
    }

    if (highDegreeTravel > 0) {
      console.warn(`  ⚠️  ${highDegreeTravel} travel nodes with degree > 4`);
    } else {
      console.log(`  ✓ All travel nodes have degree <= 4`);
    }

    // 3) Orbit slot uniqueness
    let slotCollisions = 0;
    for (const [gidStr, group] of Object.entries(this.groups)) {
      const slots = new Set<string>();
      for (const nodeId of group.nodes) {
        const node = this.nodes[nodeId];
        if (!node) continue;
        const key = `${node.orbit},${node.orbitIndex}`;
        if (slots.has(key)) {
          slotCollisions++;
        }
        slots.add(key);
      }
    }

    if (slotCollisions > 0) {
      console.warn(`  ⚠️  ${slotCollisions} orbit slot collisions`);
    } else {
      console.log(`  ✓ No orbit slot collisions`);
    }

    // 4) Edge length check
    let longEdges = 0;
    for (const node of Object.values(this.nodes)) {
      for (const outId of node.out || []) {
        const other = this.nodes[outId];
        if (!other) continue;
        const pos1 = this.getNodeWorldPos(node);
        const pos2 = this.getNodeWorldPos(other);
        const dist = Math.sqrt((pos2.x - pos1.x) ** 2 + (pos2.y - pos1.y) ** 2);
        if (dist > this.settings.maxEdgeLen) {
          longEdges++;
        }
      }
    }

    if (longEdges > 0) {
      console.warn(`  ⚠️  ${longEdges} edges longer than ${this.settings.maxEdgeLen}px`);
    } else {
      console.log(`  ✓ No edges exceed ${this.settings.maxEdgeLen}px`);
    }

    console.log(`  Validation complete`);
  }

  private makeEdgesSymmetric(): void {
    for (const [a, na] of Object.entries(this.nodes)) {
      const nodeA = Number(a);
      for (const b of na.out || []) {
        const nodeB = Number(b);
        const nb = this.nodes[nodeB];
        if (!nb) continue;
        nb.out = nb.out ?? [];
        nb.in = nb.in ?? [];
        if (!nb.out.includes(nodeA)) {
          nb.out.push(nodeA);
        }
        if (!nb.in.includes(nodeA)) {
          nb.in.push(nodeA);
        }
      }
    }
  }

  // ============================================================================
  // STEP 7: Serialize to JSON
  // ============================================================================

  private computeBounds(): { min_x: number; max_x: number; min_y: number; max_y: number } {
    let min_x = Infinity, max_x = -Infinity, min_y = Infinity, max_y = -Infinity;

    for (const node of Object.values(this.nodes)) {
      const pos = this.getNodeWorldPos(node);
      min_x = Math.min(min_x, pos.x);
      max_x = Math.max(max_x, pos.x);
      min_y = Math.min(min_y, pos.y);
      max_y = Math.max(max_y, pos.y);
    }

    const padding = 500;
    return {
      min_x: min_x - padding,
      max_x: max_x + padding,
      min_y: min_y - padding,
      max_y: max_y + padding
    };
  }

  private getNodeWorldPos(node: GeneratedNode): Vec2 {
    const group = this.groups[node.group];
    if (!group) return { x: 0, y: 0 };

    if (node.orbit === 0) return { x: group.x, y: group.y };

    const radius = this.constants.orbitRadii[node.orbit];
    const angle = (2 * Math.PI * node.orbitIndex) / this.constants.skillsPerOrbit[node.orbit];
    return {
      x: group.x + radius * Math.cos(angle),
      y: group.y + radius * Math.sin(angle)
    };
  }

  private buildOutput(bounds: { min_x: number; max_x: number; min_y: number; max_y: number }): any {
    // Wire all travel segments
    for (const seg of this.travelSegments) {
      this.connectNodes(seg.from.nodeId, seg.to.nodeId);
    }

    // Add starting node at hub
    const hubNode = this.travelNodes.find(t => Math.abs(t.x) < 50 && Math.abs(t.y) < 50);
    if (hubNode) {
      const node = this.nodes[hubNode.nodeId];
      if (node) {
        node.classStartIndex = 0;
        node.ascendancyName = 'Adventurer';
        node.name = 'Start';
        node.icon = 'Art/2DArt/SkillIcons/passives/CentreNode.png';
      }
    }

    return {
      constants: this.constants,
      imageZoomLevels: [0.1246, 0.2109, 0.2972, 0.3835],
      ...bounds,
      groups: Object.fromEntries(
        Object.entries(this.groups).map(([id, group]) => [
          id,
          {
            x: group.x,
            y: group.y,
            orbits: group.orbits,
            nodes: group.nodes.map(String),
            ...(group.background && { background: group.background })
          }
        ])
      ),
      nodes: Object.fromEntries(
        Object.entries(this.nodes).map(([id, node]) => [
          id,
          {
            skill: node.skill,
            name: node.name,
            icon: node.icon,
            ...(node.stats && { stats: node.stats }),
            group: node.group,
            orbit: node.orbit,
            orbitIndex: node.orbitIndex,
            ...(node.out && node.out.length > 0 && { out: node.out.map(String) }),
            ...(node.in && node.in.length > 0 && { in: node.in.map(String) }),
            ...(node.isNotable && { isNotable: true }),
            ...(node.isKeystone && { isKeystone: true }),
            ...(node.isJewelSocket && { isJewelSocket: true }),
            ...(node.classStartIndex != null && { classStartIndex: node.classStartIndex }),
            ...(node.ascendancyName && { ascendancyName: node.ascendancyName }),
            ...(node.grantedStrength && { grantedStrength: node.grantedStrength }),
            ...(node.grantedDexterity && { grantedDexterity: node.grantedDexterity }),
            ...(node.grantedIntelligence && { grantedIntelligence: node.grantedIntelligence })
          }
        ])
      ),
      sprites: {},
      __debug: {
        seed: this.settings.seed,
        settings: this.settings,
        obstacles: this.obstacles,
        placedHighways: this.placedHighways.length,
        placedClusters: this.placedClusters.length
      }
    };
  }

  // ============================================================================
  // RNG (Mulberry32)
  // ============================================================================

  private hashSeed(seed: string | number): number {
    const str = typeof seed === 'string' ? seed : String(seed);
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    hash = ((hash << 16) ^ hash) * 0x45d9f3b;
    hash = ((hash << 16) ^ hash) * 0x45d9f3b;
    hash = (hash << 16) ^ hash;
    return hash >>> 0;
  }

  private random(): number {
    this.rngState = (this.rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(this.rngState ^ (this.rngState >>> 15), this.rngState | 1);
    t = (t ^ (t >>> 7)) | 0;
    t = Math.imul(t ^ (t >>> 12), t | 1);
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  }
}

