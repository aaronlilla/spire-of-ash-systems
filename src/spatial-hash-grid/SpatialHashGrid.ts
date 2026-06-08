/**
 * Spatial Hash Grid for fast 2D spatial queries
 * Based on the proven approach from EmmittJ/SkillTree_TypeScript
 *
 * Divides 2D space into a grid of cells for O(1) lookups instead of O(n)
 */

export interface SpatialItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface GridCell {
  items: Set<string>;
}

export class SpatialHashGrid {
  private cellSize: number;
  private grid: Map<string, GridCell>;
  private items: Map<string, SpatialItem>;

  constructor(cellSize: number = 500) {
    this.cellSize = cellSize;
    this.grid = new Map();
    this.items = new Map();
  }

  /**
   * Convert world coordinates to grid cell key
   */
  private getCellKey(x: number, y: number): string {
    const cellX = Math.floor(x / this.cellSize);
    const cellY = Math.floor(y / this.cellSize);
    return `${cellX},${cellY}`;
  }

  /**
   * Get all cell keys that an item overlaps
   */
  private getAffectedCells(item: SpatialItem): string[] {
    const keys: string[] = [];

    const minX = item.x - item.width / 2;
    const maxX = item.x + item.width / 2;
    const minY = item.y - item.height / 2;
    const maxY = item.y + item.height / 2;

    const startCellX = Math.floor(minX / this.cellSize);
    const endCellX = Math.floor(maxX / this.cellSize);
    const startCellY = Math.floor(minY / this.cellSize);
    const endCellY = Math.floor(maxY / this.cellSize);

    for (let x = startCellX; x <= endCellX; x++) {
      for (let y = startCellY; y <= endCellY; y++) {
        keys.push(`${x},${y}`);
      }
    }

    return keys;
  }

  /**
   * Add an item to the spatial hash
   */
  add(item: SpatialItem): void {
    // Remove if already exists (handles updates)
    if (this.items.has(item.id)) {
      this.remove(item.id);
    }

    this.items.set(item.id, item);

    const cells = this.getAffectedCells(item);
    for (const cellKey of cells) {
      if (!this.grid.has(cellKey)) {
        this.grid.set(cellKey, { items: new Set() });
      }
      this.grid.get(cellKey)!.items.add(item.id);
    }
  }

  /**
   * Remove an item from the spatial hash
   */
  remove(id: string): void {
    const item = this.items.get(id);
    if (!item) return;

    const cells = this.getAffectedCells(item);
    for (const cellKey of cells) {
      const cell = this.grid.get(cellKey);
      if (cell) {
        cell.items.delete(id);
        if (cell.items.size === 0) {
          this.grid.delete(cellKey);
        }
      }
    }

    this.items.delete(id);
  }

  /**
   * Query items within a rectangular region
   */
  query(x: number, y: number, width: number, height: number): SpatialItem[] {
    const results = new Set<string>();

    const minX = x - width / 2;
    const maxX = x + width / 2;
    const minY = y - height / 2;
    const maxY = y + height / 2;

    const startCellX = Math.floor(minX / this.cellSize);
    const endCellX = Math.floor(maxX / this.cellSize);
    const startCellY = Math.floor(minY / this.cellSize);
    const endCellY = Math.floor(maxY / this.cellSize);

    for (let cx = startCellX; cx <= endCellX; cx++) {
      for (let cy = startCellY; cy <= endCellY; cy++) {
        const cell = this.grid.get(`${cx},${cy}`);
        if (cell) {
          cell.items.forEach(id => results.add(id));
        }
      }
    }

    return Array.from(results).map(id => this.items.get(id)!).filter(Boolean);
  }

  /**
   * Find items at a specific point
   */
  queryPoint(x: number, y: number, radius: number = 20): SpatialItem[] {
    const candidates = this.query(x, y, radius * 2, radius * 2);

    // Filter to items actually within radius
    return candidates.filter(item => {
      const dx = item.x - x;
      const dy = item.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      return dist <= radius + Math.max(item.width, item.height) / 2;
    });
  }

  /**
   * Find the nearest item to a point
   */
  findNearest(x: number, y: number, maxRadius: number = 50): SpatialItem | null {
    const candidates = this.queryPoint(x, y, maxRadius);

    let nearest: SpatialItem | null = null;
    let nearestDist = Infinity;

    for (const item of candidates) {
      const dx = item.x - x;
      const dy = item.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = item;
      }
    }

    return nearest;
  }

  /**
   * Clear all items
   */
  clear(): void {
    this.grid.clear();
    this.items.clear();
  }

  /**
   * Get total number of items
   */
  size(): number {
    return this.items.size;
  }
}
