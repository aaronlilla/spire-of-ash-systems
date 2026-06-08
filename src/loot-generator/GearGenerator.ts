/**
 * GearGenerator - procedural item / affix generator
 *
 * Generates rarity-weighted items with weighted affix selection, mod-group
 * exclusivity, item-level tier gating and optional forced affixes (used by the
 * balance harness to construct exact test items).
 *
 * NOTE (extracted sample): the runtime data plumbing this generator reads from
 * — `HeadlessRuntime` (provides the seeded RNG + loaded affix/base catalogs),
 * the `AffixData` / `ItemBaseData` shapes in `NodeDataLoader`, and the base
 * implicit catalog — live in the private Spire of Ash codebase and are NOT
 * included here. They are referenced below to show the real structure; this
 * file is included to demonstrate the generation ALGORITHM. `SeededRandom`
 * (the weighted-roll engine) is included alongside it in this folder.
 */

import { HeadlessRuntime, getRuntime } from "../core/HeadlessRuntime";
import { SeededRandom } from "./SeededRandom";
import type { AffixData, ItemBaseData } from "../core/NodeDataLoader";
import { resolveBaseImplicit } from "../../systems/items/baseImplicitCatalog";

export type ItemRarity = "normal" | "magic" | "rare" | "unique";

export interface GeneratedAffix {
  affixId: string;
  name: string;
  type: "prefix" | "suffix";
  tier: number;
  value: number;
  statId: string;
}

export interface GeneratedItem {
  id: string;
  baseId: string;
  baseName: string;
  name: string;
  rarity: ItemRarity;
  itemLevel: number;
  slot: string;
  category: string;
  quality: number;
  prefixes: GeneratedAffix[];
  suffixes: GeneratedAffix[];
  implicitMod?: {
    text: string;
    value: number;
  };
  baseStats: Record<string, number>;
}

export interface GenerationConfig {
  itemLevel?: number;
  rarity?: ItemRarity;
  slot?: string;
  category?: string;
  baseId?: string;
  quality?: number;
  forceAffixIds?: string[];
}

export class GearGenerator {
  private runtime: HeadlessRuntime;
  private random: SeededRandom;

  constructor(runtime?: HeadlessRuntime) {
    this.runtime = runtime ?? getRuntime();
    this.random = this.runtime.getRandom();
  }

  /**
   * Generate a random item
   */
  generate(config: GenerationConfig = {}): GeneratedItem {
    const itemLevel = config.itemLevel ?? 80;
    const rarity = config.rarity ?? this.rollRarity();
    const quality = config.quality ?? 0;

    // Select base
    const base = this.selectBase(config);
    if (!base) {
      throw new Error(
        `No valid base found for config: ${JSON.stringify(config)}`
      );
    }

    // Generate affixes based on rarity
    const { prefixes, suffixes } = this.generateAffixes(
      base,
      itemLevel,
      rarity,
      config.forceAffixIds
    );

    // Generate name
    const name = this.generateName(base.displayName, rarity, prefixes, suffixes);

    // Calculate base stats
    const baseStats = this.calculateBaseStats(base, itemLevel, quality);

    return {
      id: this.runtime.generateId("item"),
      baseId: base.id,
      baseName: base.displayName,
      name,
      rarity,
      itemLevel,
      slot: base.slot,
      category: base.category,
      quality,
      prefixes,
      suffixes,
      implicitMod: base.implicit
        ? (() => {
            const authored = resolveBaseImplicit(base.id, itemLevel);
            if (authored) {
              return {
                text: authored.textLines.join(' | '),
                value: authored.primaryValue ?? 0,
              };
            }
            return {
              text: base.implicit.text,
              value: this.calculateImplicitValue(base.implicit, itemLevel),
            };
          })()
        : undefined,
      baseStats,
    };
  }

  /**
   * Generate an item with a specific affix for testing
   */
  generateWithAffix(
    affixId: string,
    config: GenerationConfig = {}
  ): GeneratedItem {
    return this.generate({
      ...config,
      forceAffixIds: [affixId, ...(config.forceAffixIds ?? [])],
    });
  }

  /**
   * Generate a full equipment set for a character
   */
  generateEquipmentSet(
    config: GenerationConfig = {}
  ): Map<string, GeneratedItem> {
    const slots = [
      "mainHand",
      "offHand",
      "head",
      "chest",
      "hands",
      "feet",
      "waist",
      "neck",
      "ring1",
      "ring2",
    ];

    const equipment = new Map<string, GeneratedItem>();

    for (const slot of slots) {
      try {
        const item = this.generate({ ...config, slot });
        equipment.set(slot, item);
      } catch {
        // Some slots may not have valid bases
      }
    }

    return equipment;
  }

  /**
   * Roll item rarity using default weights
   */
  private rollRarity(): ItemRarity {
    const roll = this.random.next() * 100;
    if (roll < 85.6) return "normal";
    if (roll < 98.7) return "magic";
    if (roll < 99.5) return "rare";
    return "unique";
  }

  /**
   * Select a base item
   */
  private selectBase(config: GenerationConfig): ItemBaseData | undefined {
    let bases = this.runtime.getItemBases();

    if (config.baseId) {
      return bases.find((b) => b.id === config.baseId);
    }

    if (config.slot) {
      bases = bases.filter((b) => b.slot === config.slot);
    }

    if (config.category) {
      bases = bases.filter((b) => b.category === config.category);
    }

    if (config.itemLevel !== undefined) {
      bases = bases.filter(
        (b) => !b.unlockMinIlvl || b.unlockMinIlvl <= config.itemLevel!
      );
    }

    if (bases.length === 0) return undefined;

    // Weight by dropWeight if available
    const weighted = bases.map((b) => ({
      item: b,
      weight: b.dropWeight ?? 100,
    }));

    return this.random.pickWeighted(weighted);
  }

  /**
   * Generate affixes for an item
   */
  private generateAffixes(
    base: ItemBaseData,
    itemLevel: number,
    rarity: ItemRarity,
    forceAffixIds?: string[]
  ): { prefixes: GeneratedAffix[]; suffixes: GeneratedAffix[] } {
    const prefixes: GeneratedAffix[] = [];
    const suffixes: GeneratedAffix[] = [];

    // Determine affix counts by rarity
    let prefixCount = 0;
    let suffixCount = 0;

    switch (rarity) {
      case "normal":
        break;
      case "magic":
        prefixCount = this.random.nextInt(0, 1);
        suffixCount = this.random.nextInt(0, 1);
        if (prefixCount === 0 && suffixCount === 0) {
          if (this.random.chance(0.5)) prefixCount = 1;
          else suffixCount = 1;
        }
        break;
      case "rare":
        prefixCount = this.random.nextInt(1, 3);
        suffixCount = this.random.nextInt(1, 3);
        break;
      case "unique":
        // Uniques have fixed mods, we'll simulate with 2-3 of each
        prefixCount = this.random.nextInt(2, 3);
        suffixCount = this.random.nextInt(2, 3);
        break;
    }

    // Get eligible affixes
    const allAffixes = this.runtime.getAffixes();
    const eligiblePrefixes = this.getEligibleAffixes(
      allAffixes,
      base,
      itemLevel,
      "prefix"
    );
    const eligibleSuffixes = this.getEligibleAffixes(
      allAffixes,
      base,
      itemLevel,
      "suffix"
    );

    // Force specific affixes first
    const usedModGroups = new Set<string>();

    if (forceAffixIds) {
      for (const affixId of forceAffixIds) {
        const affix = allAffixes.find((a) => a.id === affixId);
        if (!affix) continue;

        const generated = this.rollAffix(affix, itemLevel);
        if (!generated) continue;

        if (affix.modGroup) {
          usedModGroups.add(affix.modGroup);
        }

        if (affix.type === "prefix") {
          prefixes.push(generated);
          prefixCount = Math.max(0, prefixCount - 1);
        } else {
          suffixes.push(generated);
          suffixCount = Math.max(0, suffixCount - 1);
        }
      }
    }

    // Fill remaining slots with random affixes
    this.fillAffixSlots(
      prefixes,
      eligiblePrefixes,
      prefixCount,
      itemLevel,
      usedModGroups
    );
    this.fillAffixSlots(
      suffixes,
      eligibleSuffixes,
      suffixCount,
      itemLevel,
      usedModGroups
    );

    return { prefixes, suffixes };
  }

  /**
   * Get eligible affixes for an item
   */
  private getEligibleAffixes(
    allAffixes: AffixData[],
    base: ItemBaseData,
    itemLevel: number,
    type: "prefix" | "suffix"
  ): AffixData[] {
    return allAffixes.filter((affix) => {
      // Type check
      if (affix.type !== type) return false;

      // Slot check
      if (
        affix.allowedSlots.length > 0 &&
        !affix.allowedSlots.includes(base.slot) &&
        !affix.allowedSlots.includes("all")
      ) {
        return false;
      }

      // Item level check - need at least one available tier
      const hasAvailableTier = affix.tiers.some(
        (t) => t.itemLevelRequired <= itemLevel
      );
      if (!hasAvailableTier) return false;

      // Alignment check
      if (affix.requires?.baseAlignAnyOf && base.align) {
        const hasAlign = affix.requires.baseAlignAnyOf.some((a) =>
          base.align!.includes(a)
        );
        if (!hasAlign) return false;
      }

      // Weapon family check
      if (affix.requires?.weaponFamilyAnyOf && base.weaponFamily) {
        if (!affix.requires.weaponFamilyAnyOf.includes(base.weaponFamily)) {
          return false;
        }
      }

      return true;
    });
  }

  /**
   * Fill affix slots with random selections
   */
  private fillAffixSlots(
    target: GeneratedAffix[],
    eligible: AffixData[],
    count: number,
    itemLevel: number,
    usedModGroups: Set<string>
  ): void {
    const remaining = eligible.filter((a) => {
      if (a.modGroup && usedModGroups.has(a.modGroup)) return false;
      return true;
    });

    for (let i = 0; i < count && remaining.length > 0; i++) {
      // Weight by modLineWeight
      const weighted = remaining.map((a) => ({
        item: a,
        weight: a.modLineWeight ?? 1000,
      }));

      const selected = this.random.pickWeighted(weighted);
      const generated = this.rollAffix(selected, itemLevel);

      if (generated) {
        target.push(generated);
        if (selected.modGroup) {
          usedModGroups.add(selected.modGroup);
        }
        // Remove from remaining
        const idx = remaining.indexOf(selected);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }
  }

  /**
   * Roll an affix with a specific tier and value
   */
  private rollAffix(
    affix: AffixData,
    itemLevel: number
  ): GeneratedAffix | null {
    // Find available tiers
    const availableTiers = affix.tiers.filter(
      (t) => t.itemLevelRequired <= itemLevel
    );
    if (availableTiers.length === 0) return null;

    // Weight by tier weight
    const weighted = availableTiers.map((t) => ({
      item: t,
      weight: t.weight,
    }));

    const tier = this.random.pickWeighted(weighted);
    const value = this.random.nextInt(tier.minValue, tier.maxValue);

    return {
      affixId: affix.id,
      name: affix.name,
      type: affix.type,
      tier: tier.tier,
      value,
      statId: affix.statId,
    };
  }

  /**
   * Generate item name
   */
  private generateName(
    baseName: string,
    rarity: ItemRarity,
    prefixes: GeneratedAffix[],
    suffixes: GeneratedAffix[]
  ): string {
    if (rarity === "normal") {
      return baseName;
    }

    const prefixName = prefixes[0]?.name ?? "";
    const suffixName = suffixes[0]?.name ?? "";

    if (rarity === "magic") {
      if (prefixName && suffixName) {
        return `${prefixName} ${baseName} ${suffixName}`;
      }
      if (prefixName) return `${prefixName} ${baseName}`;
      if (suffixName) return `${baseName} ${suffixName}`;
      return baseName;
    }

    // Rare items get a random name
    const rareNames = [
      "Grim",
      "Dire",
      "Savage",
      "Vile",
      "Cruel",
      "Ancient",
      "Forsaken",
      "Doomed",
    ];
    const rareSuffixes = [
      "Edge",
      "Bane",
      "Heart",
      "Soul",
      "Mark",
      "Scar",
      "Fate",
      "Doom",
    ];

    return `${this.random.pick(rareNames)} ${this.random.pick(rareSuffixes)}`;
  }

  /**
   * Calculate base stats for an item
   */
  private calculateBaseStats(
    base: ItemBaseData,
    itemLevel: number,
    quality: number
  ): Record<string, number> {
    const stats: Record<string, number> = {};

    // Apply scaling curves if available
    if (base.baseStatsScaling) {
      // Simplified - in real system this uses curves
      const scaling = base.baseStatsScaling as Record<string, unknown>;

      if (scaling.weapon) {
        const weapon = scaling.weapon as Record<string, unknown>;
        if (weapon.damageCurve) {
          stats.physicalDamageMin = Math.floor(10 + itemLevel * 0.5);
          stats.physicalDamageMax = Math.floor(20 + itemLevel * 1.0);
        }
        if (weapon.critChance) {
          stats.critChance = 0.05;
        }
      }

      if (scaling.defenses) {
        const def = scaling.defenses as Record<string, unknown>;
        if (def.armor) {
          stats.armor = Math.floor(50 + itemLevel * 2);
        }
        if (def.evasion) {
          stats.evasion = Math.floor(40 + itemLevel * 1.8);
        }
        if (def.threshold) {
          stats.threshold = Math.floor(30 + itemLevel * 1.5);
        }
      }
    }

    // Apply quality bonus
    if (quality > 0) {
      for (const key of Object.keys(stats)) {
        stats[key] = Math.floor(stats[key] * (1 + quality / 100));
      }
    }

    return stats;
  }

  /**
   * Calculate implicit mod value
   */
  private calculateImplicitValue(
    implicit: NonNullable<ItemBaseData["implicit"]>,
    itemLevel: number
  ): number {
    // Simplified - in real system this uses curves
    return Math.floor(10 + itemLevel * 0.3);
  }
}

export default GearGenerator;
