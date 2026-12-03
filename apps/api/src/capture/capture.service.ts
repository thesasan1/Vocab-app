import { ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma, type Capture } from '@prisma/client';
import { normalizeTerm, sourcesOnCreate, splitForManualReview, type CaptureTextInput, type ExtractedItem } from '@vocab/shared';
import { createHash } from 'node:crypto';
import { AiService } from '../ai/ai.service';
import { AiPermanentError } from '../ai/provider';
import { JobsService, PermanentJobError } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';

export const CAPTURE_JOB = 'capture.text';
const notFound = () => new NotFoundException({ code: 'CAPTURE_NOT_FOUND', message: 'Capture not found' });

/** The same paste (ignoring spacing) gives the same hash, so a double submit is one capture. */
export function contentHash(text: string): string {
  return createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex');
}

export function toCaptureDto(c: Capture) {
  return {
    id: c.id,
    kind: c.kind,
    status: c.status.toLowerCase() as 'processing' | 'ready' | 'failed',
    sourceTitle: c.sourceTitle,
    collectionId: c.collectionId,
    itemCount: c.itemCount,
    autoSaved: c.autoSaved,
    manual: c.manual,
    error: c.error,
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
  ) {}

  onModuleInit() {
    this.jobs.register(CAPTURE_JOB, {
      run: (payload) => this.process((payload as { captureId: string }).captureId),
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

  async submit(userId: string, input: CaptureTextInput, now = new Date()) {
    if (input.collectionId && !(await this.prisma.collection.findFirst({ where: { id: input.collectionId, userId }, select: { id: true } }))) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }
    const hash = contentHash(input.text);
    const existing = await this.prisma.capture.findUnique({ where: { userId_contentHash: { userId, contentHash: hash } } });
    if (existing && existing.status !== 'FAILED') return { capture: toCaptureDto(existing), reused: true };
    if (existing) return { capture: await this.retry(userId, existing.id, now), reused: true };

    if (this.ai.disabled) {
      const capture = await this.prisma.capture.create({ data: { userId, contentHash: hash, text: input.text, sourceTitle: input.sourceTitle ?? null, collectionId: input.collectionId ?? null, manual: true } });
      return { capture: toCaptureDto(await this.saveManual(capture)), reused: false };
    }
    await this.ai.assertCanUseAi(userId, now);
    try {
      const capture = await this.prisma.$transaction(async (tx) => {
        const c = await tx.capture.create({ data: { userId, contentHash: hash, text: input.text, sourceTitle: input.sourceTitle ?? null, collectionId: input.collectionId ?? null } });
        await this.jobs.enqueue(CAPTURE_JOB, { captureId: c.id }, tx);
        return c;
      });
      return { capture: toCaptureDto(capture), reused: false };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const c = await this.prisma.capture.findUniqueOrThrow({ where: { userId_contentHash: { userId, contentHash: hash } } });
        return { capture: toCaptureDto(c), reused: true };
      }
      throw e;
    }
  }

  async get(userId: string, id: string) {
    const c = await this.prisma.capture.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    return toCaptureDto(c);
  }

  /** The newest captures, so the inbox can show what is still being read. */
  async recent(userId: string) {
    const rows = await this.prisma.capture.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 10 });
    return rows.map(toCaptureDto);
  }

  async retry(userId: string, id: string, now = new Date()) {
    const c = await this.prisma.capture.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    if (c.status !== 'FAILED') throw new ConflictException({ code: 'CAPTURE_NOT_FAILED', message: 'Only a failed capture can be retried' });
    if (this.ai.disabled) {
      return toCaptureDto(await this.saveManual(await this.prisma.capture.update({ where: { id }, data: { status: 'PROCESSING', error: null, manual: true } })));
    }
    await this.ai.assertCanUseAi(userId, now);
    const updated = await this.prisma.$transaction(async (tx) => {
      const r = await tx.capture.updateMany({ where: { id, status: 'FAILED' }, data: { status: 'PROCESSING', error: null } });
      if (r.count === 0) throw new ConflictException({ code: 'CAPTURE_NOT_FAILED', message: 'Only a failed capture can be retried' });
      await this.jobs.enqueue(CAPTURE_JOB, { captureId: id }, tx);
      return tx.capture.findUniqueOrThrow({ where: { id } });
    });
    return toCaptureDto(updated);
  }

  /** Job handler: extract, mark duplicates, and save the items in one transaction. */
  async process(captureId: string) {
    const capture = await this.prisma.capture.findUnique({ where: { id: captureId } });
    if (!capture || capture.status !== 'PROCESSING') return;
    if (this.ai.disabled) {
      await this.saveManual(capture);
      return;
    }
    let items: ExtractedItem[];
    try {
      ({ items } = await this.ai.extractItems(capture.userId, capture.text));
    } catch (e) {
      if (e instanceof AiPermanentError) throw new PermanentJobError(e.message);
      throw e;
    }
    const dupes = await this.duplicates(capture.userId, items.map((i) => ({ category: i.category, term: i.term })));
    await this.prisma.$transaction(async (tx) => {
      await tx.inboxItem.deleteMany({ where: { captureId, status: 'PENDING' } });
      await tx.inboxItem.createMany({
        data: items.map((i, position) => ({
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
          position,
        })),
      });
      await tx.capture.update({ where: { id: captureId }, data: { itemCount: items.length, error: null } });
    });
    this.log.log(`Capture ${captureId}: ${items.length} item(s)`);
    // Automation runs before the capture shows as ready, so the learner sees its result at once.
    // It never blocks the capture: a failure here leaves the items pending.
    if (this.afterExtract) await this.afterExtract(capture).catch((e: Error) => this.log.warn(`Automation for capture ${captureId} failed: ${e.message}`));
    await this.prisma.capture.update({ where: { id: captureId }, data: { status: 'READY' } });
  }

  private async saveManual(capture: Capture) {
    const terms = splitForManualReview(capture.text);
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
      return tx.capture.update({ where: { id: capture.id }, data: { status: 'READY', itemCount: terms.length, manual: true, error: null } });
    });
  }

  /** Existing entries with the same normalized term: keyed `category:term`, or `*:term` when the category is unknown. */
  async duplicates(userId: string, items: { category: string | null; term: string }[]) {
    const norms = [...new Set(items.map((i) => normalizeTerm(i.term)))];
    const map = new Map<string, string>();
    if (norms.length === 0) return map;
    const rows = await this.prisma.vocabularyEntry.findMany({ where: { userId, deletedAt: null, termNormalized: { in: norms } }, select: { id: true, termNormalized: true, category: { select: { slug: true } } } });
    for (const r of rows) {
      map.set(`${r.category.slug}:${r.termNormalized}`, r.id);
      if (!map.has(`*:${r.termNormalized}`)) map.set(`*:${r.termNormalized}`, r.id);
    }
    return map;
  }
}

