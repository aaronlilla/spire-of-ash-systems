/**
 * Prefab Compiler: converts angle-based prefabs into PoE tree JSON format.
 * Handles rotation and orbit index resolution.
 */

import type {
  Prefab,
  PoeTreeNode,
  PoeTreeGroup,
  CompiledPrefab,
  Vec2,
} from './types';
import { closestOrbitIndex, degToRad, normalizeAngle } from './utils/orbitAngles';

export interface PrefabCompilerOptions {
  orbitRadii: number[];
  orbitAngles: Record<number, number[]>;
}

/**
 * Compile a prefab into PoE tree nodes with rotation applied.
 */
export function compilePrefab(
  prefab: Prefab,
  groupId: number,
  groupCenter: Vec2,
  rotationDeg: number,
  options: PrefabCompilerOptions
): CompiledPrefab {
  const { orbitRadii, orbitAngles } = options;
  const nodes: Record<string, PoeTreeNode> = {};
  const socketPositions: Record<string, Vec2> = {};

  // ------------------------------------------------------------------------
  // Orbit-index assignment (collision-free)
  //
  // The previous implementation used closestOrbitIndex(...) independently per node.
  // That can assign the same orbitIndex to multiple nodes in the same group/orbit,
  // producing exact position duplicates (stacked nodes) and "janky" wheels.
  //
  // Fix: assign orbitIndex per-orbit with a uniqueness constraint.
  // We treat each node/socket as a request for an angle and then pick the closest
  // *free* slot on that orbit.
  // ------------------------------------------------------------------------

  type Item =
    | { kind: 'socket'; id: string; orbit: number; finalAngleDeg: number; priority: number; socketRole: string }
    | { kind: 'node'; id: string; orbit: number; finalAngleDeg: number; priority: number; nodeRole: string; archetype: string };

  const itemsByOrbit = new Map<number, Item[]>();

  const pushItem = (orbit: number, item: Item) => {
    const arr = itemsByOrbit.get(orbit) ?? [];
    arr.push(item);
    itemsByOrbit.set(orbit, arr);
  };

  // Sockets (highest priority)
  for (const socket of prefab.sockets) {
    const finalAngleDeg = normalizeAngle(socket.angleDeg + rotationDeg);
    const prio = socket.role === 'entry' ? 1000 : socket.role === 'exit' ? 900 : 800;
    pushItem(socket.orbit, {
      kind: 'socket',
      id: socket.id,
      orbit: socket.orbit,
      finalAngleDeg,
      priority: prio,
      socketRole: socket.role,
    });
  }

  // Nodes
  for (const n of prefab.nodes) {
    const finalAngleDeg = normalizeAngle(n.angleDeg + rotationDeg);
    const prio = n.role === 'keystone' ? 700 : n.role === 'notable' ? 600 : n.role === 'jewel' ? 500 : n.role === 'mastery' ? 450 : 100;
    pushItem(n.orbit, {
      kind: 'node',
      id: n.key,
      orbit: n.orbit,
      finalAngleDeg,
      priority: prio,
      nodeRole: n.role,
      archetype: n.archetype,
    });
  }

  const assignedOrbitIndex = new Map<string, number>();

  for (const [orbit, items] of itemsByOrbit.entries()) {
    const slots = orbitAngles[orbit];
    if (!slots || slots.length === 0) {
      console.warn(`Missing orbitAngles for orbit ${orbit} (prefab=${prefab.id})`);
      continue;
    }

    // Free slot bookkeeping
    const free = new Set<number>();
    for (let i = 0; i < slots.length; i++) free.add(i);

    // Assign higher priority items first
    const sorted = [...items].sort((a, b) => b.priority - a.priority);

    for (const it of sorted) {
      // Candidate slots by angular proximity
      const candidates = slots
        .map((deg, idx) => ({ idx, diff: angularDiffDeg(deg, it.finalAngleDeg) }))
        .sort((a, b) => a.diff - b.diff);

      let picked: number | null = null;
      for (const c of candidates) {
        if (free.has(c.idx)) {
          picked = c.idx;
          break;
        }
      }

      // Last resort (should be rare): allow a collision rather than crash.
      if (picked == null) picked = candidates[0]?.idx ?? 0;

      assignedOrbitIndex.set(it.id, picked);
      free.delete(picked);
    }
  }

  // ------------------------------------------------------------------------
  // Build nodes + socket positions using the assigned orbitIndex
  // ------------------------------------------------------------------------

  for (const socket of prefab.sockets) {
    const orbitIndex = assignedOrbitIndex.get(socket.id) ?? closestOrbitIndex(orbitAngles[socket.orbit], normalizeAngle(socket.angleDeg + rotationDeg));
    const actualAngleDeg = orbitAngles[socket.orbit][orbitIndex];
    const rad = degToRad(actualAngleDeg);
    const r = orbitRadii[socket.orbit];

    socketPositions[socket.id] = {
      x: groupCenter.x + r * Math.cos(rad),
      y: groupCenter.y + r * Math.sin(rad),
    };

    nodes[socket.id] = {
      group: groupId,
      orbit: socket.orbit,
      orbitIndex,
      name: `Socket_${socket.id}`,
      out: [],
    };
  }

  for (const n of prefab.nodes) {
    const orbitIndex = assignedOrbitIndex.get(n.key) ?? closestOrbitIndex(orbitAngles[n.orbit], normalizeAngle(n.angleDeg + rotationDeg));
    nodes[n.key] = {
      group: groupId,
      orbit: n.orbit,
      orbitIndex,
      name: generateNodeName(n.archetype, n.key),
      icon: getNodeIcon(n.role),
      isNotable: n.role === 'notable',
      isKeystone: n.role === 'keystone',
      isJewelSocket: n.role === 'mastery' || n.role === 'jewel',
      stats: generateNodeStats(n.archetype),
      out: [],
    };
  }

  // Process edges (build adjacency lists)
  for (const [a, b] of prefab.edges) {
    if (!nodes[a] || !nodes[b]) {
      console.warn(`Prefab ${prefab.id} has edge referencing missing node: ${a} <-> ${b}`);
      continue;
    }

    // Add bidirectional connections
    if (!nodes[a].out.includes(b)) nodes[a].out.push(b);
    if (!nodes[b].out.includes(a)) nodes[b].out.push(a);
  }

  return {
    prefab,
    groupId,
    groupCenter,
    rotationDeg,
    nodes,
    socketPositions,
  };
}

/**
 * Generate a group for a prefab.
 */
export function createPrefabGroup(
  prefab: Prefab,
  groupCenter: Vec2
): PoeTreeGroup {
  // Collect unique orbits used in this prefab
  const orbits = new Set<number>();
  for (const socket of prefab.sockets) orbits.add(socket.orbit);
  for (const node of prefab.nodes) orbits.add(node.orbit);

  return {
    x: groupCenter.x,
    y: groupCenter.y,
    orbits: Array.from(orbits).sort((a, b) => a - b),
    background: prefab.background ? {
      image: prefab.background,
      isHalfImage: true, // PoE uses half images for most backgrounds
    } : undefined,
  };
}

/**
 * Load all prefabs from JSON files.
 */
export async function loadPrefabLibrary(): Promise<Prefab[]> {
  // In a real implementation, this would dynamically load all JSON files
  // For now, we'll need to import them explicitly or use a build-time import
  const prefabs: Prefab[] = [];

  const prefabIds = [
    'CL_CHAIN_4_A',
    'CL_CHAIN_4_B',
    'CL_CHAIN_5_A',
    'CL_CHAIN_6_A',
    'CL_FORK_6_A',
    'CL_FORK_7_A',
    'CL_FORK_7_B',
    'CL_WHEEL_8_A',
    'CL_WHEEL_10_A',
    'CL_WHEEL_12_A',
  ];

  for (const id of prefabIds) {
    try {
      const response = await fetch(`/src/engine/treegen/prefabs/${id}.json`);
      const prefab = await response.json() as Prefab;
      prefabs.push(prefab);
    } catch (err) {
      console.warn(`Failed to load prefab ${id}:`, err);
    }
  }

  return prefabs;
}

/**
 * Load prefabs synchronously (for Node.js scripts).
 */
export function loadPrefabLibrarySync(): Prefab[] {
  const fs = require('fs');
  const path = require('path');

  const prefabDir = path.join(__dirname, 'prefabs');
  const files = fs.readdirSync(prefabDir);
  const prefabs: Prefab[] = [];

  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    const content = fs.readFileSync(path.join(prefabDir, file), 'utf-8');
    prefabs.push(JSON.parse(content));
  }

  return prefabs;
}

// ============================================================================
// Helper functions
// ============================================================================

function generateNodeName(archetype: string, key: string): string {
  const archetypeNames: Record<string, string> = {
    TRAVEL_STR: 'Strength',
    TRAVEL_DEX: 'Dexterity',
    TRAVEL_INT: 'Intelligence',
    TRAVEL_MIX: 'Attributes',
    SMALL: 'Small Node',
    NOTABLE: 'Notable',
    KEYSTONE: 'Keystone',
    JEWEL: 'Jewel Socket',
    MASTERY: 'Mastery',
  };
  return archetypeNames[archetype] || key;
}

function angularDiffDeg(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

function getNodeIcon(role: string): string {
  const iconMap: Record<string, string> = {
    small: 'PassiveSkillScreenSmallNormal',
    notable: 'PassiveSkillScreenNotableNormal',
    keystone: 'PassiveSkillScreenKeystoneNormal',
    jewel: 'JewelSocketNormal',
    mastery: 'PassiveSkillScreenMasteryNormal',
  };
  return iconMap[role] || 'PassiveSkillScreenSmallNormal';
}

function generateNodeStats(archetype: string): string[] {
  const statsMap: Record<string, string[]> = {
    TRAVEL_STR: ['+5 to Strength'],
    TRAVEL_DEX: ['+5 to Dexterity'],
    TRAVEL_INT: ['+5 to Intelligence'],
    TRAVEL_MIX: ['+5 to all Attributes'],
    SMALL: ['5% increased Damage'],
    NOTABLE: ['10% increased Damage', '5% increased Attack Speed'],
    KEYSTONE: ['Deal Double Damage', 'Take Double Damage'],
    JEWEL: [],
    MASTERY: [],
  };
  return statsMap[archetype] || [];
}
