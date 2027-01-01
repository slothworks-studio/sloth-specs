import React, { useCallback, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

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

interface DragState {
  dragId: string;
  fromIndex: number;
  overIndex: number;
}

export function usePointerReorder(
  itemIds: string[],
  onReorder: (fromIndex: number, toIndex: number) => void,
  disabled = false,
) {
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const dragRef = useRef<DragState | null>(null);
  const itemIdsRef = useRef<string[]>(itemIds);
  itemIdsRef.current = itemIds;

  const [dragState, setDragState] = useState<DragState | null>(null);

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

  const computeOverIndex = useCallback((clientY: number, fallbackIndex: number): number => {
    const ids = itemIdsRef.current;
    if (ids.length === 0) return fallbackIndex;
    for (let i = 0; i < ids.length; i += 1) {
      const el = itemRefs.current.get(ids[i]);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (clientY < mid) return i;
    }
    return ids.length - 1;
  }, []);

  const getHandleProps = useCallback(
    (id: string, index: number): DragHandleProps => ({
      id,
      disabled,
      onClick: (e) => {
        e.stopPropagation();
      },
      onPointerDown: (e) => {
        if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
        e.stopPropagation();
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if synthetic pointer cannot be captured
        }
        const initial: DragState = { dragId: id, fromIndex: index, overIndex: index };
        dragRef.current = initial;
        setDragState(initial);
      },
      onPointerMove: (e) => {
        const current = dragRef.current;
        if (!current || current.dragId !== id) return;
        e.stopPropagation();
        const nextOver = computeOverIndex(e.clientY, current.overIndex);
        if (nextOver !== current.overIndex) {
          const updated: DragState = { ...current, overIndex: nextOver };
          dragRef.current = updated;
          setDragState(updated);
        }
      },
      onPointerUp: (e) => {
        const current = dragRef.current;
        if (!current || current.dragId !== id) return;
        e.stopPropagation();
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
        dragRef.current = null;
        setDragState(null);
        if (current.fromIndex !== current.overIndex) {
          onReorder(current.fromIndex, current.overIndex);
        }
      },
      onPointerCancel: (e) => {
        const current = dragRef.current;
        if (!current || current.dragId !== id) return;
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
        dragRef.current = null;
        setDragState(null);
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
    [disabled, computeOverIndex, onReorder],
  );

  const getItemProps = useCallback(
    (id: string, index: number) => {
      const isDragging = dragState?.dragId === id;
      const isDropBefore =
        dragState !== null &&
        dragState.dragId !== id &&
        dragState.overIndex === index &&
        dragState.fromIndex > index;
      const isDropAfter =
        dragState !== null &&
        dragState.dragId !== id &&
        dragState.overIndex === index &&
        dragState.fromIndex < index;

      const indicatorCls = isDragging
        ? 'opacity-55 ring-2 ring-cyan-400/60'
        : isDropBefore
          ? 'shadow-[inset_0_2px_0_0_rgb(34,211,238)]'
          : isDropAfter
            ? 'shadow-[inset_0_-2px_0_0_rgb(34,211,238)]'
            : '';

      return {
        ref: registerItemRef(id),
        className: indicatorCls,
        'data-dragging': isDragging ? 'true' : undefined,
      };
    },
    [dragState, registerItemRef],
  );

  return {
    getHandleProps,
    getItemProps,
    isDragging: dragState !== null,
  };
}
