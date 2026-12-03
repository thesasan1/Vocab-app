/**
 * A small Markdown reader for the assistant's replies (D-061): paragraphs, headings, lists, code
 * and inline bold / italic / code / links. It returns a tree, never HTML, so nothing the model
 * writes can run in the page. Anything it does not know stays as plain text.
 */
export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; c: Inline[] };

export type Block =
  | { t: 'p'; c: Inline[] }
  | { t: 'h'; level: 1 | 2 | 3; c: Inline[] }
  | { t: 'ul'; items: Inline[][] }
  | { t: 'ol'; start: number; items: Inline[][] }
  | { t: 'pre'; v: string }
  | { t: 'quote'; c: Inline[] };

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const toInt = (s: string) => Number([...s].map((ch) => (FA_DIGITS.includes(ch) ? String(FA_DIGITS.indexOf(ch)) : ch)).join(''));

/** Only web addresses and the app's own pages may be links. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^\/(?!\/)[\w\-/?=&.%#]*$/.test(h)) return h;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(h)) return h;
  return null;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const flush = () => {
    if (text) out.push({ t: 'text', v: text });
    text = '';
  };
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^`([^`\n]+)`/.exec(rest))) {
      flush();
      out.push({ t: 'code', v: m[1]! });
      i += m[0].length;
    } else if ((m = /^(\*\*|__)(?=\S)([\s\S]*?\S)\1/.exec(rest))) {
      flush();
      out.push({ t: 'strong', c: parseInline(m[2]!) });
      i += m[0].length;
    } else if ((m = /^\*(?=[^\s*])([^*\n]*?[^\s*])\*/.exec(rest)) || (/^_/.test(rest) && !/\w$/.test(src.slice(0, i)) && (m = /^_(?=\S)([^_\n]*?\S)_(?!\w)/.exec(rest)))) {
      flush();
      out.push({ t: 'em', c: parseInline(m[1]!) });
      i += m[0].length;
    } else if ((m = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(rest)) && safeHref(m[2]!)) {
      flush();
      out.push({ t: 'link', href: safeHref(m[2]!)!, c: parseInline(m[1]!) });
      i += m[0].length;
    } else {
      text += src[i];
      i += 1;
    }
  }
  flush();
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (para.length) blocks.push({ t: 'p', c: parseInline(para.join('\n')) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    let m: RegExpExecArray | null;
    if (/^\s*```/.test(line)) {
      endPara();
      const body: string[] = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i]!)) body.push(lines[i]!);
      blocks.push({ t: 'pre', v: body.join('\n') });
    } else if (!line.trim()) {
      endPara();
    } else if ((m = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line))) {
      endPara();
      blocks.push({ t: 'h', level: Math.min(3, m[1]!.length) as 1 | 2 | 3, c: parseInline(m[2]!) });
    } else if (/^\s*([-*+•])\s+/.test(line)) {
      endPara();
      const items: Inline[][] = [];
      while (i < lines.length && (m = /^\s*[-*+•]\s+(.*)$/.exec(lines[i]!))) {
        items.push(parseInline(m[1]!));
        i++;
      }
      i--;
      blocks.push({ t: 'ul', items });
    } else if ((m = /^\s*([0-9۰-۹]{1,3})[.)]\s+/.exec(line))) {
      endPara();
      const start = toInt(m[1]!);
      const items: Inline[][] = [];
      while (i < lines.length && (m = /^\s*[0-9۰-۹]{1,3}[.)]\s+(.*)$/.exec(lines[i]!))) {
        items.push(parseInline(m[1]!));
        i++;
      }
      i--;
      blocks.push({ t: 'ol', start, items });
    } else if ((m = /^\s*>\s?(.*)$/.exec(line))) {
      endPara();
      blocks.push({ t: 'quote', c: parseInline(m[1]!) });
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      endPara();
    } else {
      para.push(line);
    }
  }
  endPara();
  return blocks;
}
