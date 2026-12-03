import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline } from '@/lib/markdown';

/** Renders an assistant reply's Markdown as React elements (no HTML strings), each block with its own direction. */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2 [&>:first-child]:mt-0">
      {parseMarkdown(text).map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </div>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.t) {
    case 'p':
      return (
        <p dir="auto" className="whitespace-pre-wrap">
          <Inlines nodes={block.c} />
        </p>
      );
    case 'h':
      return (
        <p dir="auto" role="heading" aria-level={block.level + 2} className="mt-3 font-semibold">
          <Inlines nodes={block.c} />
        </p>
      );
    case 'ul':
      return (
        <ul dir="auto" className="list-disc space-y-1 ps-5 marker:text-muted-foreground">
          {block.items.map((it, i) => (
            <li key={i} dir="auto">
              <Inlines nodes={it} />
            </li>
          ))}
        </ul>
      );
    case 'ol':
      return (
        <ol dir="auto" start={block.start} className="list-decimal space-y-1 ps-5 marker:text-muted-foreground">
          {block.items.map((it, i) => (
            <li key={i} dir="auto">
              <Inlines nodes={it} />
            </li>
          ))}
        </ol>
      );
    case 'pre':
      return (
        <pre dir="ltr" className="overflow-x-auto rounded-xl bg-surface-2 p-3 font-mono text-[13px]">
          <code>{block.v}</code>
        </pre>
      );
    case 'quote':
      return (
        <blockquote dir="auto" className="border-s-2 ps-3 text-muted-foreground">
          <Inlines nodes={block.c} />
        </blockquote>
      );
  }
}

function Inlines({ nodes }: { nodes: Inline[] }): ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case 'text':
        return <Fragment key={i}>{n.v}</Fragment>;
      case 'strong':
        return (
          <strong key={i} className="font-semibold">
            <Inlines nodes={n.c} />
          </strong>
        );
      case 'em':
        return (
          <em key={i}>
            <Inlines nodes={n.c} />
          </em>
        );
      case 'code':
        return (
          <code key={i} dir="ltr" className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[0.9em]">
            {n.v}
          </code>
        );
      case 'link':
        return n.href.startsWith('/') ? (
          <Link key={i} href={n.href} className="font-medium underline underline-offset-4">
            <Inlines nodes={n.c} />
          </Link>
        ) : (
          <a key={i} href={n.href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium underline underline-offset-4">
            <Inlines nodes={n.c} />
          </a>
        );
    }
  });
}
