import type { output, ZodType } from 'zod';
import type { Dict } from './i18n/en';
import { issueMessage } from './i18n/messages';

/** Runs a shared zod schema and returns the first message per field, in the UI language. */
export function validate<S extends ZodType>(schema: S, values: unknown, t: Dict): { data: output<S>; errors: null } | { data: null; errors: Record<string, string> } {
  const r = schema.safeParse(values);
  if (r.success) return { data: r.data, errors: null };
  const errors: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.join('.');
    if (!errors[key]) errors[key] = issueMessage(issue as Parameters<typeof issueMessage>[0], t);
  }
  return { data: null, errors };
}
