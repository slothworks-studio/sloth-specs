import { describe, expect, it } from 'vitest';
import {
  arrayMove,
  computeOverIndexFromRects,
  computeReorderOffsets,
  type ItemRectBox,
} from '../src/components/common/usePointerReorder';

describe('arrayMove reorder helper', () => {
  it('moves an item forward (down)', () => {
    expect(arrayMove(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('moves an item backward (up)', () => {
    expect(arrayMove(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('returns the same reference for no-op or out-of-bounds indices', () => {
    const items = ['a', 'b', 'c'];
    expect(arrayMove(items, 1, 1)).toBe(items);
    expect(arrayMove(items, -1, 1)).toBe(items);
    expect(arrayMove(items, 0, 5)).toBe(items);
  });

  it('does not mutate the input array', () => {
    const items = ['x', 'y', 'z'];
    const moved = arrayMove(items, 2, 0);
    expect(moved).toEqual(['z', 'x', 'y']);
    expect(items).toEqual(['x', 'y', 'z']);
  });
});

describe('pointer reorder geometry helpers', () => {
  const variableRects: ItemRectBox[] = [
    { top: 0, bottom: 40, height: 40 },
    { top: 50, bottom: 130, height: 80 },
    { top: 140, bottom: 180, height: 40 },
  ];

  it('computes exact offsets when dragging down across variable-height items', () => {
    expect(computeReorderOffsets(variableRects, 0, 0)).toEqual([0, 0, 0]);
    expect(computeReorderOffsets(variableRects, 0, 2)).toEqual([140, -50, -50]);
  });

  it('computes exact offsets when dragging up across variable-height items', () => {
    expect(computeReorderOffsets(variableRects, 2, 0)).toEqual([50, 50, -140]);
    expect(computeReorderOffsets(variableRects, 2, 1)).toEqual([0, 50, -90]);
  });

  it('computes monotone overIndex from initial snapshotted midpoints', () => {
    // Non-dragged midpoints for fromIndex=0: item1=90, item2=160
    expect(computeOverIndexFromRects(variableRects, 0, 20)).toBe(0);
    expect(computeOverIndexFromRects(variableRects, 0, 95)).toBe(1);
    expect(computeOverIndexFromRects(variableRects, 0, 165)).toBe(2);

    // Non-dragged midpoints for fromIndex=2: item0=20, item1=90
    expect(computeOverIndexFromRects(variableRects, 2, 160)).toBe(2);
    expect(computeOverIndexFromRects(variableRects, 2, 85)).toBe(1);
    expect(computeOverIndexFromRects(variableRects, 2, 15)).toBe(0);
  });
});
