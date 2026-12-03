import { ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma, type Capture } from '@prisma/client';
import {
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
import { createHash } from 'node:crypto';
import { AiService } from '../ai/ai.service';
import { AiPermanentError } from '../ai/provider';
import { CollectionsService } from '../collections/collections.service';
import { JobsService, PermanentJobError } from '../jobs/jobs.service';
import { DuplicatesService } from '../vocabulary/duplicates.service';
import { PrismaService } from '../prisma/prisma.service';

export const CAPTURE_JOB = 'capture.text';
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

export function toCaptureDto(c: Capture, tree: readonly TreeNode[] = []) {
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
    if (existing && existing.status !== 'FAILED') return { capture: await this.dto(existing), reused: true };
    if (existing) return { capture: await this.retry(userId, existing.id, now), reused: true };

    if (this.ai.disabled) {
      const capture = await this.prisma.capture.create({ data: { userId, contentHash: hash, text: input.text, sourceTitle: input.sourceTitle ?? null, collectionId: input.collectionId ?? null, manual: true } });
      return { capture: await this.dto(await this.saveManual(capture)), reused: false };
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
        return { capture: await this.dto(c), reused: true };
      }
      throw e;
    }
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
    if (c.status !== 'FAILED') throw new ConflictException({ code: 'CAPTURE_NOT_FAILED', message: 'Only a failed capture can be retried' });
    if (this.ai.disabled) {
      return this.dto(await this.saveManual(await this.prisma.capture.update({ where: { id }, data: { status: 'PROCESSING', error: null, manual: true } })));
    }
    await this.ai.assertCanUseAi(userId, now);
    const updated = await this.prisma.$transaction(async (tx) => {
      const r = await tx.capture.updateMany({ where: { id, status: 'FAILED' }, data: { status: 'PROCESSING', error: null } });
      if (r.count === 0) throw new ConflictException({ code: 'CAPTURE_NOT_FAILED', message: 'Only a failed capture can be retried' });
      await this.jobs.enqueue(CAPTURE_JOB, { captureId: id }, tx);
      return tx.capture.findUniqueOrThrow({ where: { id } });
    });
    return this.dto(updated);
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
    let rawCollections: unknown;
    const tree = capture.collectionId ? [] : await this.tree(capture.userId);
    try {
      ({ items, collections: rawCollections } = await this.ai.extractItems(capture.userId, capture.text, { sourceTitle: capture.sourceTitle, collections: tree }));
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
      await tx.capture.update({ where: { id: captureId }, data: { itemCount: items.length, error: null, collectionSuggestion: this.suggest(rawCollections, tree, capture), collectionSuggestionAppliedAt: null } });
    });
    this.log.log(`Capture ${captureId}: ${items.length} item(s)`);
    // Automation runs before the capture shows as ready, so the learner sees its result at once.
    // It never blocks the capture: a failure here leaves the items pending.
    const saved = await this.prisma.capture.findUniqueOrThrow({ where: { id: captureId } });
    if (this.afterExtract) await this.afterExtract(saved).catch((e: Error) => this.log.warn(`Automation for capture ${captureId} failed: ${e.message}`));
    await this.prisma.capture.update({ where: { id: captureId }, data: { status: 'READY' } });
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
      return tx.capture.update({ where: { id: capture.id }, data: { status: 'READY', itemCount: terms.length, manual: true, error: null, collectionSuggestion: this.suggest(undefined, tree, capture), collectionSuggestionAppliedAt: null } });
    });
  }

  /** Existing entries with the same normalized term: keyed `category:term`, or `*:term` when the category is unknown. */
  /** Exact and variant matches (D-054 layers 1 and 2), keyed `category:term` or `*:term`. */
  duplicates(userId: string, items: { category: string | null; term: string }[]) {
    return this.dupes.strongMatches(userId, items);
  }

}

