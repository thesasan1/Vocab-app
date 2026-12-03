/**
 * Field provenance (D-053): where each field's current value came from.
 * - `ai`: proposed by the AI and kept unchanged
 * - `ai_edited`: proposed by the AI, then changed by the learner
 * - `user`: written by the learner
 * A field with no entry is the learner's own (entries saved before provenance existed).
 */
export const FIELD_SOURCES = ['user', 'ai', 'ai_edited'] as const;
export type FieldSource = (typeof FIELD_SOURCES)[number];
export type FieldSources = Record<string, FieldSource>;

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

function norm(v: unknown): unknown {
  if (typeof v === 'string') return v.trim();
  if (Array.isArray(v)) return v.map(norm).filter((x) => x !== '');
  return v ?? null;
}
export function isEmptyValue(v: unknown): boolean {
  const n = norm(v);
  return n === null || n === '' || (Array.isArray(n) && n.length === 0);
}
export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** Sources for a brand-new set of fields. */
export function sourcesOnCreate(data: Record<string, unknown>, aiValues: Record<string, unknown> = {}): FieldSources {
  const out: FieldSources = {};
  for (const [k, v] of Object.entries(data)) {
    if (isEmptyValue(v)) continue;
    const ai = aiValues[k];
    out[k] = ai === undefined || isEmptyValue(ai) ? 'user' : sameValue(ai, v) ? 'ai' : 'ai_edited';
  }
  return out;
}

/**
 * Sources after an edit, and which fields changed. An unchanged field keeps its source;
 * a field the AI just filled (its value equals the AI proposal) is `ai`; any other change
 * to an AI field makes it `ai_edited`, and to anything else `user`.
 */
export function sourcesOnUpdate(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  prevSources: FieldSources = {},
  aiValues: Record<string, unknown> = {},
): { sources: FieldSources; changes: FieldChange[] } {
  const sources: FieldSources = {};
  const changes: FieldChange[] = [];
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    const before = prev[k];
    const after = next[k];
    if (sameValue(before, after)) {
      if (!isEmptyValue(after) && prevSources[k]) sources[k] = prevSources[k]!;
      continue;
    }
    changes.push({ field: k, from: isEmptyValue(before) ? null : before, to: isEmptyValue(after) ? null : after });
    if (isEmptyValue(after)) continue;
    const ai = aiValues[k];
    if (ai !== undefined && sameValue(ai, after)) sources[k] = 'ai';
    else if (prevSources[k] === 'ai' || prevSources[k] === 'ai_edited') sources[k] = 'ai_edited';
    else sources[k] = 'user';
  }
  return { sources, changes };
}

/** Reads a stored sources object, dropping anything unexpected. */
export function parseFieldSources(v: unknown): FieldSources {
  const out: FieldSources = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, s] of Object.entries(v)) if ((FIELD_SOURCES as readonly string[]).includes(s as string)) out[k] = s as FieldSource;
  }
  return out;
}
