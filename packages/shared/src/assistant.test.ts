import { describe, expect, it } from 'vitest';
import { ASSISTANT_PAGES, assistantContextSchema, assistantMessageSchema, validateAssistantPlan } from './assistant.js';

const id = '11111111-1111-4111-8111-111111111111';

describe('assistant tool layer (D-059)', () => {
  it('keeps valid calls, drops unknown tools and bad arguments', () => {
    const plan = validateAssistantPlan({
      reply: 'Here you go.',
      followUp: true,
      calls: [
        { tool: 'search_vocabulary', args: { query: 'put off', limit: 5 } },
        { tool: 'drop_table', args: {} },
        { tool: 'create_entry', args: { term: 'not my cup of tea', category: 'nouns' } },
        { tool: 'add_to_collection', args: { entryIds: [id], collectionId: id, userId: 'x' } },
        { tool: 'open_review', args: { focus: 'overdue' } },
      ],
    })!;
    expect(plan.calls.map((c) => c.tool)).toEqual(['search_vocabulary', 'open_review']);
    expect(plan.rejected.map((r) => r.reason)).toEqual(['unknown tool', 'invalid arguments', 'invalid arguments']);
    expect(plan.followUp).toBe(true);
    expect(plan.calls[0]!.args).toEqual({ query: 'put off', limit: 5 });
  });

  it('fills defaults, caps the number of calls, and rejects empty plans', () => {
    const plan = validateAssistantPlan({ calls: Array.from({ length: 6 }, () => ({ tool: 'learning_summary' })) })!;
    expect(plan.calls).toHaveLength(4);
    expect(plan.reply).toBe('');
    expect(validateAssistantPlan({ reply: '', calls: [] })).toBeNull();
    expect(validateAssistantPlan('hello')).toBeNull();
    expect(validateAssistantPlan({ reply: 'Hi', calls: [{ tool: 'difficult_items', args: {} }] })!.calls[0]!.args).toEqual({ limit: 5 });
  });

  it('validates messages and page context', () => {
    expect(assistantMessageSchema.safeParse({ message: '  ' }).success).toBe(false);
    expect(assistantMessageSchema.safeParse({ message: 'hi', context: { path: '/notebook/abc', entryId: id } }).success).toBe(true);
    expect(assistantContextSchema.safeParse({ path: 'https://evil.example' }).success).toBe(false);
    expect(assistantMessageSchema.safeParse({ message: 'hi', userId: id }).success).toBe(false);
  });

  it('validates the D-060 tools', () => {
    const plan = validateAssistantPlan({
      reply: 'ok',
      calls: [
        { tool: 'review_insights', args: {} },
        { tool: 'make_quiz', args: { count: 50 } },
        { tool: 'move_to_collection', args: { entryIds: [id], fromCollectionId: id, toCollectionId: id } },
        { tool: 'update_entry', args: { entryId: id, fields: {} } },
        { tool: 'update_entry', args: { entryId: id, fields: { notes: 'x' } } },
        { tool: 'update_entry', args: { entryId: id, fields: { meaningFa: 'معنی' } } },
      ],
    })!;
    expect(plan.calls.map((c) => c.tool)).toEqual(['review_insights', 'update_entry']);
    expect(plan.calls[0]!.args).toEqual({ days: 30 });
    expect(plan.rejected).toHaveLength(4);
  });

  it('accepts only known pages, themes and languages for app tools (D-061)', () => {
    const plan = validateAssistantPlan({
      reply: 'ok',
      calls: [
        { tool: 'open_page', args: { page: 'add_entry' } },
        { tool: 'open_page', args: { page: 'https://evil.example' } },
        { tool: 'set_theme', args: { theme: 'neon' } },
        { tool: 'set_language', args: { language: 'fa' } },
      ],
    })!;
    expect(plan.calls.map((c) => c.tool)).toEqual(['open_page', 'set_language']);
    expect(plan.rejected).toHaveLength(2);
    expect(ASSISTANT_PAGES.add_entry).toBe('/notebook/new');
  });
});
