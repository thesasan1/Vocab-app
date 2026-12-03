import type { AssistantCard, AssistantContext } from '@vocab/shared';

/** A proposed change as the API returns it: the card plus its current state (D-059). */
export type ActionCard = Extract<AssistantCard, { type: 'action' }> & { status: 'proposed' | 'executed' | 'cancelled' | 'failed'; result: Record<string, unknown> | null; error: string | null };
export type Card = Exclude<AssistantCard, { type: 'action' }> | ActionCard;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  cards: Card[];
}

export interface SendResponse {
  conversation: { id: string; title: string };
  mock: boolean;
  messages: ChatMessage[];
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** What the learner is looking at, from the URL: an entry or a collection page. */
export function contextFromPath(pathname: string): AssistantContext {
  const entry = new RegExp(`^/notebook/(${UUID})(?:/|$)`, 'i').exec(pathname)?.[1];
  const collection = new RegExp(`^/collections/(${UUID})(?:/|$)`, 'i').exec(pathname)?.[1];
  return { path: pathname.replace(/[^\w\-/]/g, '').slice(0, 200) || '/', ...(entry ? { entryId: entry } : {}), ...(collection ? { collectionId: collection } : {}) };
}

/** The page a link card opens (review or practice for a scope). */
export function linkHref(card: Extract<Card, { type: 'link' }>): string {
  const q = new URLSearchParams();
  if (card.collectionId) q.set('collection', card.collectionId);
  if (card.category) q.set('category', card.category);
  if (card.focus && card.focus !== 'all') q.set('focus', card.focus);
  const qs = q.toString();
  return `/${card.kind}${qs ? `?${qs}` : ''}`;
}
