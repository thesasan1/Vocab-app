import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type InboxItem } from '@prisma/client';
import { categoryDataSchemas, minConfidence, LOW_CONFIDENCE, normalizeTerm, type CategorySlug, type ListInboxQuery, type UpdateInboxItemInput } from '@vocab/shared';
import { CollectionsService } from '../collections/collections.service';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { CaptureService } from './capture.service';

const notFound = () => new NotFoundException({ code: 'INBOX_ITEM_NOT_FOUND', message: 'Inbox item not found' });
const decided = () => new ConflictException({ code: 'INBOX_ALREADY_DECIDED', message: 'This item was already approved or rejected' });

type ItemWithCapture = InboxItem & { capture: { sourceTitle: string | null; collectionId: string | null } | null };

/**
 * The Learning Inbox (D-051): candidates wait here until the learner edits, approves or
 * rejects them. Approval goes through the normal entry creation (duplicate check, plan
 * limit, first review cycle); nothing is added behind the learner's back.
 */
@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vocabulary: VocabularyService,
    private readonly collections: CollectionsService,
    private readonly capture: CaptureService,
  ) {}

  async list(userId: string, q: ListInboxQuery) {
    const status = q.status.toUpperCase() as InboxItem['status'];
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
    return { counts: { pending }, items: rows.map((r) => toDto(r, dupById)) };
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
      try {
        const entry = await this.vocabulary.create(userId, { category, term: item.term, data: categoryDataSchemas[category].parse(item.data), collectionIds: live } as never, now);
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
    return toDto(r, new Map(dup ? [[dup.id, dup]] : []));
  }
}

function duplicateId(e: unknown): string | null {
  if (!(e instanceof ConflictException)) return null;
  const body = e.getResponse() as { code?: string; details?: { existingId?: string } };
  return body.code === 'DUPLICATE_ENTRY' ? (body.details?.existingId ?? null) : null;
}

function toDto(r: ItemWithCapture, dups: Map<string, { id: string; term: string }>) {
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
    userEdited: r.userEdited,
    collectionIds: r.collectionIds,
    sourceTitle: r.capture?.sourceTitle ?? null,
    duplicateOf: r.duplicateOfId ? (dups.get(r.duplicateOfId) ?? null) : null,
    entryId: r.entryId,
    createdAt: r.createdAt.toISOString(),
  };
}
