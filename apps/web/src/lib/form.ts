import type { ZodSchema } from 'zod';

/** Runs a shared zod schema and returns the first message per field. */
export function validate<T>(schema: ZodSchema<T>, values: unknown): { data: T; errors: null } | { data: null; errors: Record<string, string> } {
  const r = schema.safeParse(values);
  if (r.success) return { data: r.data, errors: null };
  const errors: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.join('.');
    if (!errors[key]) errors[key] = issue.message;
  }
  return { data: null, errors };
}
