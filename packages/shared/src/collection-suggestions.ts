import { z } from 'zod';

/**
 * Collection suggestions for a capture (D-056). The AI (or, without it, the rules below) may
 * point to existing collections and propose ONE new chain of at most three collections
 * (show › season › episode). Nothing is created or applied without the learner, except that
 * the "smart" and "auto" automation levels pre-select confident existing collections.
 */
export const SUGGESTED_EXISTING_MAX = 3;
export const SUGGESTED_CHAIN_MAX = 3;
/** How many collections the AI is shown at most. */
export const SUGGESTION_TREE_MAX = 200;

export interface TreeNode {
  id: string;
  name: string;
  parentId: string | null;
}

export interface CollectionSuggestion {
  existing: { collectionId: string; confidence: number; reason: string }[];
  /** A new chain to create under `parentId` (null = top level), outermost name first. */
  create: { parentId: string | null; names: string[] } | null;
}

const reason = z.string().trim().max(200);
const newName = z.string().trim().min(1).max(80);

/** What the AI must return; anything else is rejected. */
export const collectionSuggestionSchema = z
  .object({
    existing: z.array(z.object({ id: z.string(), confidence: z.number().min(0).max(1), reason }).strict()).max(10),
    create: z.object({ parentId: z.string().nullable(), names: z.array(newName).min(1).max(SUGGESTED_CHAIN_MAX), reason: reason.optional() }).strict().nullable(),
  })
  .strict();

export const applyCollectionSuggestionSchema = z
  .object({
    collectionIds: z.array(z.uuid()).max(SUGGESTED_EXISTING_MAX + 10).default([]),
    /** Also create the suggested new collections and use the innermost one. */
    create: z.boolean().default(false),
  })
  .strict();
export type ApplyCollectionSuggestionInput = z.infer<typeof applyCollectionSuggestionSchema>;

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u2018\u2019'".,:;!?()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Reads "Friends S01E03", "Friends 1x03", "Friends Season 1 Episode 3", "Atomic Habits, Chapter 5"
 * into a base title and the numbers it carries.
 */
export function parseSourceTitle(title: string): { base: string; season?: number; episode?: number; chapter?: number } {
  let t = title.trim().replace(/\s+/g, ' ');
  const out: { base: string; season?: number; episode?: number; chapter?: number } = { base: t };
  const take = (re: RegExp, set: (m: RegExpMatchArray) => void) => {
    const m = t.match(re);
    if (m) {
      set(m);
      t = (t.slice(0, m.index) + t.slice((m.index ?? 0) + m[0].length)).trim();
    }
  };
  take(/\bS(\d{1,2})\s*E(\d{1,3})\b/i, (m) => ((out.season = +m[1]!), (out.episode = +m[2]!)));
  take(/\b(\d{1,2})x(\d{1,3})\b/i, (m) => ((out.season = +m[1]!), (out.episode = +m[2]!)));
  take(/\bseason\s*(\d{1,2})\b/i, (m) => (out.season = +m[1]!));
  take(/\b(?:episode|ep\.?)\s*(\d{1,3})\b/i, (m) => (out.episode = +m[1]!));
  take(/\b(?:chapter|ch\.?)\s*(\d{1,3})\b/i, (m) => (out.chapter = +m[1]!));
  out.base = t.replace(/[\s,\-–—:|·]+$/g, '').replace(/^[\s,\-–—:|·]+/g, '').trim() || title.trim();
  return out;
}

const SEASON = (n: number) => [`season ${n}`, `s${n}`, `s${String(n).padStart(2, '0')}`];
const EPISODE = (n: number) => [`episode ${n}`, `ep ${n}`, `e${n}`, `e${String(n).padStart(2, '0')}`];
const CHAPTER = (n: number) => [`chapter ${n}`, `ch ${n}`];

/** Suggestions from names alone: used without AI, by the mock provider, and as a fallback. */
export function heuristicCollectionSuggestion(tree: readonly TreeNode[], input: { sourceTitle?: string | null; text?: string }): CollectionSuggestion {
  const children = (parentId: string | null) => tree.filter((n) => n.parentId === parentId);
  const findChild = (parentId: string | null, names: string[]) => children(parentId).find((n) => names.includes(fold(n.name)));
  const existing: CollectionSuggestion['existing'] = [];
  let create: CollectionSuggestion['create'] = null;

  if (input.sourceTitle?.trim()) {
    const src = parseSourceTitle(input.sourceTitle);
    const base = fold(src.base);
    const root = tree.find((n) => fold(n.name) === base);
    const steps: { names: string[]; label: string }[] = [];
    if (src.season) steps.push({ names: SEASON(src.season), label: `Season ${src.season}` });
    if (src.episode) steps.push({ names: EPISODE(src.episode), label: `Episode ${src.episode}` });
    if (src.chapter) steps.push({ names: CHAPTER(src.chapter), label: `Chapter ${src.chapter}` });
    if (root) {
      let deepest = root;
      let i = 0;
      for (; i < steps.length; i++) {
        const next = findChild(deepest.id, steps[i]!.names);
        if (!next) break;
        deepest = next;
      }
      existing.push({ collectionId: deepest.id, confidence: i === steps.length ? 0.95 : 0.85, reason: 'Matches the source' });
      if (i < steps.length) create = { parentId: deepest.id, names: steps.slice(i).map((s) => s.label) };
    } else {
      create = { parentId: null, names: [src.base, ...steps.map((s) => s.label)].slice(0, SUGGESTED_CHAIN_MAX) };
    }
  }

  // Collections whose name appears in the text as whole words.
  const text = ` ${fold(input.text ?? '')} `;
  if (text.trim()) {
    for (const n of tree) {
      if (existing.length >= SUGGESTED_EXISTING_MAX) break;
      const name = fold(n.name);
      if (name.length < 3 || existing.some((e) => e.collectionId === n.id)) continue;
      if (text.includes(` ${name} `)) existing.push({ collectionId: n.id, confidence: 0.6, reason: 'Named in the text' });
    }
  }
  return { existing: existing.slice(0, SUGGESTED_EXISTING_MAX), create };
}

/**
 * Keeps only what can be trusted: collections the learner owns (at most three, best first),
 * and one new chain whose parent exists, which does not repeat an existing sibling name and
 * stays within the depth limit.
 */
export function validateCollectionSuggestion(raw: unknown, tree: readonly TreeNode[], maxDepth = 8): CollectionSuggestion | null {
  const parsed = collectionSuggestionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const byId = new Map(tree.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const existing = parsed.data.existing
    .filter((e) => byId.has(e.id) && !seen.has(e.id) && seen.add(e.id))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, SUGGESTED_EXISTING_MAX)
    .map((e) => ({ collectionId: e.id, confidence: e.confidence, reason: e.reason }));

  let create: CollectionSuggestion['create'] = null;
  const c = parsed.data.create;
  if (c) {
    const parentId = c.parentId && byId.has(c.parentId) ? c.parentId : null;
    let depth = 0;
    for (let p = parentId; p; p = byId.get(p)?.parentId ?? null) depth++;
    // Skip names that already exist at the top of the chain (the learner already has them).
    let names = [...c.names];
    let parent = parentId;
    let lastHit: TreeNode | undefined;
    while (names.length) {
      const hit = tree.find((n) => n.parentId === parent && fold(n.name) === fold(names[0]!));
      if (!hit) break;
      lastHit = hit;
      parent = hit.id;
      depth++;
      names = names.slice(1);
    }
    if (lastHit && !existing.some((e) => e.collectionId === lastHit.id)) {
      existing.unshift({ collectionId: lastHit.id, confidence: 0.8, reason: 'Matches the source' });
      existing.splice(SUGGESTED_EXISTING_MAX);
    }
    names = names.slice(0, Math.max(0, maxDepth - depth));
    if (names.length) create = { parentId: parent, names };
  }
  if (!existing.length && !create) return null;
  return { existing, create };
}
