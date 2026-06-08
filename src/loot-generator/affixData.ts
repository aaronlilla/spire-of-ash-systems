/**
 * Affix Data - tiered affix model + item-level roll algorithm
 *
 * NOTE: This is a SMALL ILLUSTRATIVE SAMPLE of the affix system from
 * Spire of Ash. The shipped game ships a much larger, hand-tuned affix pool
 * (global / weapon / armour / caster / influence mods). Only a handful of
 * representative affixes are reproduced here to demonstrate the data model
 * and the tier-by-item-level rolling logic without dumping game content.
 *
 * Tiered affix system (T0 = best, T7 = worst). Each affix exposes a value
 * range per tier, and the available tier is gated by item level:
 *
 *   T7: ilvl 1-11    (Rusted)
 *   T6: ilvl 12-25   (Worn)
 *   T5: ilvl 26-41   (Polished)
 *   T4: ilvl 42-57   (Reinforced)
 *   T3: ilvl 58-71   (Tempered)
 *   T2: ilvl 72-81   (Pristine)
 *   T1: ilvl 82-95   (Flawless)
 *   T0: ilvl 96      (Perfect - pinnacle bosses only)
 */

export interface AffixTier {
  tier: number;
  minIlvl: number;
  maxIlvl: number;
  minValue: number;
  maxValue: number;
}

export interface Affix {
  id: string;
  name: string;
  description: string;
  type: 'prefix' | 'suffix';
  statId: string;
  group: string; // Affixes in the same group are mutually exclusive
  tags: string[]; // Which item types can roll this affix
  tiers: AffixTier[];
  weight: number; // Base weight for weighted selection (higher = more common)
}

// Item level -> tier mapping
export const TIER_REQUIREMENTS = [
  { tier: 7, minIlvl: 1, maxIlvl: 11, name: 'Rusted' },
  { tier: 6, minIlvl: 12, maxIlvl: 25, name: 'Worn' },
  { tier: 5, minIlvl: 26, maxIlvl: 41, name: 'Polished' },
  { tier: 4, minIlvl: 42, maxIlvl: 57, name: 'Reinforced' },
  { tier: 3, minIlvl: 58, maxIlvl: 71, name: 'Tempered' },
  { tier: 2, minIlvl: 72, maxIlvl: 81, name: 'Pristine' },
  { tier: 1, minIlvl: 82, maxIlvl: 95, name: 'Flawless' },
  { tier: 0, minIlvl: 96, maxIlvl: 100, name: 'Perfect' },
];

// ===================================================================
// SAMPLE AFFIX POOL (illustrative subset)
// ===================================================================

export const GLOBAL_PREFIXES: Affix[] = [
  {
    id: 'prefix_max_life',
    name: 'of Vitality',
    description: '+X Maximum Life',
    type: 'prefix',
    statId: 'life.max.flat',
    group: 'life_flat',
    tags: ['armor', 'helmet', 'body', 'gloves', 'boots', 'shield', 'ring', 'amulet', 'belt'],
    weight: 1000,
    tiers: [
      { tier: 7, minIlvl: 1, maxIlvl: 11, minValue: 15, maxValue: 25 },
      { tier: 6, minIlvl: 12, maxIlvl: 25, minValue: 25, maxValue: 35 },
      { tier: 5, minIlvl: 26, maxIlvl: 41, minValue: 35, maxValue: 50 },
      { tier: 4, minIlvl: 42, maxIlvl: 57, minValue: 50, maxValue: 65 },
      { tier: 3, minIlvl: 58, maxIlvl: 71, minValue: 65, maxValue: 80 },
      { tier: 2, minIlvl: 72, maxIlvl: 81, minValue: 80, maxValue: 100 },
      { tier: 1, minIlvl: 82, maxIlvl: 95, minValue: 100, maxValue: 120 },
      { tier: 0, minIlvl: 96, maxIlvl: 100, minValue: 120, maxValue: 140 },
    ],
  },
];

export const GLOBAL_SUFFIXES: Affix[] = [
  {
    id: 'suffix_fire_res',
    name: 'of the Dragon',
    description: '+X% Fire Resistance',
    type: 'suffix',
    statId: 'resistance.fire.percent',
    group: 'fire_res',
    tags: ['armor', 'helmet', 'body', 'gloves', 'boots', 'shield', 'ring', 'amulet', 'belt'],
    weight: 1000,
    tiers: [
      { tier: 7, minIlvl: 1, maxIlvl: 11, minValue: 12, maxValue: 18 },
      { tier: 6, minIlvl: 12, maxIlvl: 25, minValue: 18, maxValue: 24 },
      { tier: 5, minIlvl: 26, maxIlvl: 41, minValue: 24, maxValue: 30 },
      { tier: 4, minIlvl: 42, maxIlvl: 57, minValue: 30, maxValue: 36 },
      { tier: 3, minIlvl: 58, maxIlvl: 71, minValue: 36, maxValue: 42 },
      { tier: 2, minIlvl: 72, maxIlvl: 81, minValue: 42, maxValue: 46 },
      { tier: 1, minIlvl: 82, maxIlvl: 95, minValue: 46, maxValue: 50 },
      { tier: 0, minIlvl: 96, maxIlvl: 100, minValue: 50, maxValue: 52 },
    ],
  },
  {
    id: 'suffix_strength',
    name: 'of the Giant',
    description: '+X to Strength',
    type: 'suffix',
    statId: 'attribute.strength.flat',
    group: 'strength',
    tags: ['armor', 'helmet', 'body', 'gloves', 'boots', 'shield', 'ring', 'amulet', 'belt'],
    weight: 800,
    tiers: [
      { tier: 7, minIlvl: 1, maxIlvl: 11, minValue: 8, maxValue: 15 },
      { tier: 6, minIlvl: 12, maxIlvl: 25, minValue: 15, maxValue: 22 },
      { tier: 5, minIlvl: 26, maxIlvl: 41, minValue: 22, maxValue: 30 },
      { tier: 4, minIlvl: 42, maxIlvl: 57, minValue: 30, maxValue: 40 },
      { tier: 3, minIlvl: 58, maxIlvl: 71, minValue: 40, maxValue: 51 },
      { tier: 2, minIlvl: 72, maxIlvl: 81, minValue: 51, maxValue: 56 },
      { tier: 1, minIlvl: 82, maxIlvl: 95, minValue: 56, maxValue: 62 },
      { tier: 0, minIlvl: 96, maxIlvl: 100, minValue: 62, maxValue: 68 },
    ],
  },
];

export const WEAPON_PREFIXES: Affix[] = [
  {
    id: 'prefix_phys_damage_percent',
    name: 'Tyrannical',
    description: '+X% Physical Damage',
    type: 'prefix',
    statId: 'damage.physical.percent',
    group: 'phys_damage',
    tags: ['weapon'],
    weight: 1000,
    tiers: [
      { tier: 7, minIlvl: 1, maxIlvl: 11, minValue: 20, maxValue: 45 },
      { tier: 6, minIlvl: 12, maxIlvl: 25, minValue: 45, maxValue: 70 },
      { tier: 5, minIlvl: 26, maxIlvl: 41, minValue: 70, maxValue: 100 },
      { tier: 4, minIlvl: 42, maxIlvl: 57, minValue: 100, maxValue: 135 },
      { tier: 3, minIlvl: 58, maxIlvl: 71, minValue: 135, maxValue: 170 },
      { tier: 2, minIlvl: 72, maxIlvl: 81, minValue: 170, maxValue: 200 },
      { tier: 1, minIlvl: 82, maxIlvl: 95, minValue: 200, maxValue: 250 },
      { tier: 0, minIlvl: 96, maxIlvl: 100, minValue: 250, maxValue: 300 },
    ],
  },
  {
    id: 'prefix_added_fire_damage',
    name: 'Incinerating',
    description: 'Adds X-Y Fire Damage',
    type: 'prefix',
    statId: 'damage.fire.flat',
    group: 'added_fire',
    tags: ['weapon'],
    weight: 600,
    tiers: [
      { tier: 7, minIlvl: 1, maxIlvl: 11, minValue: 4, maxValue: 10 },
      { tier: 6, minIlvl: 12, maxIlvl: 25, minValue: 8, maxValue: 17 },
      { tier: 5, minIlvl: 26, maxIlvl: 41, minValue: 15, maxValue: 28 },
      { tier: 4, minIlvl: 42, maxIlvl: 57, minValue: 22, maxValue: 40 },
      { tier: 3, minIlvl: 58, maxIlvl: 71, minValue: 34, maxValue: 60 },
      { tier: 2, minIlvl: 72, maxIlvl: 81, minValue: 50, maxValue: 78 },
      { tier: 1, minIlvl: 82, maxIlvl: 95, minValue: 68, maxValue: 110 },
      { tier: 0, minIlvl: 96, maxIlvl: 100, minValue: 90, maxValue: 140 },
    ],
  },
];

export const WEAPON_SUFFIXES: Affix[] = [
  {
    id: 'suffix_attack_speed',
    name: 'of Speed',
    description: '+X% Attack Speed',
    type: 'suffix',
    statId: 'attack.speed.percent',
    group: 'attack_speed',
    tags: ['weapon'],
    weight: 800,
    tiers: [
      { tier: 7, minIlvl: 1, maxIlvl: 11, minValue: 5, maxValue: 8 },
      { tier: 6, minIlvl: 12, maxIlvl: 25, minValue: 8, maxValue: 11 },
      { tier: 5, minIlvl: 26, maxIlvl: 41, minValue: 11, maxValue: 14 },
      { tier: 4, minIlvl: 42, maxIlvl: 57, minValue: 14, maxValue: 18 },
      { tier: 3, minIlvl: 58, maxIlvl: 71, minValue: 18, maxValue: 22 },
      { tier: 2, minIlvl: 72, maxIlvl: 81, minValue: 22, maxValue: 26 },
      { tier: 1, minIlvl: 82, maxIlvl: 95, minValue: 26, maxValue: 30 },
      { tier: 0, minIlvl: 96, maxIlvl: 100, minValue: 30, maxValue: 35 },
    ],
  },
  {
    id: 'suffix_crit_chance',
    name: 'of Precision',
    description: '+X% Critical Strike Chance',
    type: 'suffix',
    statId: 'crit.chance.percent',
    group: 'crit_chance',
    tags: ['weapon'],
    weight: 700,
    tiers: [
      { tier: 7, minIlvl: 1, maxIlvl: 11, minValue: 6, maxValue: 12 },
      { tier: 6, minIlvl: 12, maxIlvl: 25, minValue: 12, maxValue: 18 },
      { tier: 5, minIlvl: 26, maxIlvl: 41, minValue: 18, maxValue: 24 },
      { tier: 4, minIlvl: 42, maxIlvl: 57, minValue: 24, maxValue: 32 },
      { tier: 3, minIlvl: 58, maxIlvl: 71, minValue: 32, maxValue: 40 },
      { tier: 2, minIlvl: 72, maxIlvl: 81, minValue: 40, maxValue: 48 },
      { tier: 1, minIlvl: 82, maxIlvl: 95, minValue: 48, maxValue: 58 },
      { tier: 0, minIlvl: 96, maxIlvl: 100, minValue: 58, maxValue: 68 },
    ],
  },
];

// ===================================================================
// COMBINED AFFIX POOL
// ===================================================================

export const ALL_PREFIXES: Affix[] = [
  ...GLOBAL_PREFIXES,
  ...WEAPON_PREFIXES,
];

export const ALL_SUFFIXES: Affix[] = [
  ...GLOBAL_SUFFIXES,
  ...WEAPON_SUFFIXES,
];

export const ALL_AFFIXES: Affix[] = [...ALL_PREFIXES, ...ALL_SUFFIXES];

// ===================================================================
// HELPER FUNCTIONS
// ===================================================================

/**
 * Get the best available tier for a given item level.
 */
export function getTierForItemLevel(itemLevel: number): number {
  for (const tier of TIER_REQUIREMENTS) {
    if (itemLevel >= tier.minIlvl && itemLevel <= tier.maxIlvl) {
      return tier.tier;
    }
  }
  return 7; // Default to lowest tier
}

/**
 * Get affixes available for an item based on its tags and level.
 */
export function getAvailableAffixes(
  itemTags: string[],
  itemLevel: number,
  type: 'prefix' | 'suffix'
): Affix[] {
  const pool = type === 'prefix' ? ALL_PREFIXES : ALL_SUFFIXES;
  const maxTier = getTierForItemLevel(itemLevel);

  return pool.filter(affix => {
    // Check if any of the item's tags match the affix's tags
    const tagMatch = affix.tags.some(tag => itemTags.includes(tag));
    if (!tagMatch) return false;

    // Check if there's a tier available for this item level
    const availableTier = affix.tiers.find(tier => tier.tier >= maxTier);
    return !!availableTier;
  });
}

/**
 * Roll a random value for an affix at the tier unlocked by the item level.
 */
export function rollAffixValue(affix: Affix, itemLevel: number): number {
  const tier = getTierForItemLevel(itemLevel);
  const affixTier = affix.tiers.find(t => t.tier === tier) || affix.tiers[0];

  return Math.floor(
    Math.random() * (affixTier.maxValue - affixTier.minValue + 1) + affixTier.minValue
  );
}

/**
 * Get affix by ID.
 */
export function getAffixById(id: string): Affix | undefined {
  return ALL_AFFIXES.find(a => a.id === id);
}
