import React from 'react';
import { Minus, Plus } from 'lucide-react';
import type { GridDensity, GridRect } from '../../model/types';
import { clampRect, GRID_DIMS } from '../../model/grid';

interface GridSteppersProps {
  rect: GridRect;
  density: GridDensity;
  onChange: (next: GridRect) => void;
}

export const GridSteppers: React.FC<GridSteppersProps> = ({ rect, density, onChange }) => {
  const { cols, rows } = GRID_DIMS[density];

  const adjust = (field: keyof GridRect, delta: number) => {
    const next = clampRect({ ...rect, [field]: rect[field] + delta }, density);
    onChange(next);
  };

  const fields: Array<{ key: keyof GridRect; label: string; min: number; max: number }> = [
    { key: 'x', label: 'X', min: 0, max: cols - rect.w },
    { key: 'y', label: 'Y', min: 0, max: rows - rect.h },
    { key: 'w', label: 'W', min: 1, max: cols - rect.x },
    { key: 'h', label: 'H', min: 1, max: rows - rect.y },
  ];

  return (
    <div className="grid grid-cols-2 gap-2">
      {fields.map((f) => (
        <div
          key={f.key}
          className="flex items-center justify-between rounded-lg border qs-border qs-bg px-1.5 py-1 min-h-[38px]"
        >
          <span className="text-[11px] font-mono font-semibold qs-muted px-1">{f.label}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Decrease ${f.label}`}
              disabled={rect[f.key] <= f.min}
              onClick={() => adjust(f.key, -1)}
              className="w-7 h-7 rounded flex items-center justify-center qs-surface-2 hover:bg-cyan-500/20 disabled:opacity-35 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-6 text-center font-mono text-xs font-semibold">{rect[f.key]}</span>
            <button
              type="button"
              aria-label={`Increase ${f.label}`}
              disabled={rect[f.key] >= f.max}
              onClick={() => adjust(f.key, 1)}
              className="w-7 h-7 rounded flex items-center justify-center qs-surface-2 hover:bg-cyan-500/20 disabled:opacity-35 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
