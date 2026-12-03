import type { CategorySlug } from '@vocab/shared';

export interface CaptureDto {
  id: string;
  status: 'processing' | 'ready' | 'failed' | 'cancelled';
  kind: string;
  file: { name: string; format: string; size: number } | null;
  progress: { done: number; total: number };
  sourceTitle: string | null;
  collectionId: string | null;
  itemCount: number;
  autoSaved: number;
  manual: boolean;
  error: string | null;
  collectionSuggestion: CollectionSuggestionDto | null;
  createdAt: string;
}

/** Where a capture could be filed (D-056). */
export interface CollectionSuggestionDto {
  existing: { id: string; trail: string[]; confidence: number; reason: string }[];
  create: { parentId: string | null; parentTrail: string[]; names: string[] } | null;
  preselected: string[];
  applied: boolean;
}

export interface InboxItemDto {
  id: string;
  captureId: string | null;
  status: 'pending' | 'approved' | 'rejected';
  category: CategorySlug | null;
  term: string;
  data: Record<string, unknown>;
  sentence: string | null;
  lowConfidence: boolean;
  confident: boolean;
  source: 'capture' | 'quick_add';
  autoApproved: boolean;
  userEdited: boolean;
  collectionIds: string[];
  sourceTitle: string | null;
  duplicateOf: { id: string; term: string } | null;
  entryId: string | null;
}

/** The one field the inbox shows and edits for each category. */
export function meaningField(category: CategorySlug | null): 'meaningFa' | 'correctSentence' | null {
  if (category === 'common_mistakes') return 'correctSentence';
  return category ? 'meaningFa' : null;
}

/** Items "Approve all" can take without a decision: a category is set and the term isn't in the notebook yet. */
export function readyToApprove(items: readonly InboxItemDto[], onlyConfident = false): string[] {
  return items.filter((i) => i.status === 'pending' && i.category && !i.duplicateOf && (!onlyConfident || i.confident)).map((i) => i.id);
}

export type AutomationLevel = 'assisted' | 'smart' | 'auto';
