import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SourceKind } from '@prisma/client';
import {
  COLLECTION_MAX_DEPTH,
  COLLECTIONS_PER_USER_MAX,
  OCCURRENCES_PER_ENTRY_MAX,
  type CollectionDto,
  type CreateCollectionInput,
  type CreateOccurrenceInput,
  type UpdateCollectionInput,
} from '@vocab/shared';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
type Db = PrismaService | Tx;

const notFound = () => new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
const entryNotFound = () => new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });

/** Prisma filter for a collection and everything under it. */
export function subtreeWhere(userId: string, path: string): Prisma.CollectionWhereInput {
  return { userId, OR: [{ path }, { path: { startsWith: `${path}/` } }] };
}

/**
 * Collections (D-049): nestable, user-owned folders of entries. The tree is a materialized
 * path ("rootId/childId/…"); every structural change takes a per-user advisory lock so moves,
 * creates and reorders never interleave. Entries are only ever linked, never copied or deleted.
 */
@Injectable()
export class CollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, includeArchived: boolean): Promise<CollectionDto[]> {
    const all = await this.prisma.collection.findMany({
      where: { userId },
      orderBy: [{ depth: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
    });
    // Without archived ones, a collection under an archived collection is hidden too.
    const archived = all.filter((c) => c.archivedAt).map((c) => c.path);
    const rows = includeArchived ? all : all.filter((c) => !archived.some((p) => c.path === p || c.path.startsWith(`${p}/`)));
    if (rows.length === 0) return [];
    const direct = await this.prisma.$queryRaw<{ id: string; n: bigint }[]>`
      SELECT ce."collectionId" AS id, COUNT(*) AS n
      FROM "CollectionEntry" ce
      JOIN "Collection" c ON c.id = ce."collectionId" AND c."userId" = ${userId}::uuid
      JOIN "VocabularyEntry" e ON e.id = ce."entryId" AND e."deletedAt" IS NULL
      GROUP BY ce."collectionId"`;
    const total = await this.prisma.$queryRaw<{ id: string; n: bigint }[]>`
      SELECT c.id, COUNT(DISTINCT ce."entryId") AS n
      FROM "Collection" c
      JOIN "Collection" d ON d."userId" = c."userId" AND (d.path = c.path OR d.path LIKE c.path || '/%')
      JOIN "CollectionEntry" ce ON ce."collectionId" = d.id
      JOIN "VocabularyEntry" e ON e.id = ce."entryId" AND e."deletedAt" IS NULL
      WHERE c."userId" = ${userId}::uuid
      GROUP BY c.id`;
    const d = new Map(direct.map((r) => [r.id, Number(r.n)]));
    const t = new Map(total.map((r) => [r.id, Number(r.n)]));
    return rows.map((c) => toDto(c, d.get(c.id) ?? 0, t.get(c.id) ?? 0));
  }

  async get(userId: string, id: string) {
    const c = await this.own(this.prisma, userId, id);
    const ancestorIds = c.path.split('/').slice(0, -1);
    const [ancestors, children, list] = await Promise.all([
      this.prisma.collection.findMany({ where: { userId, id: { in: ancestorIds } }, select: { id: true, name: true, path: true } }),
      this.prisma.collection.findMany({ where: { userId, parentId: id }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] }),
      this.list(userId, true),
    ]);
    const counts = new Map(list.map((x) => [x.id, x]));
    const byCategory = await this.prisma.$queryRaw<{ slug: string; status: string; n: bigint }[]>`
      SELECT vc.slug, e.status::text AS status, COUNT(DISTINCT e.id) AS n
      FROM "Collection" d
      JOIN "CollectionEntry" ce ON ce."collectionId" = d.id
      JOIN "VocabularyEntry" e ON e.id = ce."entryId" AND e."deletedAt" IS NULL
      JOIN "VocabularyCategory" vc ON vc.id = e."categoryId"
      WHERE d."userId" = ${userId}::uuid AND (d.path = ${c.path} OR d.path LIKE ${`${c.path}/%`})
      GROUP BY vc.slug, e.status`;
    const stats = { byCategory: {} as Record<string, number>, byStatus: {} as Record<string, number> };
    for (const r of byCategory) {
      stats.byCategory[r.slug] = (stats.byCategory[r.slug] ?? 0) + Number(r.n);
      stats.byStatus[r.status.toLowerCase()] = (stats.byStatus[r.status.toLowerCase()] ?? 0) + Number(r.n);
    }
    const self = counts.get(c.id);
    return {
      ...toDto(c, self?.entryCount ?? 0, self?.totalCount ?? 0),
      breadcrumbs: ancestorIds.map((aid) => ancestors.find((a) => a.id === aid)).filter(Boolean).map((a) => ({ id: a!.id, name: a!.name })),
      children: children.map((ch) => {
        const x = counts.get(ch.id);
        return toDto(ch, x?.entryCount ?? 0, x?.totalCount ?? 0);
      }),
      stats,
    };
  }

  async create(userId: string, input: CreateCollectionInput) {
    const id = await this.prisma.$transaction(async (tx) => {
      await this.lockTree(tx, userId);
      if ((await tx.collection.count({ where: { userId } })) >= COLLECTIONS_PER_USER_MAX) {
        throw new BadRequestException({ code: 'COLLECTION_LIMIT', message: `You can have up to ${COLLECTIONS_PER_USER_MAX} collections.` });
      }
      const parent = input.parentId ? await this.own(tx, userId, input.parentId) : null;
      const depth = parent ? parent.depth + 1 : 0;
      if (depth >= COLLECTION_MAX_DEPTH) throw tooDeep();
      const newId = randomUUID();
      const last = await tx.collection.aggregate({ where: { userId, parentId: parent?.id ?? null }, _max: { position: true } });
      await uniqueName(() =>
        tx.collection.create({
          data: {
            id: newId,
            userId,
            parentId: parent?.id ?? null,
            name: input.name,
            description: input.description ?? null,
            icon: input.icon ?? null,
            path: parent ? `${parent.path}/${newId}` : newId,
            depth,
            position: (last._max.position ?? -1) + 1,
          },
        }),
      );
      return newId;
    });
    return this.get(userId, id);
  }

  async update(userId: string, id: string, input: UpdateCollectionInput) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockTree(tx, userId);
      const c = await this.own(tx, userId, id);
      const data: Prisma.CollectionUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.description !== undefined) data.description = input.description;
      if (input.icon !== undefined) data.icon = input.icon;
      const moving = input.parentId !== undefined && input.parentId !== c.parentId;
      if (moving) {
        const parent = input.parentId ? await this.own(tx, userId, input.parentId) : null;
        if (parent && (parent.id === c.id || parent.path.startsWith(`${c.path}/`))) {
          throw new BadRequestException({ code: 'COLLECTION_CYCLE', message: 'A collection can’t be moved inside itself.' });
        }
        const newDepth = parent ? parent.depth + 1 : 0;
        const deepest = await tx.collection.aggregate({ where: subtreeWhere(userId, c.path), _max: { depth: true } });
        if ((deepest._max.depth ?? c.depth) - c.depth + newDepth >= COLLECTION_MAX_DEPTH) throw tooDeep();
        const newPath = parent ? `${parent.path}/${c.id}` : c.id;
        const last = await tx.collection.aggregate({ where: { userId, parentId: parent?.id ?? null }, _max: { position: true } });
        // Rewrite the whole subtree's paths and depths in one statement.
        await tx.$executeRaw`
          UPDATE "Collection"
          SET path = ${newPath}::text || substring(path from ${c.path.length + 1}::int),
              depth = depth + ${newDepth - c.depth}::int
          WHERE "userId" = ${userId}::uuid AND (path = ${c.path} OR path LIKE ${`${c.path}/%`})`;
        data.parent = parent ? { connect: { id: parent.id } } : { disconnect: true };
        data.position = (last._max.position ?? -1) + 1;
      }
      await uniqueName(() => tx.collection.update({ where: { id }, data }));
    });
    return this.get(userId, id);
  }

  async reorder(userId: string, parentId: string | null, orderedIds: string[]) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockTree(tx, userId);
      const siblings = await tx.collection.findMany({ where: { userId, parentId }, select: { id: true } });
      const set = new Set(siblings.map((s) => s.id));
      if (orderedIds.length !== set.size || new Set(orderedIds).size !== orderedIds.length || !orderedIds.every((x) => set.has(x))) {
        throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Send every collection under this parent exactly once.' });
      }
      for (const [i, cid] of orderedIds.entries()) await tx.collection.update({ where: { id: cid }, data: { position: i } });
    });
    return this.list(userId, true);
  }

  async setArchived(userId: string, id: string, archived: boolean, now = new Date()) {
    await this.own(this.prisma, userId, id);
    await this.prisma.collection.update({ where: { id }, data: { archivedAt: archived ? now : null } });
    return this.get(userId, id);
  }

  /** Deletes the collection and its sub-collections. Entries and their history stay in the notebook. */
  async remove(userId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockTree(tx, userId);
      const c = await this.own(tx, userId, id);
      const collections = await tx.collection.count({ where: subtreeWhere(userId, c.path) });
      await tx.collection.delete({ where: { id } });
      return { deletedCollections: collections };
    });
  }

  async addEntries(userId: string, id: string, entryIds: string[]) {
    await this.own(this.prisma, userId, id);
    const ids = await this.ownEntries(userId, entryIds);
    const res = await this.prisma.collectionEntry.createMany({ data: ids.map((entryId) => ({ collectionId: id, entryId })), skipDuplicates: true });
    return { added: res.count };
  }

  async removeEntries(userId: string, id: string, entryIds: string[]) {
    await this.own(this.prisma, userId, id);
    const res = await this.prisma.collectionEntry.deleteMany({ where: { collectionId: id, entryId: { in: entryIds }, entry: { userId } } });
    return { removed: res.count };
  }

  /** Replaces an entry's memberships with exactly these collections. */
  async setEntryCollections(userId: string, entryId: string, collectionIds: string[], db: Db = this.prisma) {
    const entry = await db.vocabularyEntry.findFirst({ where: { id: entryId, userId, deletedAt: null }, select: { id: true } });
    if (!entry) throw entryNotFound();
    const wanted = [...new Set(collectionIds)];
    const owned = await db.collection.findMany({ where: { userId, id: { in: wanted } }, select: { id: true } });
    if (owned.length !== wanted.length) throw notFound();
    await db.collectionEntry.deleteMany({ where: { entryId, collectionId: { notIn: wanted } } });
    await db.collectionEntry.createMany({ data: wanted.map((collectionId) => ({ collectionId, entryId })), skipDuplicates: true });
    return this.entryCollections(userId, entryId, db);
  }

  /** The collections an entry is in, each with its trail of names from the top. */
  async entryCollections(userId: string, entryId: string, db: Db = this.prisma) {
    const memberships = await db.collectionEntry.findMany({ where: { entryId, collection: { userId } }, include: { collection: true } });
    const ancestorIds = [...new Set(memberships.flatMap((m) => m.collection.path.split('/')))];
    const names = new Map((await db.collection.findMany({ where: { userId, id: { in: ancestorIds } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
    return memberships
      .map((m) => ({ id: m.collection.id, name: m.collection.name, icon: m.collection.icon, archived: m.collection.archivedAt !== null, trail: m.collection.path.split('/').map((x) => names.get(x) ?? '') }))
      .sort((a, b) => a.trail.join('/').localeCompare(b.trail.join('/')));
  }

  /** Prisma filter for entries in a collection, optionally including its sub-collections. */
  async entryFilter(userId: string, collectionId: string, nested: boolean): Promise<Prisma.VocabularyEntryWhereInput> {
    const c = await this.own(this.prisma, userId, collectionId);
    return { collections: { some: { collection: nested ? subtreeWhere(userId, c.path) : { id: c.id, userId } } } };
  }

  // ───────────────────────── occurrences ─────────────────────────

  async listOccurrences(userId: string, entryId: string) {
    await this.ownEntries(userId, [entryId], true);
    const rows = await this.prisma.vocabularyOccurrence.findMany({
      where: { userId, entryId },
      include: { source: true, collection: { select: { id: true, name: true } } },
      orderBy: [{ capturedAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toOccurrenceDto);
  }

  async addOccurrence(userId: string, entryId: string, input: CreateOccurrenceInput, db: Db = this.prisma) {
    const entry = await db.vocabularyEntry.findFirst({ where: { id: entryId, userId, deletedAt: null }, select: { id: true } });
    if (!entry) throw entryNotFound();
    if ((await db.vocabularyOccurrence.count({ where: { entryId } })) >= OCCURRENCES_PER_ENTRY_MAX) {
      throw new BadRequestException({ code: 'OCCURRENCE_LIMIT', message: `An entry can keep up to ${OCCURRENCES_PER_ENTRY_MAX} contexts.` });
    }
    if (input.collectionId) await this.own(db, userId, input.collectionId);
    let sourceId: string | null = null;
    if (input.source) {
      const kind = input.source.kind.toUpperCase() as SourceKind;
      const existing = await db.vocabularySource.findFirst({ where: { userId, kind, title: { equals: input.source.title, mode: 'insensitive' } } });
      sourceId = existing?.id ?? (await db.vocabularySource.create({ data: { userId, kind, title: input.source.title, url: input.source.url ?? null } })).id;
    }
    const row = await db.vocabularyOccurrence.create({
      data: {
        userId,
        entryId,
        sourceId,
        collectionId: input.collectionId ?? null,
        sentence: input.sentence ?? null,
        context: input.context ?? null,
        locator: input.locator as Prisma.InputJsonObject,
        url: input.url ?? null,
      },
      include: { source: true, collection: { select: { id: true, name: true } } },
    });
    // Seen in a collection's context: make sure the entry is in that collection too.
    if (input.collectionId) await db.collectionEntry.createMany({ data: [{ collectionId: input.collectionId, entryId }], skipDuplicates: true });
    return toOccurrenceDto(row);
  }

  async removeOccurrence(userId: string, entryId: string, occurrenceId: string) {
    const res = await this.prisma.vocabularyOccurrence.deleteMany({ where: { id: occurrenceId, entryId, userId } });
    if (res.count === 0) throw new NotFoundException({ code: 'OCCURRENCE_NOT_FOUND', message: 'Context not found' });
  }

  async sources(userId: string) {
    const rows = await this.prisma.vocabularySource.findMany({
      where: { userId },
      select: { id: true, kind: true, title: true, url: true, _count: { select: { occurrences: true } } },
      orderBy: { title: 'asc' },
    });
    return rows.map((s) => ({ id: s.id, kind: s.kind.toLowerCase(), title: s.title, url: s.url, occurrences: s._count.occurrences }));
  }

  // ───────────────────────── internals ─────────────────────────

  private async own(db: Db, userId: string, id: string) {
    const c = await db.collection.findFirst({ where: { id, userId } });
    if (!c) throw notFound();
    return c;
  }

  private async ownEntries(userId: string, entryIds: string[], single = false) {
    const unique = [...new Set(entryIds)];
    const rows = await this.prisma.vocabularyEntry.findMany({ where: { id: { in: unique }, userId, deletedAt: null }, select: { id: true } });
    if (rows.length !== unique.length) throw single ? entryNotFound() : new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Some entries were not found' });
    return rows.map((r) => r.id);
  }

  private async lockTree(tx: Tx, userId: string) {
    const key = createHash('sha256').update(`collections|${userId}`).digest().readBigInt64BE(0);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${key})`;
  }
}

type CollectionRow = Prisma.CollectionGetPayload<object>;

function toDto(c: CollectionRow, entryCount: number, totalCount: number): CollectionDto {
  return {
    id: c.id,
    parentId: c.parentId,
    name: c.name,
    description: c.description,
    icon: c.icon,
    depth: c.depth,
    position: c.position,
    archived: c.archivedAt !== null,
    entryCount,
    totalCount,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

type OccurrenceRow = Prisma.VocabularyOccurrenceGetPayload<{ include: { source: true; collection: { select: { id: true; name: true } } } }>;

function toOccurrenceDto(o: OccurrenceRow) {
  return {
    id: o.id,
    sentence: o.sentence,
    context: o.context,
    locator: o.locator,
    url: o.url,
    capturedAt: o.capturedAt.toISOString(),
    source: o.source ? { id: o.source.id, kind: o.source.kind.toLowerCase(), title: o.source.title, url: o.source.url } : null,
    collection: o.collection,
  };
}

function tooDeep() {
  return new BadRequestException({ code: 'COLLECTION_TOO_DEEP', message: `Collections can be nested up to ${COLLECTION_MAX_DEPTH} levels.` });
}

async function uniqueName<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException({ code: 'COLLECTION_NAME_TAKEN', message: 'There’s already a collection with this name here.' });
    }
    if (e instanceof Prisma.PrismaClientUnknownRequestError && /Collection_sibling_name_key/.test(e.message)) {
      throw new ConflictException({ code: 'COLLECTION_NAME_TAKEN', message: 'There’s already a collection with this name here.' });
    }
    throw e;
  }
}
