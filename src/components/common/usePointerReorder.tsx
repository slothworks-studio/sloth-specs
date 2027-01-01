import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

export interface ItemRectBox {
  top: number;
  bottom: number;
  height: number;
}

export function arrayMove<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Computes exact per-item vertical pixel translations so siblings smoothly swap
 * around the dragged item's dashed placeholder across arbitrary variable heights and gaps.
 */
export function computeReorderOffsets(
  rects: ReadonlyArray<ItemRectBox>,
  fromIndex: number,
  overIndex: number,
): number[] {
  const offsets = rects.map(() => 0);
  if (
    fromIndex === overIndex ||
    fromIndex < 0 ||
    overIndex < 0 ||
    fromIndex >= rects.length ||
    overIndex >= rects.length
  ) {
    return offsets;
  }

  if (overIndex > fromIndex) {
    const dragStep = rects[fromIndex + 1].top - rects[fromIndex].top;
    for (let i = fromIndex + 1; i <= overIndex; i += 1) {
      offsets[i] = -dragStep;
    }
    offsets[fromIndex] = rects[overIndex].bottom - rects[fromIndex].bottom;
  } else {
    const dragStep = rects[fromIndex].bottom - rects[fromIndex - 1].bottom;
    for (let i = overIndex; i < fromIndex; i += 1) {
      offsets[i] = dragStep;
    }
    offsets[fromIndex] = rects[overIndex].top - rects[fromIndex].top;
  }

  return offsets;
}

/**
 * Counts how many non-dragged items have their initial vertical midpoint above
 * the floating ghost center. Strictly monotone on snapshotted rects (zero jitter).
 */
export function computeOverIndexFromRects(
  rects: ReadonlyArray<ItemRectBox>,
  fromIndex: number,
  ghostCenterY: number,
): number {
  let count = 0;
  for (let i = 0; i < rects.length; i += 1) {
    if (i === fromIndex) continue;
    const midY = (rects[i].top + rects[i].bottom) / 2;
    if (midY < ghostCenterY) count += 1;
  }
  return count;
}

export interface DragHandleProps {
  id: string;
  disabled?: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

export const DragHandle: React.FC<DragHandleProps> = ({
  id,
  disabled = false,
  className = '',
  ...rest
}) => (
  <button
    type="button"
    data-drag-handle={id}
    aria-label="Drag to reorder"
    title={disabled ? 'Clear filter/grouping to reorder' : 'Drag to reorder (or use Arrow Up/Down)'}
    disabled={disabled}
    style={{ touchAction: 'none' }}
    className={`inline-flex items-center justify-center p-1 rounded qs-muted transition-colors shrink-0 ${
      disabled
        ? 'opacity-30 cursor-not-allowed'
        : 'cursor-grab active:cursor-grabbing hover:text-cyan-400 hover:bg-slate-500/15'
    } ${className}`}
    {...rest}
  >
    <GripVertical className="w-3.5 h-3.5" />
  </button>
);

interface DragSession {
  dragId: string;
  fromIndex: number;
  overIndex: number;
  startX: number;
  startY: number;
  initialLeft: number;
  initialTop: number;
  draggedHeight: number;
  rects: ItemRectBox[];
  grabOffsetY: number;
  ghostEl: HTMLDivElement | null;
}

interface DragViewState {
  dragId: string;
  fromIndex: number;
  overIndex: number;
  offsets: number[];
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function createGhostElement(sourceEl: HTMLElement, rect: DOMRect): HTMLDivElement {
  const ghost = document.createElement('div');
  ghost.setAttribute('data-drag-ghost', 'true');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.position = 'fixed';
  ghost.style.top = '0px';
  ghost.style.left = '0px';
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  ghost.style.margin = '0';
  ghost.style.pointerEvents = 'none';
  ghost.style.zIndex = '90';
  ghost.style.opacity = '0.94';
  ghost.style.willChange = 'transform';
  ghost.style.borderRadius = sourceEl.tagName === 'TR' ? '0.5rem' : getComputedStyle(sourceEl).borderRadius || '0.5rem';
  ghost.style.boxShadow = '0 18px 40px rgba(0, 0, 0, 0.36), 0 0 0 1.5px rgba(34, 211, 238, 0.75)';
  ghost.style.overflow = 'hidden';
  ghost.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0) scale(1.015)`;

  if (sourceEl.tagName === 'TR') {
    const table = document.createElement('table');
    table.className = 'w-full border-collapse qs-panel';
    table.style.width = `${rect.width}px`;
    table.style.tableLayout = 'fixed';
    const tbody = document.createElement('tbody');
    const rowClone = sourceEl.cloneNode(true) as HTMLTableRowElement;
    rowClone.style.transform = 'none';
    rowClone.style.transition = 'none';
    rowClone.style.opacity = '1';
    const origCells = sourceEl.querySelectorAll(':scope > td, :scope > th');
    const cloneCells = rowClone.querySelectorAll(':scope > td, :scope > th');
    origCells.forEach((cell, idx) => {
      const target = cloneCells[idx] as HTMLElement | undefined;
      if (target) {
        const cellRect = cell.getBoundingClientRect();
        target.style.width = `${cellRect.width}px`;
        target.style.boxSizing = 'border-box';
      }
    });
    tbody.appendChild(rowClone);
    table.appendChild(tbody);
    ghost.appendChild(table);
  } else {
    const clone = sourceEl.cloneNode(true) as HTMLElement;
    clone.style.margin = '0';
    clone.style.width = '100%';
    clone.style.height = '100%';
    clone.style.transform = 'none';
    clone.style.transition = 'none';
    clone.style.opacity = '1';
    const computedBg = getComputedStyle(sourceEl).backgroundColor;
    if (!computedBg || computedBg === 'rgba(0, 0, 0, 0)' || computedBg === 'transparent') {
      clone.style.backgroundColor = 'var(--qs-surface)';
    }
    ghost.appendChild(clone);
  }

  document.body.appendChild(ghost);
  return ghost;
}

export function usePointerReorder(
  itemIds: string[],
  onReorder: (fromIndex: number, toIndex: number) => void,
  disabled = false,
) {
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const sessionRef = useRef<DragSession | null>(null);
  const itemIdsRef = useRef<string[]>(itemIds);
  itemIdsRef.current = itemIds;

  const [dragView, setDragView] = useState<DragViewState | null>(null);

  const removeGhost = useCallback(() => {
    const ghost = sessionRef.current?.ghostEl;
    if (ghost && ghost.parentNode) {
      ghost.parentNode.removeChild(ghost);
    }
  }, []);

  useEffect(() => {
    return () => {
      removeGhost();
      sessionRef.current = null;
    };
  }, [removeGhost]);

  const registerItemRef = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) {
        itemRefs.current.set(id, el);
      } else {
        itemRefs.current.delete(id);
      }
    },
    [],
  );

  const getHandleProps = useCallback(
    (id: string, index: number): DragHandleProps => ({
      id,
      disabled,
      onClick: (e) => {
        e.stopPropagation();
      },
      onPointerDown: (e) => {
        if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
        const ids = itemIdsRef.current;
        const sourceEl = itemRefs.current.get(id);
        if (!sourceEl || ids.length < 2) return;

        e.stopPropagation();
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events may not support capture
        }

        const rects: ItemRectBox[] = ids.map((itemId) => {
          const el = itemRefs.current.get(itemId);
          if (!el) return { top: 0, bottom: 0, height: 0 };
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, height: r.height };
        });

        const draggedRect = sourceEl.getBoundingClientRect();
        const ghostEl = typeof document !== 'undefined' ? createGhostElement(sourceEl, draggedRect) : null;

        sessionRef.current = {
          dragId: id,
          fromIndex: index,
          overIndex: index,
          startX: e.clientX,
          startY: e.clientY,
          initialLeft: draggedRect.left,
          initialTop: draggedRect.top,
          draggedHeight: draggedRect.height,
          rects,
          grabOffsetY: e.clientY - draggedRect.top,
          ghostEl,
        };

        setDragView({
          dragId: id,
          fromIndex: index,
          overIndex: index,
          offsets: rects.map(() => 0),
        });
      },
      onPointerMove: (e) => {
        const session = sessionRef.current;
        if (!session || session.dragId !== id) return;
        e.stopPropagation();

        const deltaX = (e.clientX - session.startX) * 0.15;
        const ghostTop = e.clientY - session.grabOffsetY;
        if (session.ghostEl) {
          session.ghostEl.style.transform = `translate3d(${session.initialLeft + deltaX}px, ${ghostTop}px, 0) scale(1.015)`;
        }

        const ghostCenterY = ghostTop + session.draggedHeight / 2;
        const nextOver = computeOverIndexFromRects(session.rects, session.fromIndex, ghostCenterY);
        if (nextOver !== session.overIndex) {
          session.overIndex = nextOver;
          const offsets = computeReorderOffsets(session.rects, session.fromIndex, nextOver);
          setDragView({
            dragId: session.dragId,
            fromIndex: session.fromIndex,
            overIndex: nextOver,
            offsets,
          });
        }
      },
      onPointerUp: (e) => {
        const session = sessionRef.current;
        if (!session || session.dragId !== id) return;
        e.stopPropagation();
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
        const { fromIndex, overIndex } = session;
        removeGhost();
        sessionRef.current = null;
        setDragView(null);
        if (fromIndex !== overIndex) {
          onReorder(fromIndex, overIndex);
        }
      },
      onPointerCancel: (e) => {
        const session = sessionRef.current;
        if (!session || session.dragId !== id) return;
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
        removeGhost();
        sessionRef.current = null;
        setDragView(null);
      },
      onKeyDown: (e) => {
        if (disabled) return;
        if (e.key === 'ArrowUp' && index > 0) {
          e.preventDefault();
          e.stopPropagation();
          onReorder(index, index - 1);
        } else if (e.key === 'ArrowDown' && index < itemIdsRef.current.length - 1) {
          e.preventDefault();
          e.stopPropagation();
          onReorder(index, index + 1);
        }
      },
    }),
    [disabled, removeGhost, onReorder],
  );

  const getItemProps = useCallback(
    (id: string, index: number) => {
      const activeDrag = dragView !== null;
      const isDragging = dragView?.dragId === id;
      const offsetY = activeDrag ? (dragView.offsets[index] ?? 0) : 0;
      const reduceMotion = prefersReducedMotion();

      const style: React.CSSProperties | undefined = activeDrag
        ? {
            transform: `translate3d(0, ${offsetY}px, 0)`,
            transition: reduceMotion ? 'none' : 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)',
            position: 'relative',
            zIndex: isDragging ? 0 : 1,
          }
        : undefined;

      const className = isDragging
        ? 'opacity-35 !border-dashed !border-cyan-400/80 bg-cyan-500/10'
        : '';

      return {
        ref: registerItemRef(id),
        className,
        style,
        'data-dragging': isDragging ? 'true' : undefined,
      };
    },
    [dragView, registerItemRef],
  );

  return {
    getHandleProps,
    getItemProps,
    isDragging: dragView !== null,
  };
}
