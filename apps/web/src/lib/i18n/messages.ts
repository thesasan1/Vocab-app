import type { ZodIssue } from 'zod';
import type { Dict } from './en';

/** Turns a zod issue from the shared schemas into a message in the UI language. */
export function issueMessage(issue: Pick<ZodIssue, 'code' | 'message'> & Partial<{ minimum: unknown; maximum: unknown; type: string; validation: unknown }>, t: Dict): string {
  const f = t.errors.field;
  switch (issue.code) {
    case 'invalid_type':
      return f.required;
    case 'invalid_string':
      return issue.validation === 'email' ? f.email : issue.message.startsWith('Tags') ? f.tag : f.invalid;
    case 'too_small':
      if (issue.type === 'string') return Number(issue.minimum) <= 1 ? f.required : f.tooShort(Number(issue.minimum));
      return f.invalid;
    case 'too_big':
      return issue.type === 'string' ? f.tooLong(Number(issue.maximum)) : f.invalid;
    default:
      return serverFieldMessage(issue.message, t);
  }
}

/** Server validation details carry English zod messages; map the common ones, fall back to a generic hint. */
export function serverFieldMessage(message: string, t: Dict): string {
  const f = t.errors.field;
  const m = message.toLowerCase();
  if (m.includes('email')) return f.email;
  if (m.startsWith('tags')) return f.tag;
  if (m === 'required') return f.required;
  const min = /at least (\d+)/.exec(m);
  if (min) return Number(min[1]) <= 1 ? f.required : f.tooShort(Number(min[1]));
  const max = /at most (\d+)/.exec(m);
  if (max) return f.tooLong(Number(max[1]));
  return f.invalid;
}
