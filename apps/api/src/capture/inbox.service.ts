import { BadRequestException, ConflictException, HttpException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma, type Capture, type InboxItem } from '@prisma/client';
import {
  categoryDataSchemas,
  DEFAULT_AUTO_SAVE_CONFIDENCE,
  isConfident,
  mergeSuggestions,
  minConfidence,
  LOW_CONFIDENCE,
  normalizeTerm,
  parseFieldSources,
  sourcesOnCreate,
  sourcesOnUpdate,
  type CategorySlug,
  type CreateInboxDraftInput,
  type ListInboxQuery,
  type UpdateInboxItemInput,
} from '@vocab/shared';
import { AiService } from '../ai/ai.service';
import { JobsService, PermanentJobError } from '../jobs/jobs.service';
import { CollectionsService } from '../collections/collections.service';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { CaptureService } from './capture.service';

export const ENRICH_JOB = 'inbox.enrich';
const notFound = () => new NotFoundException({ code: 'INBOX_ITEM_NOT_FOUND', message: 'Inbox item not found' });
const decided = () => new ConflictException({ code: 'INBOX_ALREADY_DECIDED', message: 'This item was already approved or rejected' });

type ItemWithCapture = InboxItem & { capture: { sourceTitle: string | null; collectionId: string | null } | null };

/**
 * The Learning Inbox (D-051): candidates wait here until the learner edits, approves or
 * rejects them. Approval goes through the normal entry creation (duplicate check, plan
 * limit, first review cycle); nothing is added behind the learner's back.
 */
@Injectable()
export class InboxService implements OnModuleInit {
  private readonly log = new Logger(InboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vocabulary: VocabularyService,
    private readonly collections: CollectionsService,
    private readonly capture: CaptureService,
    private readonly ai: AiService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit() {
    this.capture.onExtracted((c) => this.applyAutomation(c));
    this.jobs.register(ENRICH_JOB, {
      run: async (payload) => {
        try {
          await this.enrich((payload as { itemId: string }).itemId);
        } catch (e) {
          // Quota, rate limit or AI off: the draft simply stays as the learner left it.
          if (e instanceof HttpException) throw new PermanentJobError(e.message);
          throw e;
        }
      },
    });
  }

  /** The learner's automation level and confidence threshold (D-052). */
  async automation(userId: string) {
    const s = await this.prisma.userSettings.findUnique({ where: { userId }, select: { automationLevel: true, autoSaveConfidence: true } });
    return { level: s?.automationLevel ?? 'ASSISTED', threshold: s?.autoSaveConfidence ?? DEFAULT_AUTO_SAVE_CONFIDENCE };
  }

  /**
   * "auto" level: saves the items whose every scored field reaches the threshold, that have a
   * category and are not already in the notebook. The rest wait in the inbox as usual.
   */
  async applyAutomation(capture: Capture, now = new Date()) {
    const { level, threshold } = await this.automation(capture.userId);
    if (level === 'ASSISTED') return;
    await this.preselectCollections(capture, threshold).catch((e: Error) => this.log.warn(`Collection preselect for ${capture.id} failed: ${e.message}`));
    if (level !== 'AUTO') return;
    const items = await this.prisma.inboxItem.findMany({ where: { captureId: capture.id, status: 'PENDING', duplicateOfId: null, category: { not: null } }, orderBy: { position: 'asc' } });
    let saved = 0;
    for (const item of items) {
      if (!isConfident(item.confidence as { category?: number; term?: number }, threshold)) continue;
      try {
        await this.approve(capture.userId, item.id, { addToExisting: false }, now);
        await this.prisma.inboxItem.update({ where: { id: item.id }, data: { autoApproved: true } });
        saved++;
      } catch (e) {
        // A duplicate or the plan limit: leave it for the learner.
        this.log.debug(`Auto-save skipped ${item.id}: ${(e as Error).message}`);
      }
    }
    if (saved) await this.prisma.capture.update({ where: { id: capture.id }, data: { autoSaved: saved } });
  }

  /**
   * "smart" and "auto" (D-056): existing collections the suggestion is confident about are put
   * on the pending items at once. New collections are never created here.
   */
  private async preselectCollections(capture: Capture, threshold: number) {
    const s = capture.collectionSuggestion as { existing?: { collectionId: string; confidence: number }[] } | null;
    const ids = (s?.existing ?? []).filter((e) => e.confidence >= threshold).map((e) => e.collectionId);
    if (!ids.length) return;
    const live = (await this.prisma.collection.findMany({ where: { userId: capture.userId, id: { in: ids } }, select: { id: true } })).map((c) => c.id);
    if (!live.length) return;
    const pending = await this.prisma.inboxItem.findMany({ where: { captureId: capture.id, status: 'PENDING' }, select: { id: true, collectionIds: true } });
    await this.prisma.$transaction([
      ...pending.map((p) => this.prisma.inboxItem.update({ where: { id: p.id }, data: { collectionIds: [...new Set([...p.collectionIds, ...live])] } })),
      this.prisma.capture.update({ where: { id: capture.id }, data: { collectionSuggestion: { ...(s as object), preselected: live } as Prisma.InputJsonObject } }),
    ]);
  }

  /** Quick Add "save for later" (D-052). Above "assisted", missing fields are filled in the background. */
  async createDraft(userId: string, input: CreateInboxDraftInput) {
    const ids = [...new Set(input.collectionIds)];
    if (ids.length && (await this.prisma.collection.count({ where: { userId, id: { in: ids } } })) !== ids.length) {
      throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    }
    let data: Record<string, unknown> = {};
    if (input.category) {
      const parsed = categoryDataSchemas[input.category].safeParse(input.data);
      if (!parsed.success) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: parsed.error.issues[0]?.message ?? 'Invalid fields', details: parsed.error.issues });
      data = parsed.data;
    }
    const dupes = await this.capture.duplicates(userId, [{ category: input.category ?? null, term: input.term }]);
    const { level } = await this.automation(userId);
    const id = await this.prisma.$transaction(async (tx) => {
      const item = await tx.inboxItem.create({
        data: {
          userId,
          source: 'quick_add',
          category: input.category ?? null,
          term: input.term,
          data: data as Prisma.InputJsonObject,
          fieldSources: sourcesOnCreate(data),
          sentence: input.sentence ?? null,
          collectionIds: ids,
          // What the learner typed is theirs: enrichment only fills empty fields.
          userEdited: true,
          duplicateOfId: dupes.get(`${input.category ?? '*'}:${normalizeTerm(input.term)}`) ?? null,
        },
      });
      if (input.category && level !== 'ASSISTED' && !this.ai.disabled) await this.jobs.enqueue(ENRICH_JOB, { itemId: item.id }, tx, { maxAttempts: 2 });
      return item.id;
    });
    return this.one(userId, id);
  }

  /**
   * Regenerate AI information for one pending item. A learner-edited item only gets its empty
   * fields filled; an untouched one gets a fresh set (AI never overwrites the learner).
   */
  async regenerate(userId: string, id: string) {
    const item = await this.pending(userId, id);
    if (!item.category) throw new BadRequestException({ code: 'INBOX_CATEGORY_REQUIRED', message: 'Choose a category first' });
    await this.fill(userId, item, item.userEdited ? 'fill' : 'replace');
    return this.one(userId, id);
  }

  /** Background enrichment of a Quick Add draft (job). */
  async enrich(itemId: string) {
    const item = await this.prisma.inboxItem.findUnique({ where: { id: itemId } });
    if (!item || item.status !== 'PENDING' || !item.category) return;
    await this.fill(item.userId, item, 'fill');
  }

  private async fill(userId: string, item: InboxItem, how: 'fill' | 'replace') {
    const category = item.category as CategorySlug;
    const existing = how === 'fill' ? (item.data as Record<string, unknown>) : {};
    const r = await this.ai.suggestEntry(userId, { category, term: item.term, mode: 'hybrid', existing });
    const data = how === 'fill' ? mergeSuggestions(existing, r.suggestions).merged : { ...r.suggestions };
    const parsed = categoryDataSchemas[category].safeParse(data);
    if (!parsed.success) return;
    const fieldSources =
      how === 'fill' ? sourcesOnUpdate(existing, parsed.data, parseFieldSources(item.fieldSources), r.suggestions).sources : sourcesOnCreate(parsed.data, parsed.data);
    // Only if still pending and nobody changed it meanwhile.
    await this.prisma.inboxItem.updateMany({
      where: { id: item.id, status: 'PENDING', updatedAt: item.updatedAt },
      data: { data: parsed.data as Prisma.InputJsonObject, fieldSources: fieldSources as Prisma.InputJsonObject },
    });
  }

  async list(userId: string, q: ListInboxQuery) {
    const status = q.status.toUpperCase() as InboxItem['status'];
    const { level, threshold } = await this.automation(userId);
    const [rows, pending] = await Promise.all([
      this.prisma.inboxItem.findMany({
        where: { userId, status, ...(q.captureId ? { captureId: q.captureId } : {}) },
        include: { capture: { select: { sourceTitle: true, collectionId: true } } },
        orderBy: [{ createdAt: 'desc' }, { position: 'asc' }],
        take: q.limit,
      }),
      this.prisma.inboxItem.count({ where: { userId, status: 'PENDING' } }),
    ]);
    const dupIds = [...new Set(rows.map((r) => r.duplicateOfId).filter((x): x is string => !!x))];
    const dups = dupIds.length ? await this.prisma.vocabularyEntry.findMany({ where: { id: { in: dupIds }, userId, deletedAt: null }, select: { id: true, term: true } }) : [];
    const dupById = new Map(dups.map((d) => [d.id, d]));
    return { counts: { pending }, automation: { level: level.toLowerCase(), threshold }, items: rows.map((r) => toDto(r, dupById, threshold)) };
  }

  async update(userId: string, id: string, input: UpdateInboxItemInput) {
    const item = await this.pending(userId, id);
    const category = (input.category ?? item.category) as CategorySlug | null;
    const data: Prisma.InboxItemUpdateInput = { userEdited: true };
    if (input.term !== undefined) data.term = input.term;
    if (input.sentence !== undefined) data.sentence = input.sentence;
    if (input.category !== undefined) data.category = input.category;
    if (input.data !== undefined || input.category !== undefined) {
      if (!category) throw new BadRequestException({ code: 'INBOX_CATEGORY_REQUIRED', message: 'Choose a category first' });
      const parsed = categoryDataSchemas[category].safeParse(input.data ?? (input.category !== item.category ? {} : item.data));
      if (!parsed.success) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: parsed.error.issues[0]?.message ?? 'Invalid fields', details: parsed.error.issues });
      data.data = parsed.data as Prisma.InputJsonObject;
      const prev = category === item.category ? (item.data as Record<string, unknown>) : {};
      const prevSources = category === item.category ? parseFieldSources(item.fieldSources) : {};
      data.fieldSources = sourcesOnUpdate(prev, parsed.data, prevSources).sources as Prisma.InputJsonObject;
    }
    if (input.collectionIds !== undefined) {
      const ids = [...new Set(input.collectionIds)];
      const owned = await this.prisma.collection.count({ where: { userId, id: { in: ids } } });
      if (owned !== ids.length) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
      data.collectionIds = ids;
    }
    const term = input.term ?? item.term;
    const dupes = await this.capture.duplicates(userId, [{ category, term }]);
    data.duplicateOfId = dupes.get(`${category ?? '*'}:${normalizeTerm(term)}`) ?? null;
    await this.prisma.inboxItem.update({ where: { id }, data });
    return this.one(userId, id);
  }

  async reject(userId: string, id: string, now = new Date()) {
    const r = await this.prisma.inboxItem.updateMany({ where: { id, userId, status: 'PENDING' }, data: { status: 'REJECTED', decidedAt: now } });
    if (r.count === 0) {
      await this.pending(userId, id);
      throw decided();
    }
    return this.one(userId, id);
  }

  /**
   * Turns the item into a notebook entry (with its sentence and source as a context and its
   * collections), or, with `addToExisting`, adds the sentence to the entry that already has
   * this term. The item is claimed first, so two taps never create two entries.
   */
  async approve(userId: string, id: string, opts: { addToExisting: boolean }, now = new Date()) {
    const item = await this.pending(userId, id);
    if (!item.category) throw new BadRequestException({ code: 'INBOX_CATEGORY_REQUIRED', message: 'Choose a category first' });
    const category = item.category as CategorySlug;
    const claim = await this.prisma.inboxItem.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED', decidedAt: now } });
    if (claim.count === 0) throw decided();
    try {
      const collectionIds = [...new Set([...item.collectionIds, ...(item.capture?.collectionId ? [item.capture.collectionId] : [])])];
      const live = collectionIds.length ? (await this.prisma.collection.findMany({ where: { userId, id: { in: collectionIds } }, select: { id: true } })).map((c) => c.id) : [];
      let entryId: string;
      // "Add to existing" (D-055): the flagged entry, exact or another form of the term (D-054).
      const flagged = opts.addToExisting && item.duplicateOfId ? await this.prisma.vocabularyEntry.findFirst({ where: { id: item.duplicateOfId, userId, deletedAt: null }, select: { id: true } }) : null;
      if (flagged) {
        entryId = flagged.id;
        if (live.length) await this.prisma.collectionEntry.createMany({ data: live.map((collectionId) => ({ collectionId, entryId })), skipDuplicates: true });
      } else try {
        const entry = await this.vocabulary.create(userId, { category, term: item.term, data: categoryDataSchemas[category].parse(item.data), collectionIds: live, fieldSources: parseFieldSources(item.fieldSources) } as never, now);
        entryId = entry.id;
      } catch (e) {
        const existingId = duplicateId(e);
        if (!existingId || !opts.addToExisting) {
          if (existingId) await this.prisma.inboxItem.update({ where: { id }, data: { duplicateOfId: existingId } });
          throw e;
        }
        entryId = existingId;
        if (live.length) await this.prisma.collectionEntry.createMany({ data: live.map((collectionId) => ({ collectionId, entryId })), skipDuplicates: true });
      }
      if (item.sentence || item.capture?.sourceTitle) {
        await this.collections.addOccurrence(userId, entryId, {
          ...(item.sentence ? { sentence: item.sentence } : {}),
          ...(item.capture?.sourceTitle ? { source: { kind: 'text', title: item.capture.sourceTitle } } : {}),
          locator: {},
        });
      }
      await this.prisma.inboxItem.update({ where: { id }, data: { entryId, duplicateOfId: null } });
    } catch (e) {
      await this.prisma.inboxItem.update({ where: { id }, data: { status: 'PENDING', decidedAt: null } });
      throw e;
    }
    return this.one(userId, id);
  }

  /** Approves several items; each succeeds or fails on its own (a duplicate or the plan limit stops only that one). */
  async approveMany(userId: string, ids: string[], now = new Date()) {
    const results: { id: string; ok: boolean; entryId?: string; code?: string }[] = [];
    for (const id of [...new Set(ids)]) {
      try {
        const item = await this.approve(userId, id, { addToExisting: false }, now);
        results.push({ id, ok: true, entryId: item.entryId ?? undefined });
      } catch (e) {
        const body = e instanceof HttpException ? (e.getResponse() as { code?: string }) : null;
        results.push({ id, ok: false, code: body?.code ?? 'INTERNAL_ERROR' });
      }
    }
    return { approved: results.filter((r) => r.ok).length, results };
  }

  async rejectMany(userId: string, ids: string[], now = new Date()) {
    const r = await this.prisma.inboxItem.updateMany({ where: { userId, id: { in: ids }, status: 'PENDING' }, data: { status: 'REJECTED', decidedAt: now } });
    return { rejected: r.count };
  }

  private async pending(userId: string, id: string) {
    const item = await this.prisma.inboxItem.findFirst({ where: { id, userId }, include: { capture: { select: { sourceTitle: true, collectionId: true } } } });
    if (!item) throw notFound();
    if (item.status !== 'PENDING') throw decided();
    return item;
  }

  private async one(userId: string, id: string) {
    const r = await this.prisma.inboxItem.findFirst({ where: { id, userId }, include: { capture: { select: { sourceTitle: true, collectionId: true } } } });
    if (!r) throw notFound();
    const dup = r.duplicateOfId ? await this.prisma.vocabularyEntry.findFirst({ where: { id: r.duplicateOfId, userId, deletedAt: null }, select: { id: true, term: true } }) : null;
    const { threshold } = await this.automation(userId);
    return toDto(r, new Map(dup ? [[dup.id, dup]] : []), threshold);
  }
}

function duplicateId(e: unknown): string | null {
  if (!(e instanceof ConflictException)) return null;
  const body = e.getResponse() as { code?: string; details?: { existingId?: string } };
  return body.code === 'DUPLICATE_ENTRY' ? (body.details?.existingId ?? null) : null;
}

function toDto(r: ItemWithCapture, dups: Map<string, { id: string; term: string }>, threshold: number) {
  const confidence = (r.confidence ?? {}) as { category?: number; term?: number };
  const min = minConfidence(confidence);
  return {
    id: r.id,
    captureId: r.captureId,
    status: r.status.toLowerCase() as 'pending' | 'approved' | 'rejected',
    category: r.category,
    term: r.term,
    data: r.data as Record<string, unknown>,
    sentence: r.sentence,
    confidence,
    lowConfidence: min !== undefined && min < LOW_CONFIDENCE,
    /** Every scored field reaches the learner's threshold (smart mode groups these). */
    confident: isConfident(confidence, threshold),
    source: r.source as 'capture' | 'quick_add',
    autoApproved: r.autoApproved,
    userEdited: r.userEdited,
    fieldSources: parseFieldSources(r.fieldSources),
    collectionIds: r.collectionIds,
    sourceTitle: r.capture?.sourceTitle ?? null,
    duplicateOf: r.duplicateOfId ? (dups.get(r.duplicateOfId) ?? null) : null,
    entryId: r.entryId,
    createdAt: r.createdAt.toISOString(),
  };
}
