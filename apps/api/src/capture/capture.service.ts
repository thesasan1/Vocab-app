import { BadRequestException, ConflictException, HttpException, Injectable, PayloadTooLargeException, UnsupportedMediaTypeException, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma, type Capture } from '@prisma/client';
import {
  chunkText,
  importFormat,
  importText,
  IMPORT_FILE_MAX_BYTES,
  IMPORT_DOCUMENT_MAX_BYTES,
  isDocumentFormat,
  docxText,
  pdfText,
  xlsxText,
  type DocumentImportFormat,
  IMPORT_TEXT_MAX,
  titleFromFileName,
  type CaptureFileFields,
  type ImportFormat,
  heuristicCollectionSuggestion,
  normalizeTerm,
  sourcesOnCreate,
  splitForManualReview,
  SUGGESTION_TREE_MAX,
  validateCollectionSuggestion,
  COLLECTION_MAX_DEPTH,
  type ApplyCollectionSuggestionInput,
  type CaptureTextInput,
  type CollectionSuggestion,
  type ExtractedItem,
  type TreeNode,
} from '@vocab/shared';
import { createHash, randomUUID } from 'node:crypto';
import { AiService } from '../ai/ai.service';
import { AiPermanentError } from '../ai/provider';
import { CollectionsService } from '../collections/collections.service';
import { StorageService } from '../storage/storage.service';
import { DocumentReader } from '../documents/document-reader';
import { JobsService, PermanentJobError } from '../jobs/jobs.service';
import { DuplicatesService } from '../vocabulary/duplicates.service';
import { PrismaService } from '../prisma/prisma.service';

export const CAPTURE_JOB = 'capture.text';
/** Items of part N sort after part N-1 (positions N*1000+). */
const PART_POSITIONS = 1000;
const notFound = () => new NotFoundException({ code: 'CAPTURE_NOT_FOUND', message: 'Capture not found' });

/** The same paste (ignoring spacing) gives the same hash, so a double submit is one capture. */
export function contentHash(text: string): string {
  return createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex');
}

type StoredSuggestion = CollectionSuggestion & { preselected?: string[] };

/** The suggestion as the learner sees it: names instead of ids, and only collections that still exist. */
export function suggestionDto(c: Capture, tree: readonly TreeNode[]) {
  const s = c.collectionSuggestion as StoredSuggestion | null;
  if (!s) return null;
  const byId = new Map(tree.map((n) => [n.id, n]));
  const trail = (id: string | null): string[] => {
    const out: string[] = [];
    for (let p = id; p && byId.has(p) && out.length < 20; p = byId.get(p)!.parentId) out.unshift(byId.get(p)!.name);
    return out;
  };
  const existing = s.existing.filter((e) => byId.has(e.collectionId)).map((e) => ({ id: e.collectionId, trail: trail(e.collectionId), confidence: e.confidence, reason: e.reason }));
  const create = s.create && (!s.create.parentId || byId.has(s.create.parentId)) ? { parentId: s.create.parentId, parentTrail: trail(s.create.parentId), names: s.create.names } : null;
  if (!existing.length && !create) return null;
  return { existing, create, preselected: (s.preselected ?? []).filter((id) => byId.has(id)), applied: !!c.collectionSuggestionAppliedAt };
}

const CONTENT_TYPES: Record<ImportFormat, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  srt: 'text/plain',
  vtt: 'text/vtt',
  csv: 'text/csv',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

type UploadedText = { name: string; format: ImportFormat; body: Buffer; contentType: string };

/**
 * UTF-8 (with or without BOM) or UTF-16 with a BOM; null for binary or undecodable content.
 * Windows-1252 subtitles are common, so invalid UTF-8 falls back to it when no control bytes appear.
 */
export function decodeText(buf: Buffer): string | null {
  if (buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff))) {
    try {
      return new TextDecoder(buf[0] === 0xff ? 'utf-16le' : 'utf-16be', { fatal: true }).decode(buf);
    } catch {
      return null;
    }
  }
  // Control bytes other than tab, newline, carriage return and form feed mean it isn't text.
  for (const b of buf.subarray(0, 8192)) if (b < 0x20 && b !== 9 && b !== 10 && b !== 13 && b !== 12) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

export function toCaptureDto(c: Capture, tree: readonly TreeNode[] = []) {
  return {
    id: c.id,
    kind: c.kind,
    status: c.status.toLowerCase() as 'processing' | 'ready' | 'failed' | 'cancelled',
    sourceTitle: c.sourceTitle,
    collectionId: c.collectionId,
    itemCount: c.itemCount,
    autoSaved: c.autoSaved,
    manual: c.manual,
    error: c.error,
    file: c.fileName ? { name: c.fileName, format: c.fileFormat, size: c.fileSize } : null,
    progress: { done: c.chunksDone, total: c.chunkCount },
    collectionSuggestion: suggestionDto(c, tree),
    createdAt: c.createdAt.toISOString(),
  };
}

/**
 * Smart Capture (D-051): stores what the learner pasted, queues extraction, and turns the
 * result into inbox items. With AI off it splits the text by line for manual completion.
 */
@Injectable()
export class CaptureService implements OnModuleInit {
  private readonly log = new Logger(CaptureService.name);
  /** Runs after AI extraction saved the items (the inbox applies the automation level here). */
  private afterExtract: ((capture: Capture) => Promise<void>) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly jobs: JobsService,
    private readonly dupes: DuplicatesService,
    private readonly collections: CollectionsService,
    private readonly storage: StorageService,
    private readonly documents: DocumentReader,
  ) {}

  /** The learner's collections, as the AI and the suggestion rules see them (D-056). */
  tree(userId: string): Promise<TreeNode[]> {
    return this.prisma.collection.findMany({ where: { userId }, select: { id: true, name: true, parentId: true }, orderBy: [{ depth: 'asc' }, { position: 'asc' }], take: SUGGESTION_TREE_MAX });
  }

  private async dto(c: Capture) {
    return toCaptureDto(c, c.collectionSuggestion ? await this.tree(c.userId) : []);
  }

  /**
   * Files the capture's pending items into the chosen collections, and with `create` first
   * creates the suggested new chain (reusing a same-named collection that appeared since).
   * Nothing is created without this call (D-056).
   */
  async applySuggestion(userId: string, id: string, input: ApplyCollectionSuggestionInput) {
    const c = await this.prisma.capture.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    const owned = input.collectionIds.length ? await this.prisma.collection.findMany({ where: { userId, id: { in: input.collectionIds } }, select: { id: true } }) : [];
    if (owned.length !== new Set(input.collectionIds).size) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    const ids = owned.map((o) => o.id);
    if (input.create) {
      const s = c.collectionSuggestion as StoredSuggestion | null;
      if (!s?.create) throw new ConflictException({ code: 'NOTHING_TO_CREATE', message: 'There is no new collection to create' });
      let parentId = s.create.parentId && (await this.prisma.collection.count({ where: { id: s.create.parentId, userId } })) ? s.create.parentId : null;
      for (const name of s.create.names) {
        const same = await this.prisma.collection.findFirst({ where: { userId, parentId, name: { equals: name, mode: 'insensitive' } }, select: { id: true } });
        parentId = same ? same.id : (await this.collections.create(userId, { name, parentId })).id;
      }
      if (parentId) ids.push(parentId);
    }
    const pending = await this.prisma.inboxItem.findMany({ where: { captureId: id, userId, status: 'PENDING' }, select: { id: true, collectionIds: true } });
    await this.prisma.$transaction([
      ...pending.map((p) => this.prisma.inboxItem.update({ where: { id: p.id }, data: { collectionIds: [...new Set([...p.collectionIds, ...ids])] } })),
      this.prisma.capture.update({ where: { id }, data: { collectionSuggestionAppliedAt: new Date() } }),
    ]);
    return { capture: await this.dto(await this.prisma.capture.findUniqueOrThrow({ where: { id } })), collectionIds: ids, items: pending.length };
  }

  /** The AI's suggestion if it is usable, otherwise the name rules; null when nothing fits. */
  private suggest(raw: unknown, tree: TreeNode[], capture: Capture): Prisma.InputJsonValue | typeof Prisma.DbNull {
    if (capture.collectionId) return Prisma.DbNull;
    const fromAi = raw === undefined ? null : validateCollectionSuggestion(raw, tree, COLLECTION_MAX_DEPTH);
    const s = fromAi ?? heuristicCollectionSuggestion(tree, { sourceTitle: capture.sourceTitle, text: capture.text });
    return s.existing.length || s.create ? (s as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
  }

  onModuleInit() {
    this.jobs.register(CAPTURE_JOB, {
      run: (payload) => this.process((payload as { captureId: string; chunk?: number }).captureId, (payload as { chunk?: number }).chunk),
      onFailed: async (payload, error) => {
        await this.prisma.capture.updateMany({
          where: { id: (payload as { captureId: string }).captureId, status: 'PROCESSING' },
          data: { status: 'FAILED', error: error instanceof PermanentJobError ? 'AI_UNAVAILABLE' : 'AI_FAILED' },
        });
      },
    });
  }

  onExtracted(fn: (capture: Capture) => Promise<void>) {
    this.afterExtract = fn;
  }

  async submit(userId: string, input: CaptureTextInput, now = new Date(), file?: UploadedText) {
    if (input.collectionId && !(await this.prisma.collection.findFirst({ where: { id: input.collectionId, userId }, select: { id: true } }))) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }
    const hash = contentHash(input.text);
    const existing = await this.prisma.capture.findUnique({ where: { userId_contentHash: { userId, contentHash: hash } } });
    if (existing && existing.status !== 'FAILED') return { capture: await this.dto(existing), reused: true };
    if (existing) return { capture: await this.retry(userId, existing.id, now), reused: true };

    const id = randomUUID();
    const fileData = file
      ? { kind: 'file', fileName: file.name, fileFormat: file.format, fileSize: file.body.length, storageKey: `${StorageService.userPrefix(userId)}captures/${id}/original.${file.format}` }
      : {};
    const base = { id, userId, contentHash: hash, text: input.text, sourceTitle: input.sourceTitle ?? null, collectionId: input.collectionId ?? null, chunkCount: chunkText(input.text).length, ...fileData };
    if (!this.ai.disabled) await this.ai.assertCanUseAi(userId, now);
    // The original is kept as the capture's source (D-057); it goes with the capture's owner.
    if (file && fileData.storageKey) await this.storage.put(fileData.storageKey, file.body, file.contentType);

    if (this.ai.disabled) {
      const capture = await this.prisma.capture.create({ data: { ...base, manual: true } });
      return { capture: await this.dto(await this.saveManual(capture)), reused: false };
    }
    try {
      const capture = await this.prisma.$transaction(async (tx) => {
        const c = await tx.capture.create({ data: base });
        await this.jobs.enqueue(CAPTURE_JOB, { captureId: c.id, chunk: 0 }, tx);
        return c;
      });
      return { capture: toCaptureDto(capture), reused: false };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        if (fileData.storageKey) await this.storage.deletePrefix(`${StorageService.userPrefix(userId)}captures/${id}/`);
        const c = await this.prisma.capture.findUniqueOrThrow({ where: { userId_contentHash: { userId, contentHash: hash } } });
        return { capture: await this.dto(c), reused: true };
      }
      throw e;
    }
  }

  /**
   * File import (D-057): checks the type, size and encoding, reads the text out (subtitle timings,
   * CSV quoting), and captures it like a paste. The file's name is the default source title.
   */
  async submitFile(userId: string, upload: { originalname: string; buffer: Buffer; mimetype: string } | undefined, fields: CaptureFileFields, now = new Date()) {
    if (!upload) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Choose a file to import' });
    const name = upload.originalname.replace(/[\u0000-\u001f]/g, '').slice(-200) || 'file';
    const format = importFormat(name);
    if (!format) throw new UnsupportedMediaTypeException({ code: 'FILE_TYPE', message: 'This kind of file can’t be imported yet' });
    const document = isDocumentFormat(format);
    if (upload.buffer.length > (document ? IMPORT_DOCUMENT_MAX_BYTES : IMPORT_FILE_MAX_BYTES)) throw new PayloadTooLargeException({ code: 'FILE_TOO_LARGE', message: 'The file is too large' });
    let text: string;
    if (document) {
      text = await this.readDocument(format, upload.buffer);
    } else {
      const raw = decodeText(upload.buffer);
      if (raw === null) throw new BadRequestException({ code: 'FILE_UNREADABLE', message: 'The file isn’t readable text' });
      text = importText(format, raw);
    }
    if (!text.trim() && format === 'pdf') throw new BadRequestException({ code: 'FILE_NO_TEXT', message: 'This PDF has no text layer (a scan?)' });
    if (!text.trim()) throw new BadRequestException({ code: 'FILE_EMPTY', message: 'There is no text in this file' });
    if (text.length > IMPORT_TEXT_MAX) throw new PayloadTooLargeException({ code: 'FILE_TOO_LONG', message: 'The file has too much text' });
    const sourceTitle = fields.sourceTitle ?? (titleFromFileName(name) || undefined);
    return this.submit(userId, { text, ...(sourceTitle ? { sourceTitle } : {}), ...(fields.collectionId ? { collectionId: fields.collectionId } : {}) }, now, {
      name,
      format,
      body: upload.buffer,
      contentType: CONTENT_TYPES[format],
    });
  }

  /** PDF, DOCX, XLSX (D-058): the file's signature must match its name, then it is read in an isolated worker. */
  private async readDocument(format: DocumentImportFormat, body: Buffer): Promise<string> {
    const signature = format === 'pdf' ? body.subarray(0, 1024).includes('%PDF-') : body.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    if (!signature) throw new BadRequestException({ code: 'FILE_UNREADABLE', message: 'The file doesn’t match its type' });
    const r = await this.documents.read(format, body);
    if (!r.ok) {
      if (r.code === 'FILE_TOO_LONG') throw new PayloadTooLargeException({ code: 'FILE_TOO_LONG', message: 'The file has too much text' });
      if (r.code === 'FILE_ENCRYPTED') throw new BadRequestException({ code: 'FILE_ENCRYPTED', message: 'The file is password-protected' });
      throw new BadRequestException({ code: 'FILE_UNREADABLE', message: 'The file couldn’t be read' });
    }
    if (r.format === 'pdf') return pdfText(r.pages);
    if (r.format === 'docx') return docxText(r.xml);
    return xlsxText(r.sharedStrings, r.sheets);
  }

  async get(userId: string, id: string) {
    const c = await this.prisma.capture.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    return this.dto(c);
  }

  /** The newest captures, so the inbox can show what is still being read. */
  async recent(userId: string) {
    const rows = await this.prisma.capture.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 10 });
    const tree = rows.some((r) => r.collectionSuggestion) ? await this.tree(userId) : [];
    return rows.map((r) => toCaptureDto(r, tree));
  }

  async retry(userId: string, id: string, now = new Date()) {
    const c = await this.prisma.capture.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    if (c.status !== 'FAILED' && c.status !== 'CANCELLED') throw new ConflictException({ code: 'CAPTURE_NOT_FAILED', message: 'Only a failed or stopped capture can be retried' });
    if (this.ai.disabled) {
      return this.dto(await this.saveManual(await this.prisma.capture.update({ where: { id }, data: { status: 'PROCESSING', error: null, manual: true } })));
    }
    await this.ai.assertCanUseAi(userId, now);
    const updated = await this.prisma.$transaction(async (tx) => {
      const r = await tx.capture.updateMany({ where: { id, status: { in: ['FAILED', 'CANCELLED'] } }, data: { status: 'PROCESSING', error: null } });
      if (r.count === 0) throw new ConflictException({ code: 'CAPTURE_NOT_FAILED', message: 'Only a failed or stopped capture can be retried' });
      // Continues where it stopped: parts already read are not sent to the AI again.
      await this.jobs.enqueue(CAPTURE_JOB, { captureId: id, chunk: c.chunksDone }, tx);
      return tx.capture.findUniqueOrThrow({ where: { id } });
    });
    return this.dto(updated);
  }

  /**
   * Job handler for one part of a capture: extract, mark duplicates, and save the items and the
   * progress in one transaction, then queue the next part. A part that already ran is skipped,
   * so a retried job never adds items twice. Items repeated in an earlier part are skipped too.
   */
  async process(captureId: string, chunk?: number) {
    const capture = await this.prisma.capture.findUnique({ where: { id: captureId } });
    if (!capture || capture.status !== 'PROCESSING') return;
    const part = chunk ?? capture.chunksDone;
    if (part !== capture.chunksDone) return;
    if (this.ai.disabled) {
      await this.saveManual(capture);
      return;
    }
    const chunks = chunkText(capture.text);
    const first = part === 0;
    if (!first) {
      // Every later part is one more AI request: stop politely at the plan or hourly limit.
      try {
        await this.ai.assertCanUseAi(capture.userId);
      } catch (e) {
        if (e instanceof HttpException) {
          const code = (e.getResponse() as { code?: string }).code ?? 'AI_FAILED';
          await this.prisma.capture.updateMany({ where: { id: captureId, status: 'PROCESSING' }, data: { status: 'FAILED', error: code } });
          return;
        }
        throw e;
      }
    }
    let items: ExtractedItem[];
    let rawCollections: unknown;
    const tree = first && !capture.collectionId ? await this.tree(capture.userId) : [];
    try {
      ({ items, collections: rawCollections } = await this.ai.extractItems(capture.userId, chunks[part] ?? '', first ? { sourceTitle: capture.sourceTitle, collections: tree } : { sourceTitle: capture.sourceTitle }));
    } catch (e) {
      if (e instanceof AiPermanentError) throw new PermanentJobError(e.message);
      throw e;
    }
    // Skip what an earlier part of the same capture already found.
    if (!first) {
      const earlier = await this.prisma.inboxItem.findMany({ where: { captureId }, select: { category: true, term: true } });
      const seen = new Set(earlier.map((e) => `${e.category}:${normalizeTerm(e.term)}`));
      items = items.filter((i) => !seen.has(`${i.category}:${normalizeTerm(i.term)}`));
    }
    const dupes = await this.duplicates(capture.userId, items.map((i) => ({ category: i.category, term: i.term })));
    const last = part + 1 >= capture.chunkCount;
    const moved = await this.prisma.$transaction(async (tx) => {
      const r = await tx.capture.updateMany({
        where: { id: captureId, status: 'PROCESSING', chunksDone: part },
        data: {
          chunksDone: part + 1,
          itemCount: { increment: items.length },
          error: null,
          ...(first ? { collectionSuggestion: this.suggest(rawCollections, tree, capture), collectionSuggestionAppliedAt: null } : {}),
        },
      });
      if (r.count === 0) return false; // cancelled meanwhile, or another worker got here first
      await tx.inboxItem.createMany({
        data: items.map((i, index) => ({
          userId: capture.userId,
          captureId,
          category: i.category,
          term: i.term,
          data: i.data as Prisma.InputJsonObject,
          fieldSources: sourcesOnCreate(i.data, i.data),
          sentence: i.sentence,
          confidence: i.confidence as Prisma.InputJsonObject,
          collectionIds: capture.collectionId ? [capture.collectionId] : [],
          duplicateOfId: dupes.get(`${i.category}:${normalizeTerm(i.term)}`) ?? null,
          position: part * PART_POSITIONS + index,
          // Items keep the capture's time, so a long file's parts stay together and in order.
          createdAt: capture.createdAt,
        })),
      });
      if (!last) await this.jobs.enqueue(CAPTURE_JOB, { captureId, chunk: part + 1 }, tx);
      return true;
    });
    if (!moved) return;
    this.log.log(`Capture ${captureId} part ${part + 1}/${capture.chunkCount}: ${items.length} item(s)`);
    // Automation runs before the capture shows as ready, so the learner sees its result at once.
    // It never blocks the capture: a failure here leaves the items pending.
    const saved = await this.prisma.capture.findUniqueOrThrow({ where: { id: captureId } });
    if (this.afterExtract) await this.afterExtract(saved).catch((e: Error) => this.log.warn(`Automation for capture ${captureId} failed: ${e.message}`));
    if (last) await this.prisma.capture.updateMany({ where: { id: captureId, status: 'PROCESSING' }, data: { status: 'READY' } });
  }

  /** Stops a capture that is still being read; what was found so far stays in the inbox. */
  async cancel(userId: string, id: string) {
    const c = await this.prisma.capture.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    const r = await this.prisma.capture.updateMany({ where: { id, status: 'PROCESSING' }, data: { status: 'CANCELLED' } });
    if (r.count === 0) throw new ConflictException({ code: 'CAPTURE_NOT_PROCESSING', message: 'This capture is not being read' });
    return this.dto(await this.prisma.capture.findUniqueOrThrow({ where: { id } }));
  }

  private async saveManual(capture: Capture) {
    const terms = splitForManualReview(capture.text);
    const tree = capture.collectionId ? [] : await this.tree(capture.userId);
    const dupes = await this.duplicates(capture.userId, terms.map((term) => ({ category: null, term })));
    return this.prisma.$transaction(async (tx) => {
      await tx.inboxItem.deleteMany({ where: { captureId: capture.id, status: 'PENDING' } });
      await tx.inboxItem.createMany({
        data: terms.map((term, position) => ({
          userId: capture.userId,
          captureId: capture.id,
          category: null,
          term,
          collectionIds: capture.collectionId ? [capture.collectionId] : [],
          duplicateOfId: dupes.get(`*:${normalizeTerm(term)}`) ?? null,
          position,
        })),
      });
      return tx.capture.update({ where: { id: capture.id }, data: { status: 'READY', itemCount: terms.length, chunksDone: capture.chunkCount, manual: true, error: null, collectionSuggestion: this.suggest(undefined, tree, capture), collectionSuggestionAppliedAt: null } });
    });
  }

  /** Existing entries with the same normalized term: keyed `category:term`, or `*:term` when the category is unknown. */
  /** Exact and variant matches (D-054 layers 1 and 2), keyed `category:term` or `*:term`. */
  duplicates(userId: string, items: { category: string | null; term: string }[]) {
    return this.dupes.strongMatches(userId, items);
  }

}

