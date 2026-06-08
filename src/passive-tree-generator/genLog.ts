/**
 * Structured GenLog for eev7 spec.
 * Tracks timing, counts, distributions, and worst offenders during generation.
 */

export type FailureReason =
  | "COLLISION_OTHER_CLUSTER"
  | "COLLISION_HIGHWAY_CORRIDOR"
  | "OUT_OF_BOUNDS"
  | "EDGE_TOO_LONG"
  | "NO_VALID_SLOT"
  | "REROUTE_FAILED";

export interface PhaseTiming {
  phase: string;
  startTime: number;
  endTime?: number;
  duration?: number;
}

export interface GenLog {
  // Timings per phase
  timings: PhaseTiming[];
  
  // Counts
  counts: {
    nodes: number;
    groups: number;
    edges: number;
    travel: number;
    junction: number;
    anchors: number;
    clustersAttempted: number;
    clustersPlaced: number;
  };
  
  // Distributions
  distributions: {
    nodeDegrees: Record<number, number>;  // degree -> count
    groupOrbits: Record<string, number>;  // "[0,2]" -> count
    edgeLengths: number[];                // binned lengths
  };
  
  // Worst offenders
  worstOffenders: {
    longestEdge: { a: string; b: string; len: number } | null;
    closestPair: { a: string; b: string; dist: number } | null;
  };
  
  // Failure reason histogram
  failureReasons: Record<FailureReason, number>;
  
  // Warnings (typed payloads from validation)
  warnings: any[];
}

/**
 * Create a new GenLog instance.
 */
export function createGenLog(): GenLog {
  return {
    timings: [],
    counts: {
      nodes: 0,
      groups: 0,
      edges: 0,
      travel: 0,
      junction: 0,
      anchors: 0,
      clustersAttempted: 0,
      clustersPlaced: 0,
    },
    distributions: {
      nodeDegrees: {},
      groupOrbits: {},
      edgeLengths: [],
    },
    worstOffenders: {
      longestEdge: null,
      closestPair: null,
    },
    failureReasons: {
      COLLISION_OTHER_CLUSTER: 0,
      COLLISION_HIGHWAY_CORRIDOR: 0,
      OUT_OF_BOUNDS: 0,
      EDGE_TOO_LONG: 0,
      NO_VALID_SLOT: 0,
      REROUTE_FAILED: 0,
    },
    warnings: [],
  };
}

/**
 * Get current timestamp (with fallback for environments without performance API).
 */
function getNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Start timing a phase.
 */
export function startPhase(genLog: GenLog, phaseName: string): void {
  genLog.timings.push({
    phase: phaseName,
    startTime: getNow(),
  });
}

/**
 * End timing a phase.
 */
export function endPhase(genLog: GenLog, phaseName: string): void {
  const timing = genLog.timings.find(t => t.phase === phaseName && !t.endTime);
  if (timing) {
    timing.endTime = getNow();
    timing.duration = timing.endTime - timing.startTime;
  }
}

/**
 * Record a failure reason.
 */
export function recordFailure(genLog: GenLog, reason: FailureReason): void {
  genLog.failureReasons[reason]++;
}

/**
 * Print GenLog summary to console.
 */
export function printGenLog(genLog: GenLog): void {
  console.log('\n=== GenLog Summary ===');
  
  // Timings
  console.log('\nPhase Timings:');
  for (const timing of genLog.timings) {
    if (timing.duration !== undefined) {
      console.log(`  ${timing.phase}: ${timing.duration.toFixed(2)}ms`);
    }
  }
  
  // Counts
  console.log('\nCounts:');
  console.log(`  Nodes: ${genLog.counts.nodes} (travel: ${genLog.counts.travel}, junction: ${genLog.counts.junction}, anchors: ${genLog.counts.anchors})`);
  console.log(`  Groups: ${genLog.counts.groups}`);
  console.log(`  Edges: ${genLog.counts.edges}`);
  console.log(`  Clusters: ${genLog.counts.clustersPlaced}/${genLog.counts.clustersAttempted} placed`);
  
  // Distributions
  console.log('\nDistributions:');
  console.log(`  Node degrees:`, genLog.distributions.nodeDegrees);
  console.log(`  Group orbits:`, genLog.distributions.groupOrbits);
  
  // Worst offenders
  console.log('\nWorst Offenders:');
  if (genLog.worstOffenders.longestEdge) {
    const e = genLog.worstOffenders.longestEdge;
    console.log(`  Longest edge: ${e.len.toFixed(1)} (${e.a} <-> ${e.b})`);
  }
  if (genLog.worstOffenders.closestPair) {
    const p = genLog.worstOffenders.closestPair;
    console.log(`  Closest pair: ${p.dist.toFixed(1)} (${p.a} <-> ${p.b})`);
  }
  
  // Failure reasons
  console.log('\nFailure Reasons:');
  const totalFailures = Object.values(genLog.failureReasons).reduce((a, b) => a + b, 0);
  if (totalFailures > 0) {
    for (const [reason, count] of Object.entries(genLog.failureReasons)) {
      if (count > 0) {
        console.log(`  ${reason}: ${count}`);
      }
    }
  } else {
    console.log('  (none)');
  }
  
  console.log('\n');
}

