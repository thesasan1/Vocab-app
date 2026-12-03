import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { EntryStatus, Prisma, type ReviewSchedule, type LearningCycle, type VocabularyCategory, type VocabularyEntry } from '@prisma/client';
import { toLocalDate } from '@vocab/learning-engine';
import {
  buildSearchText,
  CATEGORIES,
  categoryFields,
  normalizeTerm,
  TERM_MAX,
  validateEntryData,
  type CategorySlug,
  type CreateEntryArgs,
  type ListEntriesQuery,
  type UpdateEntryInput,
  matchKey,
  mergeEntryData,
  parseFieldSources,
  sourcesOnCreate,
  sourcesOnUpdate,
  type FieldChange,
  type FieldSources,
} from '@vocab/shared';
import { createHash } from 'node:crypto';
import { seedCategories } from '../categories/categories.seed';
import { BillingService } from '../billing/billing.service';
import { CollectionsService } from '../collections/collections.service';
import { LearningService } from '../learning/learning.service';
import { fromDbDate } from '../learning/mappers';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
type EntryRow = VocabularyEntry & {
  category: VocabularyCategory;
  tags: { tag: { name: string } }[];
  schedule: (ReviewSchedule & { cycle: Pick<LearningCycle, 'kind' | 'isRecovery'> }) | null;
};

const entryInclude = {
  category: true,
  tags: { include: { tag: { select: { name: true } } } },
  schedule: { include: { cycle: { select: { kind: true, isRecovery: true } } } },
} satisfies Prisma.VocabularyEntryInclude;

const ORDER: Record<ListEntriesQuery['sort'], Prisma.VocabularyEntryOrderByWithRelationInput[]> = {
  created_desc: [{ createdAt: 'desc' }, { id: 'desc' }],
  created_asc: [{ createdAt: 'asc' }, { id: 'asc' }],
  updated_desc: [{ updatedAt: 'desc' }, { id: 'desc' }],
  term_asc: [{ termNormalized: 'asc' }, { id: 'asc' }],
  term_desc: [{ termNormalized: 'desc' }, { id: 'desc' }],
};

const notFound = () => new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });

/**
 * The vocabulary notebook. Every query is scoped to the caller's userId, and
 * deleted entries are invisible. Creating an entry starts its first learning
 * cycle in the same transaction (AGENTS.md §8): an entry never exists without one.
 */
@Injectable()
export class VocabularyService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly learning: LearningService,
    private readonly billing: BillingService,
    private readonly collections: CollectionsService,
  ) {}

  async onModuleInit() {
    await seedCategories(this.prisma);
  }

  categories() {
    return CATEGORIES.map((c) => ({ ...c, fields: categoryFields(c.slug) }));
  }

  async create(userId: string, input: CreateEntryArgs & { fieldSources?: FieldSources }, now = new Date()) {
    // The inbox passes the provenance it tracked; a direct save compares data with the AI proposals.
    const fieldSources = input.fieldSources ? pick(input.fieldSources, input.data) : sourcesOnCreate(input.data as Record<string, unknown>, (input.aiValues ?? {}) as Record<string, unknown>);
    const termNormalized = normalizeTerm(input.term);
    const tags = unique(input.tags ?? []);
    const id = await this.prisma.$transaction(async (tx) => {
      const category = await tx.vocabularyCategory.findUniqueOrThrow({ where: { slug: input.category } });
      await this.lockTerm(tx, userId, category.id, termNormalized);
      await this.assertNoDuplicate(tx, userId, category.id, termNormalized);
      await this.billing.assertCanAddEntry(userId, now, tx);
      const timezone = await this.learning.timezoneFor(userId, tx);
      const entry = await tx.vocabularyEntry.create({
        data: {
          userId,
          categoryId: category.id,
          term: input.term,
          termNormalized,
          matchKey: matchKey(input.term),
          searchText: buildSearchText(input.term, input.data, tags),
          data: input.data as Prisma.InputJsonObject,
          fieldSources: fieldSources as Prisma.InputJsonObject,
          dataSchemaVersion: category.schemaVersion,
          createdAt: now,
        },
      });
      await this.setTags(tx, userId, entry.id, tags);
      if (input.collectionIds?.length) await this.collections.setEntryCollections(userId, entry.id, input.collectionIds, tx);
      await this.learning.startInitialCycle(tx, { userId, entryId: entry.id, createdAt: now, timezone });
      return entry.id;
    });
    return this.get(userId, id, now);
  }

  async get(userId: string, id: string, now = new Date()) {
    const row = await this.prisma.vocabularyEntry.findFirst({ where: { id, userId, deletedAt: null }, include: entryInclude });
    if (!row) throw notFound();
    const [collections, occurrenceCount] = await Promise.all([this.collections.entryCollections(userId, id), this.prisma.vocabularyOccurrence.count({ where: { entryId: id, userId } })]);
    return { ...toEntryDto(row, toLocalDate(now, await this.learning.timezoneFor(userId))), collections, occurrenceCount };
  }

  async list(userId: string, q: ListEntriesQuery, now = new Date()) {
    const where: Prisma.VocabularyEntryWhereInput = { userId, deletedAt: null };
    const and: Prisma.VocabularyEntryWhereInput[] = [];
    if (q.q) and.push({ searchText: { contains: normalizeTerm(q.q) } });
    if (q.category?.length) and.push({ category: { slug: { in: q.category } } });
    if (q.status?.length) and.push({ status: { in: q.status.map((s) => s.toUpperCase() as EntryStatus) } });
    if (q.tag?.length) and.push(...q.tag.map((name) => ({ tags: { some: { tag: { name } } } })));
    if (q.collectionId) and.push(await this.collections.entryFilter(userId, q.collectionId, q.nested));
    if (q.collection === 'archive') and.push({ status: EntryStatus.ARCHIVED });
    if (q.collection === 'active') and.push({ status: { not: EntryStatus.ARCHIVED } });
    if (and.length) where.AND = and;

    let cursorId: string | undefined;
    if (q.cursor) {
      cursorId = decodeCursor(q.cursor);
      const exists = cursorId && (await this.prisma.vocabularyEntry.count({ where: { id: cursorId, userId } }));
      if (!exists) throw new BadRequestException({ code: 'INVALID_CURSOR', message: 'Invalid cursor' });
    }

    const rows = await this.prisma.vocabularyEntry.findMany({
      where,
      include: entryInclude,
      orderBy: ORDER[q.sort],
      take: q.limit + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });
    const page = rows.slice(0, q.limit);
    const today = toLocalDate(now, await this.learning.timezoneFor(userId));
    return {
      items: page.map((r) => toEntryDto(r, today)),
      nextCursor: rows.length > q.limit ? encodeCursor(page[page.length - 1]!.id) : null,
    };
  }

  async update(userId: string, id: string, input: UpdateEntryInput, now = new Date()) {
    await this.prisma.$transaction(async (tx) => {
      const entry = await tx.vocabularyEntry.findFirst({ where: { id, userId, deletedAt: null }, include: { category: true, tags: { include: { tag: true } } } });
      if (!entry) throw notFound();
      const slug = entry.category.slug as CategorySlug;
      const changed: string[] = [];
      const changes: FieldChange[] = [];
      const data: Prisma.VocabularyEntryUpdateInput = {};

      let term = entry.term;
      if (input.term !== undefined && input.term !== entry.term) {
        if (input.term.length > TERM_MAX[slug]) {
          throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'term', message: `At most ${TERM_MAX[slug]} characters` }] });
        }
        const termNormalized = normalizeTerm(input.term);
        if (termNormalized !== entry.termNormalized) {
          await this.lockTerm(tx, userId, entry.categoryId, termNormalized);
          await this.assertNoDuplicate(tx, userId, entry.categoryId, termNormalized, entry.id);
        }
        changes.push({ field: 'term', from: entry.term, to: input.term });
        term = input.term;
        Object.assign(data, { term, termNormalized, matchKey: matchKey(term) });
        changed.push('term');
      }

      let entryData: unknown = entry.data;
      if (input.data !== undefined) {
        entryData = validateEntryData(slug, input.data);
        // Provenance (D-053): edits never pass as AI output; a field the AI filled in this edit is `ai`.
        const r = sourcesOnUpdate(entry.data as Record<string, unknown>, entryData as Record<string, unknown>, parseFieldSources(entry.fieldSources), (input.aiValues ?? {}) as Record<string, unknown>);
        if (r.changes.length) {
          data.data = entryData as Prisma.InputJsonObject;
          data.fieldSources = r.sources as Prisma.InputJsonObject;
          changes.push(...r.changes);
          changed.push('data');
        }
      }

      let tags = entry.tags.map((t) => t.tag.name);
      if (input.tags !== undefined) {
        const next = unique(input.tags);
        if (next.join('\n') !== [...tags].sort().join('\n')) changed.push('tags');
        tags = next;
        await tx.entryTag.deleteMany({ where: { entryId: id } });
        await this.setTags(tx, userId, id, tags);
      }

      if (changed.length === 0) return;
      data.searchText = buildSearchText(term, entryData, tags);
      await tx.vocabularyEntry.update({ where: { id }, data });
      // The edit history keeps what each field was and became (append-only, D-053).
      await tx.entryEvent.create({ data: { userId, entryId: id, type: 'ENTRY_EDITED', data: { fields: changed, changes } as unknown as Prisma.InputJsonObject, occurredAt: now } });
    });
    return this.get(userId, id, now);
  }

  /**
   * Soft delete: the entry leaves the notebook and the review queue, but its
   * append-only learning history is kept (AGENTS.md §11, D-017).
   */
  async remove(userId: string, id: string) {
    const r = await this.prisma.vocabularyEntry.updateMany({ where: { id, userId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (r.count === 0) throw notFound();
  }

  /**
   * Merges `sourceId` into `id` (D-055). The target keeps its term, category and review
   * schedule; its empty fields are filled from the source (never overwritten); the source's
   * contexts, collections, tags and inbox links move over; the source leaves the notebook
   * (soft delete) with its own append-only history kept. Both entries get an ENTRY_MERGED event.
   */
  async merge(userId: string, id: string, sourceId: string, now = new Date()) {
    if (id === sourceId) throw new BadRequestException({ code: 'MERGE_SAME_ENTRY', message: 'Choose a different entry to merge' });
    await this.prisma.$transaction(async (tx) => {
      const [target, source] = await Promise.all(
        [id, sourceId].map((eid) => tx.vocabularyEntry.findFirst({ where: { id: eid, userId, deletedAt: null }, include: { category: true, tags: { include: { tag: { select: { name: true } } } } } })),
      );
      if (!target || !source) throw notFound();
      // Claim the source first so two merges of the same entry cannot both succeed.
      const claim = await tx.vocabularyEntry.updateMany({ where: { id: sourceId, userId, deletedAt: null }, data: { deletedAt: now } });
      if (claim.count === 0) throw notFound();

      const slug = target.category.slug as CategorySlug;
      const merged = mergeEntryData(target.data as Record<string, unknown>, source.data as Record<string, unknown>, categoryFields(slug));
      let data = target.data as Record<string, unknown>;
      let filled: string[] = [];
      try {
        data = validateEntryData(slug, merged.data) as Record<string, unknown>;
        filled = merged.filled;
      } catch {
        // A value that does not fit the target's category is left on the source.
      }
      const sources = parseFieldSources(target.fieldSources);
      const fromSource = parseFieldSources(source.fieldSources);
      for (const f of filled) {
        if (fromSource[f]) sources[f] = fromSource[f];
        else delete sources[f];
      }

      const tags = [...new Set([...target.tags, ...source.tags].map((t) => t.tag.name))];
      const moved = await tx.vocabularyOccurrence.updateMany({ where: { entryId: sourceId, userId }, data: { entryId: id } });
      const memberships = await tx.collectionEntry.findMany({ where: { entryId: sourceId }, select: { collectionId: true } });
      if (memberships.length) {
        await tx.collectionEntry.createMany({ data: memberships.map((m) => ({ collectionId: m.collectionId, entryId: id })), skipDuplicates: true });
        await tx.collectionEntry.deleteMany({ where: { entryId: sourceId } });
      }
      const sourceTagIds = (await tx.entryTag.findMany({ where: { entryId: sourceId }, select: { tagId: true } })).map((t) => t.tagId);
      if (sourceTagIds.length) await tx.entryTag.createMany({ data: sourceTagIds.map((tagId) => ({ entryId: id, tagId })), skipDuplicates: true });
      await tx.inboxItem.updateMany({ where: { userId, entryId: sourceId }, data: { entryId: id } });
      await tx.inboxItem.updateMany({ where: { userId, duplicateOfId: sourceId }, data: { duplicateOfId: id } });

      await tx.vocabularyEntry.update({
        where: { id },
        data: { data: data as Prisma.InputJsonObject, fieldSources: sources as Prisma.InputJsonObject, searchText: buildSearchText(target.term, data, tags) },
      });
      const fromRef = { id: sourceId, term: source.term, category: source.category.slug };
      await tx.entryEvent.create({ data: { userId, entryId: id, type: 'ENTRY_MERGED', data: { mergedFrom: fromRef, filled, contexts: moved.count } as Prisma.InputJsonObject, occurredAt: now } });
      await tx.entryEvent.create({ data: { userId, entryId: sourceId, type: 'ENTRY_MERGED', data: { mergedInto: { id, term: target.term, category: slug } } as Prisma.InputJsonObject, occurredAt: now } });
    });
    return this.get(userId, id, now);
  }

  async history(userId: string, id: string) {
    const exists = await this.prisma.vocabularyEntry.count({ where: { id, userId, deletedAt: null } });
    if (!exists) throw notFound();
    return this.learning.history(userId, id);
  }

  async tags(userId: string) {
    const tags = await this.prisma.tag.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: { name: true, _count: { select: { entries: { where: { entry: { deletedAt: null } } } } } },
    });
    return tags.filter((t) => t._count.entries > 0).map((t) => ({ name: t.name, count: t._count.entries }));
  }

  // ───────────────────────── internals ─────────────────────────

  /** Serialises concurrent creates/renames of the same term so duplicate checks cannot race. */
  private async lockTerm(tx: Tx, userId: string, categoryId: string, termNormalized: string) {
    const key = createHash('sha256').update(`${userId}|${categoryId}|${termNormalized}`).digest().readBigInt64BE(0);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${key})`;
  }

  private async assertNoDuplicate(tx: Tx, userId: string, categoryId: string, termNormalized: string, exceptId?: string) {
    const existing = await tx.vocabularyEntry.findFirst({
      where: { userId, categoryId, termNormalized, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({ code: 'DUPLICATE_ENTRY', message: 'This entry is already in your notebook', details: { existingId: existing.id } });
    }
  }

  private async setTags(tx: Tx, userId: string, entryId: string, names: string[]) {
    for (const name of names) {
      const tag = await tx.tag.upsert({ where: { userId_name: { userId, name } }, update: {}, create: { userId, name } });
      await tx.entryTag.create({ data: { entryId, tagId: tag.id } });
    }
  }
}

function toEntryDto(e: EntryRow, today: string) {
  const s = e.schedule;
  return {
    id: e.id,
    category: e.category.slug,
    term: e.term,
    data: e.data,
    fieldSources: parseFieldSources(e.fieldSources),
    tags: e.tags.map((t) => t.tag.name).sort(),
    status: e.status.toLowerCase(),
    collection: e.status === 'ARCHIVED' ? 'archive' : 'active',
    nextReview: s
      ? {
          dueOn: fromDbDate(s.dueOn),
          targetOn: fromDbDate(s.targetOn),
          stage: s.stage,
          kind: s.kind.toLowerCase(),
          cycleKind: s.cycle.kind.toLowerCase(),
          isRecovery: s.cycle.isRecovery,
          isDue: fromDbDate(s.dueOn) <= today,
          isOverdue: fromDbDate(s.dueOn) < today,
        }
      : null,
    // Eligible = a completed active cycle awaiting confirmation (status MASTERED); once archived it no longer applies.
    masteryEligible: e.status === 'MASTERED',
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

const unique = (xs: string[]) => [...new Set(xs)].sort();
const encodeCursor = (id: string) => Buffer.from(id).toString('base64url');
function decodeCursor(c: string): string | undefined {
  const id = Buffer.from(c, 'base64url').toString();
  return /^[0-9a-f-]{36}$/i.test(id) ? id : undefined;
}

/** Keeps the sources of fields that still have a value. */
function pick(sources: FieldSources, data: unknown): FieldSources {
  const d = (data ?? {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(sources).filter(([k]) => d[k] !== undefined && d[k] !== null && d[k] !== ''));
}
