/**
 * Core Engine Types
 * 
 * This file defines the foundational types for the PoE-style stat system.
 * All stat IDs follow the pattern: {category}.{subcategory}.{modifier_type}
 * 
 * Modifier Types:
 * - flat: Additive bonuses (e.g., +50 to maximum Life)
 * - inc: Increased modifiers (additive with each other, e.g., 20% increased Life)
 * - more: More modifiers (multiplicative, e.g., 10% more Life)
 * - cap: Sets a maximum value
 * - set: Overrides the value entirely
 */

export type Scope = "self" | "allies" | "enemies";
export type Op = "flat" | "inc" | "more" | "cap" | "set";

export interface Modifier {
  statId: string;
  op: Op;
  value: number;
  scope: Scope;
  condition?: string; // resolved by your condition/event system
  source?: string;    // where this modifier came from (for debugging)
  tags?: string[];    // skill tags this applies to (for conditional damage mods)
}

export interface StatBuckets {
  flat: number;
  inc: number;  // in percent points, e.g. 20 = +20%
  more: number[]; // percent points, e.g. 8 = 8% more
  cap?: number;
  set?: number;
}

export interface ComputedStat {
  base: number;
  value: number;
  buckets: StatBuckets;
}

// =============================================================================
// CHARACTER BASE STATS (Level 1 defaults from spec Part 3.1)
// =============================================================================

/**
 * Base stats at level 1 (before any modifiers)
 * These are the starting values that modifiers scale from.
 */
export interface CharacterBaseStats {
  // Core Resources
  lifeBase: number;           // 200 base
  manaBase: number;           // 100 base
  
  // Attributes
  strengthBase: number;       // 30 base
  dexterityBase: number;      // 30 base
  intelligenceBase: number;   // 30 base
  
  // Accuracy & Evasion
  accuracyBase: number;       // 150 base
  evasionBase: number;        // 100 base
  armourBase: number;         // 50 base
  
  // Stagger/Threshold Rating
  thresholdBase: number;      // 0 base (from INT: +2 per point)
  
  // Critical Strike
  critChanceBase: number;     // 0.05 (5%)
  critMultiplierBase: number; // 1.5 (150%)
  
  // Resistances (stored as fractions: 0.75 = 75%)
  resFireBase: number;        // 0.15 (15%)
  resColdBase: number;        // 0.15 (15%)
  resLightningBase: number;   // 0.15 (15%)
  resChaosBase: number;       // 0.00 (0%)
  
  // Max Resistance caps
  maxResFireBase: number;     // 0.75 (75%)
  maxResColdBase: number;     // 0.75 (75%)
  maxResLightningBase: number;// 0.75 (75%)
  maxResChaosBase: number;    // 0.75 (75%)
  
  // Avoidance (stored as fractions)
  blockAttackBase: number;    // 0 base (from gear)
  blockSpellBase: number;     // 0 base (from gear)
  suppressionChanceBase: number; // 0 base (from gear)
  
  // Regeneration (percent per second)
  lifeRegenPercentBase: number;  // 0.01 (1%/sec)
  manaRegenPercentBase: number;  // 0.03 (3%/sec)
  
  // Flat regeneration (per second)
  lifeRegenFlatBase: number;     // 0 base
  manaRegenFlatBase: number;     // 0 base
  
  // Speed modifiers (1.0 = 100% speed)
  attackSpeedBase: number;       // 1.0 base
  castSpeedBase: number;         // 1.0 base
  movementSpeedBase: number;     // 1.0 base
  
  // Charges
  enduranceChargesBase: number;  // 0 base
  enduranceChargesMaxBase: number; // 3 max
  frenzyChargesBase: number;     // 0 base
  frenzyChargesMaxBase: number;  // 3 max
  powerChargesBase: number;      // 0 base
  powerChargesMaxBase: number;   // 3 max
  
  // Damage modifiers (multiplicative, 1.0 = no bonus)
  globalDamageMultiplier: number;     // 1.0 base
  physicalDamageMultiplier: number;   // 1.0 base
  fireDamageMultiplier: number;       // 1.0 base
  coldDamageMultiplier: number;       // 1.0 base
  lightningDamageMultiplier: number;  // 1.0 base
  chaosDamageMultiplier: number;      // 1.0 base
  elementalDamageMultiplier: number;  // 1.0 base
  
  // Leech
  lifeLeechPercentBase: number;  // 0 base
  manaLeechPercentBase: number;  // 0 base
}

/**
 * Computed stats after all modifiers are applied.
 * These are the actual values used in combat.
 */
export interface CharacterComputedStats extends CharacterBaseStats {
  // Computed resource pools
  life: number;
  mana: number;
  
  // Computed attributes
  strength: number;
  dexterity: number;
  intelligence: number;
  
  // Computed offense
  accuracy: number;
  evasion: number;
  armour: number;
  threshold: number;
  
  // Computed crit
  critChance: number;         // fraction (0-1) - for attacks (from weapon)
  spellCritChance: number;    // fraction (0-1) - aggregated spell crit modifiers
  critMultiplier: number;     // multiplier (e.g., 1.5 = 150%)
  
  // Computed resistances (capped)
  resFire: number;
  resCold: number;
  resLightning: number;
  resChaos: number;
  
  // Max resistance values
  maxResFire: number;
  maxResCold: number;
  maxResLightning: number;
  maxResChaos: number;
  
  // Computed avoidance
  blockAttack: number;
  blockSpell: number;
  suppressionChance: number;
  suppressionEffect: number; // fraction, baseline 0.5
  
  // Computed regeneration (actual values per second)
  lifeRegenPerSecond: number;
  manaRegenPerSecond: number;
  
  // Computed speed (multipliers)
  attackSpeed: number;
  castSpeed: number;
  movementSpeed: number;
  
  // Derived damage reduction
  fortifyStacks: number;
  fortifyLessHits: number; // fraction
  fortifyEffect: number;   // multiplier (1.0 = normal)
  
  // Current charges
  enduranceCharges: number;
  enduranceChargesMax: number;
  frenzyCharges: number;
  frenzyChargesMax: number;
  powerCharges: number;
  powerChargesMax: number;
  
  // Computed damage multipliers (for outgoing damage)
  globalDamageIncrease: number;     // additive % increased
  physicalDamageIncrease: number;
  fireDamageIncrease: number;
  coldDamageIncrease: number;
  lightningDamageIncrease: number;
  chaosDamageIncrease: number;
  elementalDamageIncrease: number;
  
  // More damage multipliers (multiplicative)
  globalDamageMore: number;
  physicalDamageMore: number;
  fireDamageMore: number;
  coldDamageMore: number;
  lightningDamageMore: number;
  chaosDamageMore: number;
  elementalDamageMore: number;
  
  // Leech rates
  lifeLeechPercent: number;
  manaLeechPercent: number;
  lifeOnHit?: number;
  manaOnHit?: number;
  manaOnKill?: number;
  blockMaxIncrease?: number;
  moreDamageVsLowLife?: number;
  moreDamageVsAilmented?: number;
  reducedStaggerTaken?: number;
  thresholdRechargeRateIncrease?: number;

  // Optional extended stats (gear + effects)
  attackDamageIncrease?: number;
  spellDamageIncrease?: number;
  physicalDamageIncreaseAttack?: number;
  fireDamageIncreaseAttack?: number;
  coldDamageIncreaseAttack?: number;
  lightningDamageIncreaseAttack?: number;
  chaosDamageIncreaseAttack?: number;
  fireDamageIncreaseSpell?: number;
  coldDamageIncreaseSpell?: number;
  lightningDamageIncreaseSpell?: number;
  chaosDamageIncreaseSpell?: number;
  elementalDamageIncreaseSpell?: number;
  elementalDamageIncreaseAttack?: number;
  projectileDamageIncrease?: number;
  aoeDamageIncrease?: number;
  aoeDamageTakenIncrease?: number;

  addedPhysicalSpellDamageMin?: number;
  addedPhysicalSpellDamageMax?: number;
  addedFireSpellDamageMin?: number;
  addedFireSpellDamageMax?: number;
  addedColdSpellDamageMin?: number;
  addedColdSpellDamageMax?: number;
  addedLightningSpellDamageMin?: number;
  addedLightningSpellDamageMax?: number;
  addedChaosSpellDamageMin?: number;
  addedChaosSpellDamageMax?: number;
  addedFireAttackDamageMin?: number;
  addedFireAttackDamageMax?: number;
  addedPhysicalAttackDamageMin?: number;
  addedPhysicalAttackDamageMax?: number;
  addedColdAttackDamageMin?: number;
  addedColdAttackDamageMax?: number;
  addedLightningAttackDamageMin?: number;
  addedLightningAttackDamageMax?: number;
  addedChaosAttackDamageMin?: number;
  addedChaosAttackDamageMax?: number;

  increasedAttackCritChance?: number;
  increasedSpellCritChance?: number;
  additionalCritChance?: number;
  additionalAttackCritMultiplier?: number;
  additionalSpellCritMultiplier?: number;
  attackCritMultiplier?: number;
  spellCritMultiplier?: number;
  critChanceVsDistant?: number;
  critChanceVsChilled?: number;
  applyBrittleOnCrit?: number;
  critSpeedOnHit?: number;
  frenzyChargeOnCrit?: number;
  powerChargeOnCrit?: number;
  speedOnKill?: number;
  speedOnEvade?: number;
  critChanceToPoison?: number;

  chanceToBleed?: number;
  chanceToPoison?: number;
  chanceToPoisonSpell?: number;
  chanceToIgnite?: number;
  chanceToShock?: number;
  chanceToChill?: number;
  chanceToFreeze?: number;
  chanceToImpale?: number;
  chanceToArmorBreak?: number;
  chanceToStun?: number;
  doubleDamageChance?: number;
  bleedDurationIncrease?: number;
  freezeDurationIncrease?: number;
  chillEffectIncrease?: number;
  shockEffectIncrease?: number;
  witherOnHit?: number;
  ailmentBleedAllowedDamageMask?: number;
  ailmentPoisonAllowedDamageMask?: number;
  ailmentIgniteAllowedDamageMask?: number;
  ailmentChillAllowedDamageMask?: number;
  ailmentFreezeAllowedDamageMask?: number;
  ailmentShockAllowedDamageMask?: number;
  staggerDuration?: number;
  stunRecoveryIncrease?: number;

  projectileSpeedIncrease?: number;
  additionalProjectiles?: number;
  projectilePierceChance?: number;
  projectilePierceCount?: number;
  projectileChainCount?: number;
  dodgeAttackChance?: number;
  avoidAllDamageFromHitsChance?: number;
  avoidPhysicalDamageFromHitsChance?: number;
  aoeSizeIncrease?: number;
  aoeDurationIncrease?: number;
  aoeSizeIncreaseAttack?: number;

  firePenetrationAttack?: number;
  coldPenetrationAttack?: number;
  lightningPenetrationAttack?: number;
  chaosPenetrationAttack?: number;
  firePenetrationSpell?: number;
  coldPenetrationSpell?: number;
  lightningPenetrationSpell?: number;
  chaosPenetrationSpell?: number;
  elementalPenetrationSpell?: number;
  armorShredOnHit?: number;
  resistanceShredOnHit?: number;
  resistanceShredOnHitFire?: number;
  resistanceShredOnHitCold?: number;
  resistanceShredOnHitLightning?: number;
  resistanceShredOnHitChaos?: number;
  physicalOverwhelmPercent?: number;

  ailmentDamageIncrease?: number;
  ailmentEffectIncrease?: number;
  burningDamageIncrease?: number;
  bleedDamageIncrease?: number;
  bleedDamageMultiplier?: number;
  poisonDamageIncrease?: number;
  chaosDotMultiplier?: number;
  dotDamageMultiplier?: number;
  damageOverTimeIncrease?: number;
  moreDamageVsPoisoned?: number;
  moreDamageVsBleeding?: number;
  moreDamageVsIgnited?: number;
  moreDamageVsChilled?: number;
  moreDamageVsShocked?: number;
  moreDamageVsMaimed?: number;
  moreDamageVsStaggered?: number;
  moreDamageVsFullLife?: number;
  moreDamageFirstHit?: number;
  moreDamageVsRareOrUnique?: number;
  moreDamageVsDistant?: number;
  cursedFireDamageTakenIncrease?: number;
  cursedColdDamageTakenIncrease?: number;
  cursedLightningDamageTakenIncrease?: number;
  cursedChaosDamageTakenIncrease?: number;
  critMoreDamageVsLowLife?: number;

  auraEffectIncrease?: number;
  auraRadiusIncrease?: number;
  auraReservationReduction?: number;
  curseEffectIncrease?: number;
  curseDurationIncrease?: number;
  curseLimit?: number;

  healingEffectIncrease?: number;
  healingOnSpellHit?: number;
  healingManaCostReduction?: number;
  cleanseOnHeal?: number;
  increasedHealingCastSpeed?: number;

  increasedChannelSpeed?: number;
  increasedChannelDamage?: number;
  reducedChannelManaCost?: number;
  channelGuardBarrier?: number;

  staggerBuildupIncrease?: number;
  staggerDamageDealtIncrease?: number;
  reducedThresholdRecovery?: number;
  thresholdOnBlock?: number;
  fortifyEffectIncrease?: number;
  spearThrustDamageIncrease?: number;
  lifeOnKill?: number;
  thresholdOnKill?: number;
  staggerGuard?: number;
  tauntEffectIncrease?: number;

  attackSkillLevelBonus?: number;
  spellSkillLevelBonus?: number;
  spellManaCostReduction?: number;
  lifeOnBlock?: number;

  physicalToFireConversion?: number;
  physicalToColdConversion?: number;
  physicalToLightningConversion?: number;
  physicalToChaosConversion?: number;
  physicalDamageTakenAsFire?: number;
  physicalDamageTakenAsCold?: number;
  gainFireAsExtraCold?: number;
  gainFireAsExtraLightning?: number;
  gainFireAsExtraChaos?: number;
  gainFireAsExtraPhysical?: number;
  gainColdAsExtraLightning?: number;
  gainColdAsExtraChaos?: number;
  gainColdAsExtraPhysical?: number;
  gainLightningAsExtraCold?: number;
  gainLightningAsExtraChaos?: number;
  gainLightningAsExtraPhysical?: number;
  gainPhysicalAsExtraFire?: number;
  gainPhysicalAsExtraCold?: number;
  gainPhysicalAsExtraLightning?: number;
  gainChaosAsExtraFire?: number;
  gainChaosAsExtraCold?: number;
  gainChaosAsExtraLightning?: number;
  gainChaosAsExtraPhysical?: number;

  itemQuantity?: number;
  itemRarity?: number;
  goldFind?: number;
  itemDropDuplicateChance?: number;
  magicFindEffectiveness?: number;
  keyQualityIncrease?: number;

  auraAllyArmorIncrease?: number;
  auraAllyThresholdIncrease?: number;
  auraAllyActionSpeedIncrease?: number;
  auraAllyLifeRegenFlat?: number;
  auraAllyThresholdRegenFlat?: number;
  auraEnemyDamageReduction?: number;

  // Minion stats
  minionDamageIncrease?: number;
  minionLifeIncrease?: number;
  minionSpeedIncrease?: number;
  minionCritChance?: number;
  minionResistanceAll?: number;
  minionDamageMore?: number;
  raisedMinionLimitBonus?: number;
  minionSacrificeLifePercent?: number;

  // Ward
  wardFlat?: number;
  wardIncreasePercent?: number;

  // Stat-to-stat scaling
  intAsSpellDamagePercent?: number;
  strAsMeleePhysDamagePercent?: number;
  dexAsProjectileDamagePercent?: number;
  strAsStaggerPercent?: number;
  dexAsEvasionPercent?: number;
  intAsThresholdPercent?: number;
  dexAsChaosPercent?: number;
  manaAsSpellDamagePercent?: number;
  allAttributesToAllResistance?: number;

  // Poison-specific
  poisonDurationIncrease?: number;
  poisonDamageMore?: number;
  poisonDamagePerVirulenceStack?: number;
  virulenceStacks?: number;
  spellBarrageRepeatCount?: number;
  spellBarrageRepeatDamageMultiplier?: number;
  spellUnleashAdditionalSeals?: number;
  darkPactLifeSacrificePercent?: number;
  ruptureMovingBleedMore?: number;
  lifeRegenerationRate?: number;

  // Warcry
  warcryEffectIncrease?: number;

  lightningDamageLucky?: number;
  igniteSpread?: number;
  curseSpread?: number;
  lifeRecoveryRateReductionOnHit?: number;
  lifeOnHitFlat?: number;
  lifeRecoupPercent?: number;
  lifeRecoupIncrease?: number;
  chaosLeechPercent?: number;
  manaOnBlock?: number;
  damageTakenFromManaBeforeLife?: number;
  flaskChargeGainPercent?: number;
  flaskEffectDurationPercent?: number;
  flaskChargesUsedReductionPercent?: number;
  experienceGainPercent?: number;
  cannotBeEvaded?: number;
  impaleDamageIncrease?: number;
  impaleEffectIncrease?: number;
  impaleMaxStacks?: number;
  impaleAdditionalHits?: number;
  meleeDamageIncrease?: number;
  addedPhysicalDamageMin?: number;
  addedPhysicalDamageMax?: number;
  lifeRegenerationFlat?: number;
  thresholdRegeneration?: number;
  thresholdRegenerationFlat?: number;

  // Cooldown Recovery Rate (PoE-style: higher = cooldowns expire faster)
  cooldownRecoveryRate?: number;           // Global: +% increased CDR (all skills)
  attackCooldownRecoveryRate?: number;     // Attack-only +% CDR
  spellCooldownRecoveryRate?: number;      // Spell-only +% CDR
  healingCooldownRecoveryRate?: number;    // Healing-only +% CDR
  ultimateCooldownRecoveryRate?: number;   // Ultimate (S4) +% CDR
  cooldownFlatReductionMs?: number;        // Flat ms reduction to all cooldowns
  cooldownRecoveryOnKillMs?: number;       // All skills recover # ms on kill
  cooldownRecoveryOnCritMs?: number;       // All skills recover # ms on crit

  baseMovementSpeed?: number;
}

// =============================================================================
// HIT & DAMAGE TYPES
// =============================================================================

export type HitKind = "attack" | "spell";
export type DamageType = "physical" | "fire" | "cold" | "lightning" | "chaos";
export type ElementalDamageType = "fire" | "cold" | "lightning";

export interface Hit {
  kind: HitKind;
  // per-type base damage in raw numbers
  damage: Partial<Record<DamageType, number>>;
  // accuracy only used for attacks if you use accuracy vs evasion
  accuracy?: number;
  // critical strike info
  critChance?: number;    // 0-1 chance
  critMultiplier?: number; // multiplier (e.g., 1.5)
  // flags
  cannotBeEvaded?: boolean;
  cannotBeBlocked?: boolean;
  cannotBeSuppressed?: boolean;
  cannotCrit?: boolean;
  // source info
  skillId?: string;
  attackerId?: string;
}

export interface HitOutcome {
  avoidedBy?: "evade" | "block";
  blocked?: boolean;       // true if blocked (may still deal reduced damage)
  blockReduction?: number; // how much damage was reduced by block
  suppressed?: boolean;
  isCrit?: boolean;
  finalDamage: Partial<Record<DamageType, number>>;
  finalDamageTotal: number;
  debug: Record<string, unknown>;
}

// =============================================================================
// DEFAULT BASE STATS (Level 1, from spec Part 3.1)
// =============================================================================

export const DEFAULT_BASE_STATS: CharacterBaseStats = {
  lifeBase: 200,
  manaBase: 100,
  
  strengthBase: 30,
  dexterityBase: 30,
  intelligenceBase: 30,
  
  accuracyBase: 150,
  evasionBase: 100,
  armourBase: 50,
  thresholdBase: 0,
  
  critChanceBase: 0.05,      // 5%
  critMultiplierBase: 1.5,   // 150%
  
  resFireBase: 0.15,         // 15%
  resColdBase: 0.15,
  resLightningBase: 0.15,
  resChaosBase: 0,
  
  maxResFireBase: 0.75,      // 75% cap
  maxResColdBase: 0.75,
  maxResLightningBase: 0.75,
  maxResChaosBase: 0.75,
  
  blockAttackBase: 0,
  blockSpellBase: 0,
  suppressionChanceBase: 0,
  
  lifeRegenPercentBase: 0.01,  // 1%/sec
  manaRegenPercentBase: 0.03,  // 3%/sec
  lifeRegenFlatBase: 0,
  manaRegenFlatBase: 0,
  
  attackSpeedBase: 1.0,
  castSpeedBase: 1.0,
  movementSpeedBase: 1.0,
  
  enduranceChargesBase: 0,
  enduranceChargesMaxBase: 3,
  frenzyChargesBase: 0,
  frenzyChargesMaxBase: 3,
  powerChargesBase: 0,
  powerChargesMaxBase: 3,
  
  globalDamageMultiplier: 1.0,
  physicalDamageMultiplier: 1.0,
  fireDamageMultiplier: 1.0,
  coldDamageMultiplier: 1.0,
  lightningDamageMultiplier: 1.0,
  chaosDamageMultiplier: 1.0,
  elementalDamageMultiplier: 1.0,
  
  lifeLeechPercentBase: 0,
  manaLeechPercentBase: 0,
};

// =============================================================================
// LEVEL SCALING (from spec Part 3.1)
// =============================================================================

export const STATS_PER_LEVEL = {
  life: 12,
  mana: 6,
  accuracy: 10,
  evasion: 5,
  strength: 2,
  dexterity: 2,
  intelligence: 2,
};

// =============================================================================
// ATTRIBUTE BONUSES (from spec Part 3.2)
// =============================================================================

export const ATTRIBUTE_BONUSES = {
  strength: {
    lifePerPoint: 2,             // +2 Life per 1 STR
    meleeDamagePercentPer5: 1,   // +1% Melee Physical per 5 STR
  },
  dexterity: {
    accuracyPerPoint: 2,         // +2 Accuracy per DEX
    evasionPercentPer5: 1,       // +1% Evasion per 5 DEX
  },
  intelligence: {
    manaPerPoint: 2,             // +2 Mana per 1 INT
    thresholdPerPoint: 2,        // +2 Stagger Rating per INT
  },
};

// =============================================================================
// STAT ID CONSTANTS (for type safety when referencing stat IDs)
// =============================================================================

export const STAT_IDS = {
  // Life
  LIFE_FLAT: "life.flat",
  LIFE_INCREASED: "life.increased",
  LIFE_MORE: "life.more",
  LIFE_REGEN_FLAT: "life.regen.flat",
  LIFE_REGEN_PERCENT: "life.regen.percent",
  
  // Mana
  MANA_FLAT: "mana.flat",
  MANA_INCREASED: "mana.increased",
  MANA_REGEN_PERCENT: "mana.regen.percent",
  
  
  // Attributes
  STRENGTH_FLAT: "strength.flat",
  DEXTERITY_FLAT: "dexterity.flat",
  INTELLIGENCE_FLAT: "intelligence.flat",
  ALL_ATTRIBUTES_FLAT: "attributes.all.flat",
  
  // Defense
  ARMOUR_FLAT: "armour.flat",
  ARMOUR_INCREASED: "armour.increased",
  ARMOUR_MORE: "armour.more",
  EVASION_FLAT: "evasion.flat",
  EVASION_INCREASED: "evasion.increased",
  EVASION_MORE: "evasion.more",
  ACCURACY_FLAT: "accuracy.flat",
  ACCURACY_INCREASED: "accuracy.increased",
  
  // Avoidance
  BLOCK_ATTACK_FLAT: "block.attack.flat",
  BLOCK_SPELL_FLAT: "block.spell.flat",
  SUPPRESSION_FLAT: "suppression.flat",
  
  // Resistances
  RES_FIRE_FLAT: "res.fire.flat",
  RES_COLD_FLAT: "res.cold.flat",
  RES_LIGHTNING_FLAT: "res.lightning.flat",
  RES_CHAOS_FLAT: "res.chaos.flat",
  RES_ALL_FLAT: "res.all.flat",
  RES_FIRE_MAX: "res.fire.max",
  RES_COLD_MAX: "res.cold.max",
  RES_LIGHTNING_MAX: "res.lightning.max",
  
  // Damage (increased)
  DAMAGE_GLOBAL_INCREASED: "damage.global.increased",
  DAMAGE_PHYSICAL_INCREASED: "damage.physical.increased",
  DAMAGE_FIRE_INCREASED: "damage.fire.increased",
  DAMAGE_COLD_INCREASED: "damage.cold.increased",
  DAMAGE_LIGHTNING_INCREASED: "damage.lightning.increased",
  DAMAGE_CHAOS_INCREASED: "damage.chaos.increased",
  DAMAGE_ELEMENTAL_INCREASED: "damage.elemental.increased",
  
  // Damage (more)
  DAMAGE_GLOBAL_MORE: "damage.global.more",
  DAMAGE_PHYSICAL_MORE: "damage.physical.more",
  DAMAGE_FIRE_MORE: "damage.fire.more",
  DAMAGE_COLD_MORE: "damage.cold.more",
  DAMAGE_LIGHTNING_MORE: "damage.lightning.more",
  DAMAGE_CHAOS_MORE: "damage.chaos.more",
  DAMAGE_ELEMENTAL_MORE: "damage.elemental.more",
  
  // Critical
  CRIT_CHANCE_FLAT: "crit.chance.flat",
  CRIT_CHANCE_INCREASED: "crit.chance.increased",
  CRIT_MULTI_FLAT: "crit.multi.flat",
  
  // Speed
  SPEED_ATTACK_INCREASED: "speed.attack.increased",
  SPEED_CAST_INCREASED: "speed.cast.increased",
  SPEED_MOVEMENT_INCREASED: "speed.movement.increased",
  
  // Charges
  CHARGES_ENDURANCE_MAX: "charges.endurance.max",
  CHARGES_FRENZY_MAX: "charges.frenzy.max",
  CHARGES_POWER_MAX: "charges.power.max",
  
  // Leech
  LIFE_LEECH_PERCENT: "leech.life.percent",
  MANA_LEECH_PERCENT: "leech.mana.percent",
  
  // Threshold/Stagger
  THRESHOLD_FLAT: "threshold.flat",
  THRESHOLD_INCREASED: "threshold.increased",
  
  // Fortify
  FORTIFY_EFFECT_INCREASED: "fortify.effect.increased",
  
  // Suppression
  SUPPRESSION_CHANCE: "suppression.chance",
  SUPPRESSION_EFFECT_INCREASED: "suppression.effect.increased",
} as const;
