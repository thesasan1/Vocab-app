import { z } from 'zod';

/**
 * File import (D-057): text-based files become a capture. The file is read on the server,
 * turned into plain text here, and long text is read in parts so each AI request stays small.
 */
export const TEXT_IMPORT_FORMATS = ['txt', 'md', 'srt', 'vtt', 'csv'] as const;
/** Binary documents, read in an isolated worker on the server (D-058). */
export const DOCUMENT_IMPORT_FORMATS = ['pdf', 'docx', 'xlsx'] as const;
export const IMPORT_FORMATS = [...TEXT_IMPORT_FORMATS, ...DOCUMENT_IMPORT_FORMATS] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];
export type TextImportFormat = (typeof TEXT_IMPORT_FORMATS)[number];
export type DocumentImportFormat = (typeof DOCUMENT_IMPORT_FORMATS)[number];
export function isDocumentFormat(f: ImportFormat): f is DocumentImportFormat {
  return (DOCUMENT_IMPORT_FORMATS as readonly string[]).includes(f);
}
/** Accepted on the file picker. */
export const IMPORT_ACCEPT =
  '.txt,.md,.srt,.vtt,.csv,.pdf,.docx,.xlsx,text/plain,text/markdown,text/csv,text/vtt,application/x-subrip,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Text files (subtitles, notes). */
export const IMPORT_FILE_MAX_BYTES = 1_000_000;
/** PDF, DOCX and XLSX carry fonts, images and zip overhead, so they may be larger. */
export const IMPORT_DOCUMENT_MAX_BYTES = 10_000_000;
/** Text kept from a file: up to ten parts. A feature film's subtitles are about 40–60k characters. */
export const IMPORT_TEXT_MAX = 200_000;
/** One AI request reads at most this much (the same as a paste, so a paste is always one part). */
export const CAPTURE_CHUNK_CHARS = 20_000;

export const captureFileFieldsSchema = z
  .object({
    sourceTitle: z.string().trim().min(1).max(200).optional(),
    collectionId: z.uuid().optional(),
  })
  .strict()
  .default({});
export type CaptureFileFields = z.infer<typeof captureFileFieldsSchema>;

export function importFormat(fileName: string): ImportFormat | null {
  const ext = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (ext === 'markdown') return 'md';
  return (IMPORT_FORMATS as readonly string[]).includes(ext ?? '') ? (ext as ImportFormat) : null;
}

/** "Friends S01E03.en.srt" → "Friends S01E03". */
export function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '');
  return base
    .replace(/\.(?:[a-z]{2}(?:-[a-z]{2})?|eng|english|forced|sdh|hi)$/i, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

const TIMING = /^\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}/;

/** SRT and WebVTT: keeps only what is said, one cue per line, without timings, numbers, tags or speaker cues. */
export function subtitleText(raw: string): string {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let cue: string[] = [];
  let skipBlock = false;
  const flush = () => {
    const text = cue.join(' ').replace(/\s+/g, ' ').trim();
    if (text && out[out.length - 1] !== text) out.push(text);
    cue = [];
  };
  for (const line of lines) {
    const l = line.trim();
    if (!l) {
      flush();
      skipBlock = false;
      continue;
    }
    if (skipBlock) continue;
    if (/^WEBVTT\b/.test(l) || /^(NOTE|STYLE|REGION)\b/.test(l)) {
      skipBlock = true;
      continue;
    }
    if (TIMING.test(l)) {
      cue = [];
      continue;
    }
    if (/^\d+$/.test(l) && cue.length === 0) continue;
    const text = l
      .replace(/<[^>]*>/g, '')
      .replace(/\{\\[^}]*\}/g, '')
      .replace(/\[[^\]]*\]|\([A-Z\s]+\)/g, '')
      .replace(/^-\s*/, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .trim();
    if (text && /\p{L}/u.test(text)) cue.push(text);
  }
  flush();
  return out.join('\n');
}

/** CSV (RFC 4180 quoting, comma or semicolon): each row's non-empty cells on one line, joined with " — ". */
export function csvText(raw: string): string {
  const text = raw.replace(/\r\n?/g, '\n');
  const firstLine = text.slice(0, text.indexOf('\n') === -1 ? undefined : text.indexOf('\n'));
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows
    .map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' — '))
    .filter(Boolean)
    .join('\n');
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** XML character data to text: the five named entities and numeric references. */
export function xmlUnescape(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] !== '#') return ENTITIES[e]!;
    const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

/** Word (`word/document.xml`): one line per paragraph; tabs become spaces and breaks new lines. */
export function docxText(xml: string): string {
  let out = '';
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<\/w:p>|<w:tab\b[^>]*\/>|<w:(?:br|cr)\b[^>]*\/>/g)) {
    const tag = m[0];
    if (m[1] !== undefined) out += xmlUnescape(m[1]);
    else if (tag === '</w:p>') out += '\n';
    else if (tag.startsWith('<w:tab')) out += ' ';
    else out += '\n';
  }
  return importText('txt', out);
}

/** Excel: every sheet in order, each row's text cells joined with " — ". Numbers are left out. */
export function xlsxText(sharedStrings: string, sheets: string[]): string {
  const strings = [...sharedStrings.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((si) =>
    [...si[1]!.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => xmlUnescape(t[1]!)).join(''),
  );
  const lines: string[] = [];
  for (const sheet of sheets) {
    for (const row of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const c of row[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = c[1]!.match(/\bt="([^"]*)"/)?.[1];
        const body = c[2] ?? '';
        let text = '';
        if (type === 's') text = strings[Number(body.match(/<v>(\d+)<\/v>/)?.[1] ?? -1)] ?? '';
        else if (type === 'inlineStr') text = [...body.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => xmlUnescape(t[1]!)).join('');
        else if (type === 'str') text = xmlUnescape(body.match(/<v>([^<]*)<\/v>/)?.[1] ?? '');
        text = text.replace(/\s+/g, ' ').trim();
        if (text && /\p{L}/u.test(text)) cells.push(text);
      }
      if (cells.length) lines.push(cells.join(' — '));
    }
  }
  return lines.join('\n');
}

/** PDF pages to text: joins words split by a line-end hyphen and drops lines that are only page numbers. */
export function pdfText(pages: string[]): string {
  return importText(
    'txt',
    pages
      .map((p) =>
        p
          .replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2')
          .split('\n')
          .filter((l) => !/^\s*(?:page\s+)?\d{1,4}(?:\s*(?:\/|of)\s*\d{1,4})?\s*$/i.test(l))
          .join('\n'),
      )
      .join('\n\n'),
  );
}

/** Plain text from a text file's contents. */
export function importText(format: TextImportFormat, raw: string): string {
  const text = raw.replace(/^\uFEFF/, '');
  if (format === 'srt' || format === 'vtt') return subtitleText(text);
  if (format === 'csv') return csvText(text);
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Splits text into parts of at most `max` characters, at line (then sentence, then word) boundaries. */
export function chunkText(text: string, max = CAPTURE_CHUNK_CHARS): string[] {
  const units: string[] = [];
  for (const line of text.split('\n')) {
    if (line.length <= max) {
      units.push(line);
      continue;
    }
    for (const sentence of line.split(/(?<=[.!?])\s+/)) {
      if (sentence.length <= max) units.push(sentence);
      else for (let i = 0; i < sentence.length; i += max) units.push(sentence.slice(i, i + max));
    }
  }
  const chunks: string[] = [];
  let current = '';
  for (const u of units) {
    if (current && current.length + 1 + u.length > max) {
      chunks.push(current.trim());
      current = '';
    }
    current = current ? `${current}\n${u}` : u;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [''];
}
