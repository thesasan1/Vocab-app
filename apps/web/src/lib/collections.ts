import type { CollectionDto, OccurrenceLocator } from '@vocab/shared';

export type Collection = CollectionDto;

export interface CollectionDetail extends CollectionDto {
  breadcrumbs: { id: string; name: string }[];
  children: CollectionDto[];
  stats: { byCategory: Record<string, number>; byStatus: Record<string, number> };
}

export interface EntryCollection {
  id: string;
  name: string;
  icon: string | null;
  archived: boolean;
  trail: string[];
}

export interface Occurrence {
  id: string;
  sentence: string | null;
  context: string | null;
  locator: OccurrenceLocator;
  url: string | null;
  capturedAt: string;
  source: { id: string; kind: string; title: string; url: string | null } | null;
  collection: { id: string; name: string } | null;
}

export interface TreeNode extends Collection {
  children: TreeNode[];
}

/** Nests a flat list (as the API returns it) into a tree, siblings in position order. Orphans become roots. */
export function buildTree(list: readonly Collection[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>(list.map((c) => [c.id, { ...c, children: [] }]));
  const roots: TreeNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  const sort = (arr: TreeNode[]) => {
    arr.sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
    arr.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

/** Depth-first order with each node's trail of names, for pickers. */
export function flattenTree(roots: readonly TreeNode[], trail: string[] = []): { node: TreeNode; trail: string[] }[] {
  return roots.flatMap((n) => [{ node: n, trail: [...trail, n.name] }, ...flattenTree(n.children, [...trail, n.name])]);
}

/** Ids of a node and everything under it (a collection can't move into these). */
export function subtreeIds(list: readonly Collection[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of list) if (c.parentId && out.has(c.parentId) && !out.has(c.id)) (out.add(c.id), (grew = true));
  }
  return out;
}

/** "12:34" → 754 seconds; null when it isn't minutes:seconds. */
export function parseClock(v: string): number | null {
  const m = /^(\d{1,4}):([0-5]\d)$/.exec(v.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
