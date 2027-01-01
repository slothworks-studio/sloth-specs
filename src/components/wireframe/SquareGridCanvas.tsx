import React, { useEffect, useRef, useState } from 'react';
import type { GridDensity, GridRect } from '../../model/types';
import { clampRect, GRID_DIMS } from '../../model/grid';

export interface GridCanvasItem extends GridRect {
  id: string;
}

interface SquareGridCanvasProps<T extends GridCanvasItem> {
  density: GridDensity;
  items: T[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onUpdateRect: (id: string, rect: GridRect) => void;
  onCreateRect: (rect: GridRect) => void;
  onDeleteSelected?: () => void;
  renderItem: (item: T, isSelected: boolean, cellSize: number) => React.ReactNode;
  ariaLabel?: string;
}

type DragState =
  | { kind: 'draw'; startCol: number; startRow: number; currentCol: number; currentRow: number }
  | {
      kind: 'move';
      id: string;
      startCol: number;
      startRow: number;
      orig: GridRect;
      preview: GridRect;
    }
  | {
      kind: 'resize';
      id: string;
      edge: 'se' | 'e' | 's';
      startCol: number;
      startRow: number;
      orig: GridRect;
      preview: GridRect;
    };

export function SquareGridCanvas<T extends GridCanvasItem>({
  density,
  items,
  selectedId,
  onSelect,
  onUpdateRect,
  onCreateRect,
  onDeleteSelected,
  renderItem,
  ariaLabel = 'Equal-square wireframe grid',
}: SquareGridCanvasProps<T>) {
  const { cols, rows } = GRID_DIMS[density];
  const outerRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [cellSize, setCellSize] = useState(36);
  const [drag, setDrag] = useState<DragState | null>(null);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const compute = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(200, rect.width - 16);
      const availH = Math.max(180, Math.min(620, Math.max(320, window.innerHeight - 280)));
      const size = Math.max(16, Math.floor(Math.min(availW / cols, availH / rows)));
      setCellSize(size);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    window.addEventListener('resize', compute);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', compute);
    };
  }, [cols, rows]);

  const pointToCell = (clientX: number, clientY: number): { col: number; row: number } => {
    const el = gridRef.current;
    if (!el) return { col: 0, row: 0 };
    const rect = el.getBoundingClientRect();
    const col = Math.max(0, Math.min(cols - 1, Math.floor((clientX - rect.left) / cellSize)));
    const row = Math.max(0, Math.min(rows - 1, Math.floor((clientY - rect.top) / cellSize)));
    return { col, row };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Only start drawing if pointer pressed directly on grid background
    if (e.target !== e.currentTarget) return;
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { col, row } = pointToCell(e.clientX, e.clientY);
    onSelect(null);
    setDrag({ kind: 'draw', startCol: col, startRow: row, currentCol: col, currentRow: row });
  };

  const handleItemPointerDown = (e: React.PointerEvent<HTMLDivElement>, item: T) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    gridRef.current?.focus();
    gridRef.current?.setPointerCapture(e.pointerId);
    onSelect(item.id);
    const { col, row } = pointToCell(e.clientX, e.clientY);
    setDrag({
      kind: 'move',
      id: item.id,
      startCol: col,
      startRow: row,
      orig: { x: item.x, y: item.y, w: item.w, h: item.h },
      preview: { x: item.x, y: item.y, w: item.w, h: item.h },
    });
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    item: T,
    edge: 'se' | 'e' | 's',
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    gridRef.current?.focus();
    gridRef.current?.setPointerCapture(e.pointerId);
    onSelect(item.id);
    const { col, row } = pointToCell(e.clientX, e.clientY);
    setDrag({
      kind: 'resize',
      id: item.id,
      edge,
      startCol: col,
      startRow: row,
      orig: { x: item.x, y: item.y, w: item.w, h: item.h },
      preview: { x: item.x, y: item.y, w: item.w, h: item.h },
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const { col, row } = pointToCell(e.clientX, e.clientY);
    if (drag.kind === 'draw') {
      setDrag({ ...drag, currentCol: col, currentRow: row });
    } else if (drag.kind === 'move') {
      const dx = col - drag.startCol;
      const dy = row - drag.startRow;
      setDrag({
        ...drag,
        preview: clampRect(
          { x: drag.orig.x + dx, y: drag.orig.y + dy, w: drag.orig.w, h: drag.orig.h },
          density,
        ),
      });
    } else if (drag.kind === 'resize') {
      const dx = col - drag.startCol;
      const dy = row - drag.startRow;
      const nextW = drag.edge === 's' ? drag.orig.w : Math.max(1, drag.orig.w + dx);
      const nextH = drag.edge === 'e' ? drag.orig.h : Math.max(1, drag.orig.h + dy);
      setDrag({
        ...drag,
        preview: clampRect(
          { x: drag.orig.x, y: drag.orig.y, w: nextW, h: nextH },
          density,
        ),
      });
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (drag.kind === 'draw') {
      const x1 = Math.min(drag.startCol, drag.currentCol);
      const y1 = Math.min(drag.startRow, drag.currentRow);
      const x2 = Math.max(drag.startCol, drag.currentCol);
      const y2 = Math.max(drag.startRow, drag.currentRow);
      const isTap = x1 === x2 && y1 === y2;
      const rect = isTap
        ? clampRect({ x: x1, y: y1, w: Math.min(3, cols - x1), h: Math.min(2, rows - y1) }, density)
        : clampRect({ x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 }, density);
      onCreateRect(rect);
    } else {
      const changed =
        drag.preview.x !== drag.orig.x ||
        drag.preview.y !== drag.orig.y ||
        drag.preview.w !== drag.orig.w ||
        drag.preview.h !== drag.orig.h;
      if (changed) {
        onUpdateRect(drag.id, drag.preview);
      }
    }
    setDrag(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!selectedId) return;
    if (e.key === 'Escape') {
      onSelect(null);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (onDeleteSelected) {
        e.preventDefault();
        onDeleteSelected();
      }
      return;
    }
    const item = items.find((i) => i.id === selectedId);
    if (!item) return;

    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -1;
    else if (e.key === 'ArrowRight') dx = 1;
    else if (e.key === 'ArrowUp') dy = -1;
    else if (e.key === 'ArrowDown') dy = 1;
    else return;

    e.preventDefault();
    if (e.shiftKey) {
      onUpdateRect(
        item.id,
        clampRect(
          { x: item.x, y: item.y, w: Math.max(1, item.w + dx), h: Math.max(1, item.h + dy) },
          density,
        ),
      );
    } else {
      onUpdateRect(
        item.id,
        clampRect({ x: item.x + dx, y: item.y + dy, w: item.w, h: item.h }, density),
      );
    }
  };

  const drawPreview =
    drag?.kind === 'draw'
      ? {
          x: Math.min(drag.startCol, drag.currentCol),
          y: Math.min(drag.startRow, drag.currentRow),
          w: Math.abs(drag.currentCol - drag.startCol) + 1,
          h: Math.abs(drag.currentRow - drag.startRow) + 1,
        }
      : null;

  const gridWidth = cols * cellSize;
  const gridHeight = rows * cellSize;

  return (
    <div ref={outerRef} className="w-full flex flex-col items-center overflow-x-auto py-1">
      <div
        ref={gridRef}
        role="application"
        tabIndex={0}
        aria-label={ariaLabel}
        data-testid="square-grid-canvas"
        data-density={density}
        data-cols={cols}
        data-rows={rows}
        data-cell-size={cellSize}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={handleKeyDown}
        style={{
          width: `${gridWidth}px`,
          height: `${gridHeight}px`,
          touchAction: 'none',
          userSelect: 'none',
          backgroundImage: `linear-gradient(to right, var(--qs-grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--qs-grid-line) 1px, transparent 1px)`,
          backgroundSize: `${cellSize}px ${cellSize}px`,
        }}
        className="relative rounded-lg border qs-border qs-panel outline-none focus:ring-2 focus:ring-cyan-500/50 cursor-crosshair shrink-0"
      >
        {items.map((item) => {
          const isSelected = selectedId === item.id;
          const activeRect =
            drag && (drag.kind === 'move' || drag.kind === 'resize') && drag.id === item.id
              ? drag.preview
              : item;

          return (
            <div
              key={item.id}
              data-grid-item-id={item.id}
              onPointerDown={(e) => handleItemPointerDown(e, item)}
              style={{
                left: `${activeRect.x * cellSize}px`,
                top: `${activeRect.y * cellSize}px`,
                width: `${activeRect.w * cellSize}px`,
                height: `${activeRect.h * cellSize}px`,
                touchAction: 'none',
              }}
              className={`absolute p-[2px] cursor-grab active:cursor-grabbing ${
                isSelected ? 'z-20' : 'z-10'
              }`}
            >
              <div
                className={`w-full h-full rounded overflow-hidden relative transition-shadow ${
                  isSelected ? 'ring-2 ring-cyan-400 shadow-lg' : 'hover:ring-1 hover:ring-cyan-400/60'
                }`}
              >
                {renderItem(item, isSelected, cellSize)}

                {isSelected && (
                  <>
                    {/* Right edge resize handle */}
                    <div
                      onPointerDown={(e) => handleResizePointerDown(e, item, 'e')}
                      className="absolute top-1/2 -translate-y-1/2 right-0 w-2.5 h-6 cursor-ew-resize bg-cyan-400/80 rounded-l"
                      title="Drag to resize width"
                    />
                    {/* Bottom edge resize handle */}
                    <div
                      onPointerDown={(e) => handleResizePointerDown(e, item, 's')}
                      className="absolute left-1/2 -translate-x-1/2 bottom-0 h-2.5 w-6 cursor-ns-resize bg-cyan-400/80 rounded-t"
                      title="Drag to resize height"
                    />
                    {/* Corner resize handle (generous touch target for S-Pen / finger) */}
                    <div
                      onPointerDown={(e) => handleResizePointerDown(e, item, 'se')}
                      className="absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize flex items-end justify-end p-0.5"
                      title="Drag to resize"
                    >
                      <span className="w-3 h-3 rounded-br bg-cyan-400 border border-slate-900" />
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {drawPreview && (
          <div
            style={{
              left: `${drawPreview.x * cellSize}px`,
              top: `${drawPreview.y * cellSize}px`,
              width: `${drawPreview.w * cellSize}px`,
              height: `${drawPreview.h * cellSize}px`,
            }}
            className="absolute pointer-events-none rounded border-2 border-dashed border-cyan-400 bg-cyan-400/15 z-30 flex items-center justify-center font-mono text-xs text-cyan-300"
          >
            {drawPreview.w}×{drawPreview.h}
          </div>
        )}
      </div>
      <div className="mt-1.5 text-[11px] qs-muted flex flex-wrap justify-center gap-x-3 gap-y-0.5">
        <span>Drag empty grid to draw</span>
        <span>•</span>
        <span>Drag item to move / corner to resize</span>
        <span>•</span>
        <span>Keys: Arrows move, Shift+Arrows resize, Del removes</span>
      </div>
    </div>
  );
}
