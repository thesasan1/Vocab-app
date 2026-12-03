import { Injectable } from '@nestjs/common';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

/**
 * Reads untrusted PDF, DOCX and XLSX files (D-058) in a worker thread with memory limits and a
 * timeout, so a malformed or hostile file can only fail its own import. The worker does the
 * binary work (pdf.js, inflating the zip) and hands back plain strings; turning XML into text
 * happens in `@vocab/shared` (`docxText`, `xlsxText`).
 */
export type DocumentFormat = 'pdf' | 'docx' | 'xlsx';
export type DocumentParts =
  | { ok: true; format: 'pdf'; pages: string[] }
  | { ok: true; format: 'docx'; xml: string }
  | { ok: true; format: 'xlsx'; sharedStrings: string; sheets: string[] }
  | { ok: false; code: 'FILE_UNREADABLE' | 'FILE_ENCRYPTED' | 'FILE_TOO_LONG' };

export const DOCUMENT_LIMITS = {
  /** PDF pages read at most. */
  pages: 300,
  /** Largest single XML part inside a DOCX/XLSX, uncompressed. */
  entryBytes: 30_000_000,
  /** All XML parts together, uncompressed. */
  totalBytes: 60_000_000,
  timeoutMs: 20_000,
} as const;

/**
 * Runs inside the worker. Plain JavaScript in a string, so neither the TypeScript build nor
 * the test runner rewrites it (it uses a real `import()` for the ESM-only pdf.js wrapper).
 */
const WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require('node:worker_threads');
const { format, data, unpdfUrl, fflatePath, limits } = workerData;
const post = (m) => parentPort.postMessage(m);
(async () => {
  try {
    if (format === 'pdf') {
      const { getDocumentProxy, extractText } = await import(unpdfUrl);
      let pdf;
      try {
        pdf = await getDocumentProxy(new Uint8Array(data), { isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
      } catch (e) {
        return post({ ok: false, code: e && e.name === 'PasswordException' ? 'FILE_ENCRYPTED' : 'FILE_UNREADABLE' });
      }
      if (pdf.numPages > limits.pages) return post({ ok: false, code: 'FILE_TOO_LONG' });
      const { text } = await extractText(pdf, { mergePages: false });
      return post({ ok: true, format: 'pdf', pages: text });
    }
    const { unzipSync } = require(fflatePath);
    const wanted = (name) => format === 'docx'
      ? name === 'word/document.xml'
      : name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d{1,4}\.xml$/.test(name);
    let total = 0;
    let tooBig = false;
    let files;
    try {
      files = unzipSync(new Uint8Array(data), {
        filter: (f) => {
          if (!wanted(f.name)) return false;
          total += f.originalSize;
          if (f.originalSize > limits.entryBytes || total > limits.totalBytes) { tooBig = true; return false; }
          return true;
        },
      });
    } catch (e) {
      return post({ ok: false, code: 'FILE_UNREADABLE' });
    }
    if (tooBig) return post({ ok: false, code: 'FILE_TOO_LONG' });
    const dec = new TextDecoder('utf-8');
    if (format === 'docx') {
      const doc = files['word/document.xml'];
      return post(doc ? { ok: true, format: 'docx', xml: dec.decode(doc) } : { ok: false, code: 'FILE_UNREADABLE' });
    }
    const sheetNames = Object.keys(files)
      .filter((n) => n.startsWith('xl/worksheets/'))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    if (!sheetNames.length) return post({ ok: false, code: 'FILE_UNREADABLE' });
    const shared = files['xl/sharedStrings.xml'];
    return post({ ok: true, format: 'xlsx', sharedStrings: shared ? dec.decode(shared) : '', sheets: sheetNames.map((n) => dec.decode(files[n])) });
  } catch (e) {
    return post({ ok: false, code: 'FILE_UNREADABLE' });
  }
})();
`;

@Injectable()
export class DocumentReader {
  private readonly unpdfUrl = pathToFileURL(require.resolve('unpdf')).href;
  private readonly fflatePath = require.resolve('fflate');

  read(format: DocumentFormat, data: Buffer): Promise<DocumentParts> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (r: DocumentParts) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate();
        resolve(r);
      };
      const worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: { format, data: new Uint8Array(data), unpdfUrl: this.unpdfUrl, fflatePath: this.fflatePath, limits: DOCUMENT_LIMITS },
        resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 64, stackSizeMb: 4 },
        stdout: true,
        stderr: true,
      });
      const timer = setTimeout(() => done({ ok: false, code: 'FILE_TOO_LONG' }), DOCUMENT_LIMITS.timeoutMs);
      worker.once('message', (m: DocumentParts) => done(m));
      worker.once('error', () => done({ ok: false, code: 'FILE_UNREADABLE' }));
      worker.once('exit', () => done({ ok: false, code: 'FILE_UNREADABLE' }));
    });
  }
}
