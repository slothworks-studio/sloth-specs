import { describe, expect, it } from 'vitest';
import { arrayMove } from '../src/components/common/usePointerReorder';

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
