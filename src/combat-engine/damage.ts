/**
 * Damage Calculation Pipeline
 * 
 * Implements the complete hit pipeline from MASTER_ARCHITECTURE Part 4:
 * 
 * 1. Accuracy Check (can attack miss?)
 * 2. Evasion Check (does target evade?)
 * 3. Block Check (attack/spell block - 80% less damage)
 * 4. Spell Suppression (50% less spell damage)
 * 5. Critical Strike Check (pre-mitigation)
 * 6. Apply Resistance
 * 7. Apply Armor (physical only)
 * 8. Apply Endurance Charge DR
 * 9. Apply Fortify
 * 10. Apply Final Damage
 */

import type { CharacterComputedStats, DamageType, Hit, HitOutcome } from "./types";
import { clamp01, rollChance } from "./rng";

// =============================================================================
// CONSTANTS (from MASTER_ARCHITECTURE Part 4)
// =============================================================================

/** Maximum hit chance (5% minimum miss chance) */
export const MAX_HIT_CHANCE = 0.95;

/** Minimum hit chance (95% maximum evade chance) */
export const MIN_HIT_CHANCE = 0.05;

/** Maximum armor reduction (at least 10% damage gets through) */
export const MAX_ARMOR_REDUCTION = 0.90;

/** Block damage reduction (80% less damage when blocked) */
export const BLOCK_DAMAGE_REDUCTION = 0.80;

/** Maximum block chance */
export const MAX_BLOCK_CHANCE = 0.75;

/** Base suppression effect (50% less spell damage) */
export const BASE_SUPPRESSION_EFFECT = 0.50;

/** Endurance charge damage reduction per charge */
export const ENDURANCE_CHARGE_DR = 0.04;

// =============================================================================
// ACCURACY & EVASION (from MASTER_ARCHITECTURE Part 4.2)
// =============================================================================

/**
 * Calculate chance to hit based on accuracy vs evasion.
 * 
 * Formula: Chance to Hit = (Accuracy × 1.25) / (Accuracy + Evasion × 0.3)
 * Range: 5-95%
 */
export function calculateHitChance(accuracy: number, evasion: number): number {
  if (evasion <= 0) return MAX_HIT_CHANCE;
  if (accuracy <= 0) return MIN_HIT_CHANCE;
  
  const hitChance = (accuracy * 1.25) / (accuracy + evasion * 0.3);
  return Math.min(Math.max(hitChance, MIN_HIT_CHANCE), MAX_HIT_CHANCE);
}

/**
 * Calculate chance to evade (inverse of hit chance).
 * Maximum: 95% (5% minimum hit chance)
 */
export function chanceToEvade(accuracy: number, evasion: number): number {
  return 1 - calculateHitChance(accuracy, evasion);
}

// =============================================================================
// ARMOR FORMULA (from MASTER_ARCHITECTURE Part 4.3)
// =============================================================================

/**
 * Path of Exile armor formula:
 * Reduction % = Armor / (Armor + 5 × IncomingDamage)
 * Capped at 90%
 * 
 * More effective against smaller hits, less effective against larger hits.
 */
export function calculateArmorReduction(armor: number, damage: number): number {
  if (armor <= 0 || damage <= 0) return 0;
  const reduction = armor / (armor + 5 * damage);
  return Math.min(reduction, MAX_ARMOR_REDUCTION);
}

// Legacy alias
export const armourReductionFraction = calculateArmorReduction;

// =============================================================================
// DEFLECT (additional mechanic)
// =============================================================================

/**
 * Deflect formula (triggers after evasion fails):
 * Chance to Deflect = (1 - (Accuracy × 0.9) / (Accuracy + Deflect × 0.2)) × 100
 * On deflect: reduce incoming hit damage by 40%
 */
export function chanceToDeflect(accuracy: number, deflectRating: number): number {
  if (accuracy <= 0) return MAX_HIT_CHANCE;
  if (deflectRating <= 0) return 0;
  
  const chanceToNotDeflect = (accuracy * 0.9) / (accuracy + deflectRating * 0.2);
  return clamp01(1 - chanceToNotDeflect);
}

// =============================================================================
// RESISTANCE APPLICATION (from MASTER_ARCHITECTURE Part 4.6)
// =============================================================================

/**
 * Apply resistance to damage.
 * Damage after resistance = Damage × (1 - Resistance/100)
 * Resistance is capped at the character's max resistance.
 */
export function applyResistance(damage: number, resistance: number, maxResistance: number = 0.75): number {
  if (damage <= 0) return 0;
  const effectiveRes = Math.min(resistance, maxResistance);
  return damage * (1 - effectiveRes);
}

// =============================================================================
// CRITICAL STRIKE (from MASTER_ARCHITECTURE Part 4.7)
// =============================================================================

/**
 * Roll for critical strike and apply multiplier.
 * 
 * @param damage - Base damage before crit
 * @param critChance - Chance to crit (0-1)
 * @param critMultiplier - Crit multiplier (e.g., 1.5 = 150%)
 * @param rng - RNG function returning 0-1
 * @returns Object with final damage and whether it was a crit
 */
export function applyCritical(
  damage: number,
  critChance: number,
  critMultiplier: number,
  rng: () => number
): { damage: number; isCrit: boolean } {
  const isCrit = rng() < critChance;
  if (isCrit) {
    return { damage: damage * critMultiplier, isCrit: true };
  }
  return { damage, isCrit: false };
}

// =============================================================================
// DAMAGE SUMMATION
// =============================================================================

function sumDamage(hit: Partial<Record<DamageType, number>>): number {
  let total = 0;
  for (const v of Object.values(hit)) {
    total += v ?? 0;
  }
  return total;
}

// =============================================================================
// MAIN DAMAGE RESOLUTION
// =============================================================================

export interface ResolveHitParams {
  /** Seed for deterministic RNG (per attacker or encounter) */
  attackerSeed: number;
  /** The hit being resolved */
  hit: Hit;
  /** Defender's computed stats */
  defender: CharacterComputedStats;
}

/**
 * Resolve a hit through the complete damage pipeline.
 * 
 * Pipeline order (from MASTER_ARCHITECTURE Part 4.1):
 * 1. Accuracy Check
 * 2. Evasion Check
 * 3. Block Check (80% less damage, not full avoidance)
 * 4. Spell Suppression (50% less spell damage)
 * 5. Critical Strike Check (pre-mitigation)
 * 6. Apply Resistance
 * 7. Apply Armor (physical only)
 * 8. Apply Endurance Charge DR
 * 9. Apply Fortify
 */
export function resolveHit({ attackerSeed, hit, defender }: ResolveHitParams): HitOutcome {
  // Create deterministic RNG stream per hit
  let seed = attackerSeed ^ (Math.floor(sumDamage(hit.damage) * 1000) >>> 0);
  const rng = (() => {
    // Inline mulberry32 PRNG
    let t = seed >>> 0;
    return () => {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  })();

  const debug: Record<string, unknown> = {};
  let blocked = false;
  let blockReduction = 0;
  
  // =========================================================================
  // STEP 1-2: Avoidance Phase (Accuracy → Evasion)
  // =========================================================================
  
  if (hit.kind === "attack") {
    // Step 1 & 2: Accuracy vs Evasion
    if (!hit.cannotBeEvaded) {
      const acc = hit.accuracy ?? 100;
      const hitChance = calculateHitChance(acc, defender.evasion);
      debug.hitChance = hitChance;
      debug.evadeChance = 1 - hitChance;
      
      if (rng() > hitChance) {
        return { 
          avoidedBy: "evade", 
          suppressed: false, 
          isCrit: false,
          finalDamage: {}, 
          finalDamageTotal: 0, 
          debug 
        };
      }
    }

    // Step 3: Block Check (for attacks)
    if (!hit.cannotBeBlocked && defender.blockAttack > 0) {
      const blockChance = Math.min(clamp01(defender.blockAttack), MAX_BLOCK_CHANCE);
      debug.blockAttackChance = blockChance;
      if (rollChance(rng, blockChance)) {
        blocked = true;
        blockReduction = BLOCK_DAMAGE_REDUCTION;
        debug.blocked = true;
        debug.blockReduction = blockReduction;
      }
    }
  } else {
    // Spells: only spell block applies
    
    // Step 3: Block Check (for spells)
    if (!hit.cannotBeBlocked && defender.blockSpell > 0) {
      const blockChance = Math.min(clamp01(defender.blockSpell), MAX_BLOCK_CHANCE);
      debug.blockSpellChance = blockChance;
      if (rollChance(rng, blockChance)) {
        blocked = true;
        blockReduction = BLOCK_DAMAGE_REDUCTION;
        debug.blocked = true;
        debug.blockReduction = blockReduction;
      }
    }
  }

  // =========================================================================
  // STEP 5: Spell Suppression
  // =========================================================================
  
  let suppressed = false;
  if (hit.kind === "spell" && !hit.cannotBeSuppressed && defender.suppressionChance > 0) {
    const suppressionChance = clamp01(defender.suppressionChance);
    debug.suppressionChance = suppressionChance;
    if (rollChance(rng, suppressionChance)) {
      suppressed = true;
      debug.suppressed = true;
    }
  }

  // =========================================================================
  // STEP 6-10: Damage Mitigation
  // =========================================================================
  
  // Start with a copy of incoming damage
  const out: Partial<Record<DamageType, number>> = { ...hit.damage };
  
  // Step 6: Critical Strike Check (applied before mitigation)
  let isCrit = false;
  if (!hit.cannotCrit) {
    const critChance = clamp01(hit.critChance ?? 0.05);  // 5% base
    const critMultiplier = Math.max(1, hit.critMultiplier ?? 1.5);  // 150% base
    
    debug.critChance = critChance;
    debug.critMultiplier = critMultiplier;
    
    if (rng() < critChance) {
      isCrit = true;
      debug.isCrit = true;
      
      for (const dt of Object.keys(out) as DamageType[]) {
        if ((out[dt] ?? 0) > 0) {
          out[dt] = out[dt]! * critMultiplier;
        }
      }
    }
  }

  // Step 7: Apply Block damage reduction (80% less)
  if (blocked) {
    const factor = 1 - blockReduction;
    for (const dt of Object.keys(out) as DamageType[]) {
      if ((out[dt] ?? 0) > 0) {
        out[dt] = out[dt]! * factor;
      }
    }
  }

  // Step 8: Apply Suppression effect (50% less spell damage by default)
  if (suppressed) {
    const suppressionEffect = defender.suppressionEffect ?? BASE_SUPPRESSION_EFFECT;
    const factor = 1 - suppressionEffect;
    debug.suppressionEffect = suppressionEffect;
    
    for (const dt of Object.keys(out) as DamageType[]) {
      if ((out[dt] ?? 0) > 0) {
        out[dt] = out[dt]! * factor;
      }
    }
  }

  // Step 9: Apply Resistances
  const maxResChaos = defender.maxResChaos ?? 0.75;
  
  // Fire resistance
  if ((out.fire ?? 0) > 0) {
    const before = out.fire!;
    out.fire = applyResistance(before, defender.resFire, defender.maxResFire);
    debug.fireResApplied = defender.resFire;
    debug.fireDamageAfterRes = out.fire;
  }
  
  // Cold resistance
  if ((out.cold ?? 0) > 0) {
    const before = out.cold!;
    out.cold = applyResistance(before, defender.resCold, defender.maxResCold);
    debug.coldResApplied = defender.resCold;
    debug.coldDamageAfterRes = out.cold;
  }
  
  // Lightning resistance
  if ((out.lightning ?? 0) > 0) {
    const before = out.lightning!;
    out.lightning = applyResistance(before, defender.resLightning, defender.maxResLightning);
    debug.lightningResApplied = defender.resLightning;
    debug.lightningDamageAfterRes = out.lightning;
  }
  
  // Chaos resistance
  if ((out.chaos ?? 0) > 0) {
    const before = out.chaos!;
    out.chaos = applyResistance(before, defender.resChaos, maxResChaos);
    debug.chaosResApplied = defender.resChaos;
    debug.chaosDamageAfterRes = out.chaos;
  }

  // Step 10: Apply Armor (physical only)
  if ((out.physical ?? 0) > 0) {
    const physBefore = out.physical!;
    const armorReduction = calculateArmorReduction(defender.armour, physBefore);
    out.physical = physBefore * (1 - armorReduction);
    debug.armourReduction = armorReduction;
    debug.physDamageAfterArmor = out.physical;
  }

  // Step 11: Apply Endurance Charge Damage Reduction
  const enduranceCharges = defender.enduranceCharges ?? 0;
  if (enduranceCharges > 0) {
    const physDR = clamp01(ENDURANCE_CHARGE_DR * enduranceCharges);
    const elemDR = clamp01(ENDURANCE_CHARGE_DR * enduranceCharges);
    
    debug.enduranceCharges = enduranceCharges;
    debug.endurancePhysDR = physDR;
    debug.enduranceElemDR = elemDR;

    if ((out.physical ?? 0) > 0) {
      out.physical = out.physical! * (1 - physDR);
    }
    for (const dt of ["fire", "cold", "lightning"] as const) {
      if ((out[dt] ?? 0) > 0) {
        out[dt] = out[dt]! * (1 - elemDR);
      }
    }
  }

  // Step 12: Apply Fortify
  const fortifyLess = clamp01(defender.fortifyLessHits ?? 0);
  if (fortifyLess > 0) {
    debug.fortifyLessHits = fortifyLess;
    const factor = 1 - fortifyLess;
    for (const dt of Object.keys(out) as DamageType[]) {
      if ((out[dt] ?? 0) > 0) {
        out[dt] = out[dt]! * factor;
      }
    }
  }

  // =========================================================================
  // FINAL RESULT
  // =========================================================================
  
  const finalDamageTotal = sumDamage(out);
  debug.finalDamageTotal = finalDamageTotal;

  return { 
    avoidedBy: undefined, 
    blocked,
    blockReduction: blocked ? blockReduction : undefined,
    suppressed, 
    isCrit,
    finalDamage: out, 
    finalDamageTotal, 
    debug 
  };
}

// =============================================================================
// OUTGOING DAMAGE CALCULATION
// =============================================================================

/**
 * Calculate outgoing damage for a skill, applying all damage modifiers.
 * 
 * Formula: Final = Base × (1 + Σ Increased/100) × Π(1 + More[i]/100)
 * 
 * @param baseDamage - Base damage from skill
 * @param stats - Attacker's computed stats
 * @param damageType - Type of damage being dealt
 * @param skillTags - Tags on the skill (for conditional mods)
 */
export function calculateOutgoingDamage(
  baseDamage: number,
  stats: CharacterComputedStats,
  damageType: DamageType,
  skillTags: string[] = []
): number {
  if (baseDamage <= 0) return 0;
  
  // Gather all applicable increased modifiers (additive)
  let totalIncreased = stats.globalDamageIncrease;
  
  // Add type-specific increased damage
  switch (damageType) {
    case "physical":
      totalIncreased += stats.physicalDamageIncrease;
      break;
    case "fire":
      totalIncreased += stats.fireDamageIncrease;
      totalIncreased += stats.elementalDamageIncrease;
      break;
    case "cold":
      totalIncreased += stats.coldDamageIncrease;
      totalIncreased += stats.elementalDamageIncrease;
      break;
    case "lightning":
      totalIncreased += stats.lightningDamageIncrease;
      totalIncreased += stats.elementalDamageIncrease;
      break;
    case "chaos":
      totalIncreased += stats.chaosDamageIncrease;
      break;
  }
  
  // Apply increased modifier
  let damage = baseDamage * (1 + totalIncreased / 100);
  
  // Apply more multipliers (multiplicative)
  damage *= stats.globalDamageMore;
  
  // Apply type-specific more multipliers
  switch (damageType) {
    case "physical":
      damage *= stats.physicalDamageMore;
      break;
    case "fire":
      damage *= stats.fireDamageMore;
      damage *= stats.elementalDamageMore;
      break;
    case "cold":
      damage *= stats.coldDamageMore;
      damage *= stats.elementalDamageMore;
      break;
    case "lightning":
      damage *= stats.lightningDamageMore;
      damage *= stats.elementalDamageMore;
      break;
    case "chaos":
      damage *= stats.chaosDamageMore;
      break;
  }
  
  return Math.max(0, Math.floor(damage));
}

/**
 * Create a Hit object from skill damage and attacker stats.
 */
export function createHit(
  kind: "attack" | "spell",
  baseDamage: Partial<Record<DamageType, number>>,
  attackerStats: CharacterComputedStats,
  skillId?: string,
  attackerId?: string
): Hit {
  // Calculate damage for each type
  const damage: Partial<Record<DamageType, number>> = {};
  
  for (const [type, base] of Object.entries(baseDamage)) {
    if (base && base > 0) {
      damage[type as DamageType] = calculateOutgoingDamage(
        base,
        attackerStats,
        type as DamageType
      );
    }
  }
  
  return {
    kind,
    damage,
    accuracy: kind === "attack" ? attackerStats.accuracy : undefined,
    critChance: kind === "spell" ? attackerStats.spellCritChance : attackerStats.critChance,
    critMultiplier: attackerStats.critMultiplier,
    skillId,
    attackerId,
  };
}

