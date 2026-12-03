import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown, safeHref } from './markdown';

describe('assistant Markdown (D-061)', () => {
  it('reads bold, italic, code and links inline', () => {
    expect(parseInline('شما در صفحه **اعلان‌ها (Notifications)** هستید — مسیر: `/notifications`.')).toEqual([
      { t: 'text', v: 'شما در صفحه ' },
      { t: 'strong', c: [{ t: 'text', v: 'اعلان‌ها (Notifications)' }] },
      { t: 'text', v: ' هستید — مسیر: ' },
      { t: 'code', v: '/notifications' },
      { t: 'text', v: '.' },
    ]);
    expect(parseInline('*expressions* and [review](/review)')).toEqual([
      { t: 'em', c: [{ t: 'text', v: 'expressions' }] },
      { t: 'text', v: ' and ' },
      { t: 'link', href: '/review', c: [{ t: 'text', v: 'review' }] },
    ]);
    expect(parseInline('snake_case_word and 2 * 3 * 4')).toEqual([{ t: 'text', v: 'snake_case_word and 2 * 3 * 4' }]);
  });

  it('never makes a link of an unsafe address', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('//evil.example')).toBeNull();
    expect(safeHref('https://example.com/a')).toBe('https://example.com/a');
    expect(parseInline('[x](javascript:alert(1))')[0]).toMatchObject({ t: 'text' });
  });

  it('reads headings, lists, code blocks and paragraphs', () => {
    const blocks = parseMarkdown('### پیشرفت شما\n- **روز پیاپی:** ۱\n- مرور: ۲\n\n۱. اول\n۲. دوم\n\n```\nput sth off\n```\nآخر');
    expect(blocks.map((b) => b.t)).toEqual(['h', 'ul', 'ol', 'pre', 'p']);
    expect(blocks[1]).toMatchObject({ t: 'ul', items: [[{ t: 'strong' }, { t: 'text', v: ' ۱' }], [{ t: 'text', v: 'مرور: ۲' }]] });
    expect(blocks[2]).toMatchObject({ t: 'ol', start: 1 });
    expect(blocks[3]).toEqual({ t: 'pre', v: 'put sth off' });
  });
});
