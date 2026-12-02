import { describe, expect, it } from 'vitest';
import { buildTree, flattenTree, parseClock, subtreeIds, type Collection } from './collections';

const c = (id: string, parentId: string | null, position: number): Collection => ({
  id, parentId, name: id, description: null, icon: null, depth: 0, position, archived: false, entryCount: 0, totalCount: 0, createdAt: '2026-12-02T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z',
});

describe('collection tree helpers', () => {
  const list = [c('b', null, 1), c('a', null, 0), c('a2', 'a', 1), c('a1', 'a', 0), c('a1x', 'a1', 0)];
  it('nests and orders siblings', () => {
    const tree = buildTree(list);
    expect(tree.map((n) => n.id)).toEqual(['a', 'b']);
    expect(tree[0]!.children.map((n) => n.id)).toEqual(['a1', 'a2']);
    expect(flattenTree(tree).map((x) => x.trail.join('/'))).toEqual(['a', 'a/a1', 'a/a1/a1x', 'a/a2', 'b']);
  });
  it('finds a subtree', () => {
    expect([...subtreeIds(list, 'a1')].sort()).toEqual(['a1', 'a1x']);
  });
  it('parses mm:ss', () => {
    expect(parseClock('12:34')).toBe(754);
    expect(parseClock('0:05')).toBe(5);
    expect(parseClock('12:60')).toBeNull();
    expect(parseClock('abc')).toBeNull();
  });
});
