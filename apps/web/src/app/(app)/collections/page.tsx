'use client';

import { ArrowDown, ArrowUp, ChevronRight, FolderTree, Plus } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CollectionFormDialog } from '@/components/collections/collection-form';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { buildTree, type Collection, type TreeNode } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export default function CollectionsPage() {
  const { api } = useAuth();
  const { t } = useI18n();
  const c = t.collections;
  const [list, setList] = useState<Collection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const load = useCallback(() => {
    api.request<Collection[]>(`/collections?archived=${showArchived ? 'include' : 'exclude'}`).then(
      (l) => {
        setList(l);
        setError(null);
      },
      (e) => setError(errorMessage(e, t)),
    );
  }, [api, showArchived, t]);
  useEffect(load, [load]);

  const tree = useMemo(() => (list ? buildTree(list) : []), [list]);

  async function move(siblings: TreeNode[], index: number, delta: -1 | 1) {
    const ids = siblings.map((s) => s.id);
    const j = index + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    try {
      await api.request('/collections/reorder', { method: 'POST', body: { parentId: siblings[0]!.parentId, orderedIds: ids } });
      load();
    } catch (e) {
      setError(errorMessage(e, t));
    }
  }

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={c.title}
        description={c.subtitle}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> {c.new}
          </Button>
        }
      />
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}
      {list && list.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-end gap-4 text-sm">
          <label className="flex items-center gap-2 text-muted-foreground">
            <input type="checkbox" className="switch" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            {c.showArchived}
          </label>
          <Button variant="ghost" size="sm" aria-pressed={reordering} onClick={() => setReordering((r) => !r)}>
            <ArrowUp aria-hidden className="size-4" />
            <ArrowDown aria-hidden className="-ms-2 size-4" /> {c.reorder}
          </Button>
        </div>
      )}
      {!list ? (
        <Card className="space-y-3 p-4">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </Card>
      ) : list.length === 0 ? (
        <Card className="flex flex-col items-center px-6 py-14 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
            <FolderTree className="size-7" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold">{c.emptyTitle}</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{c.emptyBody}</p>
          <Button className="mt-6" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> {c.new}
          </Button>
        </Card>
      ) : (
        <Card className="p-2 sm:p-3">
          <ul aria-label={c.title} data-testid="collection-tree">
            {tree.map((n, i) => (
              <TreeItem key={n.id} node={n} siblings={tree} index={i} open={open} toggle={toggle} reordering={reordering} onMove={move} />
            ))}
          </ul>
        </Card>
      )}
      <CollectionFormDialog
        open={creating}
        all={list ?? []}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false);
          load();
        }}
      />
    </div>
  );
}

function TreeItem({
  node,
  siblings,
  index,
  open,
  toggle,
  reordering,
  onMove,
}: {
  node: TreeNode;
  siblings: TreeNode[];
  index: number;
  open: Set<string>;
  toggle: (id: string) => void;
  reordering: boolean;
  onMove: (siblings: TreeNode[], index: number, delta: -1 | 1) => void;
}) {
  const { t } = useI18n();
  const c = t.collections;
  const expanded = open.has(node.id);
  const hasChildren = node.children.length > 0;
  return (
    <li>
      <div className="flex items-center gap-1 rounded-xl pe-1 hover:bg-surface-2" style={{ paddingInlineStart: `${node.depth * 1.25}rem` }}>
        {hasChildren ? (
          <button type="button" onClick={() => toggle(node.id)} aria-expanded={expanded} aria-label={expanded ? c.collapse(node.name) : c.expand(node.name)} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:text-foreground">
            <ChevronRight className={cn('size-4 transition-transform rtl:-scale-x-100', expanded && 'rotate-90 rtl:-rotate-90')} aria-hidden />
          </button>
        ) : (
          <span className="size-9 shrink-0" aria-hidden />
        )}
        <Link href={`/collections/${node.id}`} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-2.5">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-base text-accent-soft-foreground">
            {node.icon ?? <FolderTree className="size-4" />}
          </span>
          <span dir="auto" className="truncate font-medium">
            {node.name}
          </span>
          {node.archived && <Badge tone="muted">{c.archived}</Badge>}
          <span className="ms-auto shrink-0 text-sm text-muted-foreground">{c.words(node.totalCount)}</span>
        </Link>
        {reordering && (
          <span className="flex shrink-0">
            <Button variant="ghost" size="icon" className="size-9" disabled={index === 0} aria-label={c.moveUp(node.name)} onClick={() => onMove(siblings, index, -1)}>
              <ArrowUp className="size-4" aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" className="size-9" disabled={index === siblings.length - 1} aria-label={c.moveDown(node.name)} onClick={() => onMove(siblings, index, 1)}>
              <ArrowDown className="size-4" aria-hidden />
            </Button>
          </span>
        )}
      </div>
      {hasChildren && expanded && (
        <ul>
          {node.children.map((ch, i) => (
            <TreeItem key={ch.id} node={ch} siblings={node.children} index={i} open={open} toggle={toggle} reordering={reordering} onMove={onMove} />
          ))}
        </ul>
      )}
    </li>
  );
}

