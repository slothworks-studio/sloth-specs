import type { GridDensity, GridRect } from './types';

export interface GridDimensions {
  cols: number;
  rows: number;
  label: string;
}

export const GRID_DIMS: Record<GridDensity, GridDimensions> = {
  sm: { cols: 12, rows: 8, label: 'SM (12×8)' },
  md: { cols: 16, rows: 10, label: 'MD (16×10)' },
  lg: { cols: 24, rows: 15, label: 'LG (24×15)' },
};

export const DENSITY_ORDER: GridDensity[] = ['sm', 'md', 'lg'];

export function clampRect(rect: GridRect, density: GridDensity): GridRect {
  const { cols, rows } = GRID_DIMS[density];
  const w = Math.max(1, Math.min(cols, Math.round(rect.w)));
  const h = Math.max(1, Math.min(rows, Math.round(rect.h)));
  const x = Math.max(0, Math.min(cols - w, Math.round(rect.x)));
  const y = Math.max(0, Math.min(rows - h, Math.round(rect.y)));
  return { x, y, w, h };
}

export function clampItemsToDensity<T extends GridRect>(items: T[], density: GridDensity): T[] {
  return items.map((item) => ({
    ...item,
    ...clampRect(item, density),
  }));
}

export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function findOpenSlot(
  items: GridRect[],
  density: GridDensity,
  desiredW: number,
  desiredH: number,
): GridRect {
  const { cols, rows } = GRID_DIMS[density];
  const w = Math.max(1, Math.min(cols, desiredW));
  const h = Math.max(1, Math.min(rows, desiredH));
  for (let y = 0; y <= rows - h; y += 1) {
    for (let x = 0; x <= cols - w; x += 1) {
      const candidate = { x, y, w, h };
      if (!items.some((item) => rectsOverlap(candidate, item))) {
        return candidate;
      }
    }
  }
  return clampRect({ x: 0, y: 0, w, h }, density);
}
