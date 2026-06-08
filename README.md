# Spire of Ash — Selected Engineering Systems

Selected engineering systems from **Spire of Ash**, my commercial roguelite ARPG shipped on Steam — extracted as standalone code samples.

> **Steam:** https://store.steampowered.com/app/4450160/Spire_of_Ash/

Spire of Ash is a TypeScript/Electron roguelite ARPG. These files are a **curated subset** of a much larger private/commercial codebase, pulled out as readable, self-contained samples of the engineering I find most interesting. The full game — its art, audio, content datasets, build/packaging, networking and save systems — is **not** included here, and these samples are not a runnable build of the game. A few files intentionally reference runtime modules that live in the private repo (clearly noted in-file); they are included to show the algorithm, not to run end-to-end.

Everything here is plain TypeScript with no external dependencies (aside from the small note above), chosen to be read on its own.

---

## 1. Procedural passive skill-tree generator

`src/passive-tree-generator/`

A from-scratch generator that builds a *Path of Exile*–style passive skill tree: a sprawling graph of thousands of nodes laid out on concentric orbits, threaded by "highways" of travel nodes, with skill clusters grafted on from a library of prefabs.

**Interesting engineering**
- **Multi-phase pipeline** (`index.ts`, phases A–H): build continuous highway geometry → choose cluster anchor points along it → emit a *minimal* set of required nodes (junctions/corners/anchors) with spatial de-duplication → attach prefab clusters → prune redundant degree-2 nodes → relax group positions → validate.
- **Polyline highway geometry** (`highwayPolyline.ts`, `highwayMinimalNodes.ts`): rings + diagonal bridges + micro-loops, corner/curve detection by angle threshold, corridor-radius collision checking.
- **Prefab grammar** (`prefabLoader.ts`, `prefabCompiler.ts`, `prefabTypes.ts`, `prefabs/*.json`): clusters are authored as small angle-first JSON templates (chains, forks, wheels) and compiled onto the real PoE orbit constants (`orbitRadii` / `skillsPerOrbit`) with rotation and mirroring.
- **Force-directed relaxation** (`relaxation.ts`) to spread overlapping groups while pinning them near their highway anchor.
- **Deterministic** end to end via a seeded RNG (`utils/rng.ts`), plus a structured generation log + validator (`genLog.ts`, `validation.ts`) reporting node-degree distributions, longest edge, closest pair, etc.

**Key files:** `index.ts` (orchestrator), `highwayPolyline.ts`, `highwayMinimalNodes.ts`, `clusterPlacement.ts`, `prefabCompiler.ts`, `relaxation.ts`, `nodePruning.ts`, `validation.ts`, `types.ts`.

## 2. Combat & damage engine

`src/combat-engine/`

The deterministic stat + hit-resolution core used for combat math.

**Interesting engineering**
- **`modifiers.ts` — the "increased / more" bucket model:** modifiers are collected into `flat` / `inc` (additive %) / `more` (multiplicative %) / `cap` / `set` buckets and evaluated as `(base + flat) × (1 + Σinc) × Π(1 + more)`, faithfully reproducing the PoE stacking rules in a tiny, testable function.
- **`damage.ts` — full hit pipeline:** accuracy-vs-evasion to-hit, block (80% less, not avoidance), spell suppression, pre-mitigation crit, per-element resistance with max-res caps, the PoE armour formula `armour / (armour + 5·damage)`, endurance-charge DR and fortify — each step records a `debug` trace. Damage RNG is a per-hit deterministic stream so outcomes are reproducible from a seed.
- **`types.ts`** documents the whole stat surface (base → computed), and **`rng.ts`** is the shared mulberry32 PRNG.

**Key files:** `damage.ts`, `modifiers.ts`, `types.ts`, `rng.ts`.

## 3. Spatial hash grid

`src/spatial-hash-grid/SpatialHashGrid.ts`

A 2D spatial hash for fast broad-phase queries (used for hit-testing nodes/entities laid out in world space). Buckets items into fixed-size cells for ~O(1) rectangle and radius queries, `findNearest`, and cheap incremental add/remove/update — replacing O(n) scans over large node sets.

## 4. Passive-tree pathfinding

`src/pathfinding/`

Shortest-path allocation for the passive tree: given the set of already-allocated nodes and a target, find the cheapest path to it.

**Interesting engineering:** a **multi-source Dijkstra** (`pathfinding.ts`) that seeds distance 0 at *every* allocated node simultaneously, treats free "travel" nodes as zero-cost edges, and reconstructs the path back to the existing tree — exactly the "what's the cheapest way to reach this node from what I already have" query a skill-tree UI needs. `tree.ts` holds the minimal baked-tree runtime model (`neighbors`, modifier collection).

## 5. Procedural loot & affix generator

`src/loot-generator/`

Item generation with a tiered-affix model and weighted rolls.

**Interesting engineering**
- **`SeededRandom.ts`** — a self-contained deterministic RNG toolkit (mulberry32) with `pickWeighted` (the weighted-roll primitive), Fisher-Yates shuffle, `pickN` without replacement, Box-Muller gaussian, and dice helpers. All simulation/loot randomness flows through this so runs are reproducible from a seed.
- **`affixData.ts`** — the tiered-affix data model (T0–T7), an item-level → tier gate, and value-range rolling. *(Small illustrative sample — the shipped affix pool is much larger and is not dumped here.)*
- **`GearGenerator.ts`** — the generation algorithm: roll rarity → pick a base (weighted by drop weight) → choose prefix/suffix counts by rarity → select affixes weighted by mod-line weight while enforcing **mod-group exclusivity**, then roll each affix's tier weighted by tier weight and a value within range. Also supports *forced* affixes for constructing exact test items.

**Key files:** `SeededRandom.ts`, `GearGenerator.ts`, `affixData.ts`.

---

## Repo layout

```
src/
  passive-tree-generator/   # PoE-style procedural passive tree (multi-phase pipeline)
  combat-engine/            # deterministic stat + damage/hit-resolution core
  spatial-hash-grid/        # 2D spatial hash for broad-phase queries
  pathfinding/              # multi-source Dijkstra over the passive tree
  loot-generator/           # tiered affixes + weighted-roll item generation
```

## A note on scope

These are *samples*, deliberately decoupled from the rest of the game so they can be read in isolation. They are not the complete systems, do not include game content/assets, and are not wired into a build. If you'd like to talk through any of them in more depth, I'm happy to.
