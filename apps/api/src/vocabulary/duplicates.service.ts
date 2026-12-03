import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  MAX_DUPLICATE_CANDIDATES,
  SIMILARITY_THRESHOLD,
  matchKey,
  normalizeTerm,
  type DuplicateCandidate,
  type DuplicateCheckInput,
} from '@vocab/shared';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../prisma/prisma.service';

const BACKFILL_BATCH = 500;

/**
 * Layered duplicate detection (D-054): exact → variant (match key) → trigram similarity,
 * and on request the AI's advice on the similar short list. Nothing here blocks a save
 * except the existing exact-duplicate rule in the same category.
 */
@Injectable()
export class DuplicatesService implements OnModuleInit {
  private readonly log = new Logger(DuplicatesService.name);
  private trgmSchema?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  onModuleInit() {
    // Fill keys for entries saved before D-054, in the background.
    void this.backfill().catch((e: Error) => this.log.warn(`Match key backfill stopped: ${e.message}`));
  }

  /** Where pg_trgm is installed; its functions are always schema-qualified. */
  private trgm() {
    this.trgmSchema ??= this.prisma
      .$queryRaw<{ s: string }[]>`SELECT n.nspname AS s FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'`
      .then((r) => {
        if (!r[0]) throw new Error('pg_trgm is not installed');
        return r[0].s;
      });
    return this.trgmSchema;
  }

  async backfill() {
    let total = 0;
    for (;;) {
      const rows = await this.prisma.vocabularyEntry.findMany({ where: { matchKey: null }, select: { id: true, term: true }, take: BACKFILL_BATCH });
      if (rows.length === 0) break;
      await this.prisma.$transaction(rows.map((r) => this.prisma.vocabularyEntry.update({ where: { id: r.id }, data: { matchKey: matchKey(r.term) } })));
      total += rows.length;
      if (rows.length < BACKFILL_BATCH) break;
    }
    if (total) this.log.log(`Match keys filled for ${total} entries`);
    return total;
  }

  async find(userId: string, input: Omit<DuplicateCheckInput, 'ai'> & { ai?: boolean }): Promise<DuplicateCandidate[]> {
    const norm = normalizeTerm(input.term);
    const key = matchKey(input.term);
    const out = new Map<string, DuplicateCandidate>();
    const notSelf: Prisma.VocabularyEntryWhereInput = input.excludeId ? { id: { not: input.excludeId } } : {};
    const select = { id: true, term: true, termNormalized: true, matchKey: true, category: { select: { slug: true } } } as const;

    const strong = await this.prisma.vocabularyEntry.findMany({
      where: { userId, deletedAt: null, ...notSelf, OR: [{ termNormalized: norm }, { matchKey: key }] },
      select,
      take: MAX_DUPLICATE_CANDIDATES,
    });
    for (const r of strong) out.set(r.id, { id: r.id, term: r.term, category: r.category.slug, layer: r.termNormalized === norm ? 'exact' : 'variant', score: 1 });

    if (out.size < MAX_DUPLICATE_CANDIDATES && norm.length >= 3) {
      const ns = `"${(await this.trgm()).replace(/"/g, '""')}"`;
      const sim = Prisma.raw(`${ns}.similarity`);
      const similar = await this.prisma.$queryRaw<{ id: string; term: string; slug: string; score: number }[]>`
        SELECT e."id", e."term", c."slug", ${sim}(e."termNormalized", ${norm}::text)::float8 AS score
        FROM "VocabularyEntry" e JOIN "VocabularyCategory" c ON c."id" = e."categoryId"
        WHERE e."userId" = ${userId}::uuid AND e."deletedAt" IS NULL
          AND e."termNormalized" OPERATOR(${Prisma.raw(ns)}.%) ${norm}::text
          AND ${sim}(e."termNormalized", ${norm}::text) >= ${SIMILARITY_THRESHOLD}::float8
          ${input.excludeId ? Prisma.sql`AND e."id" <> ${input.excludeId}::uuid` : Prisma.empty}
        ORDER BY score DESC, e."createdAt" DESC
        LIMIT ${MAX_DUPLICATE_CANDIDATES}::int`;
      for (const r of similar) {
        if (out.size >= MAX_DUPLICATE_CANDIDATES) break;
        if (!out.has(r.id)) out.set(r.id, { id: r.id, term: r.term, category: r.slug, layer: 'similar', score: Math.round(r.score * 100) / 100 });
      }
    }

    // Same category first, then the strongest layer.
    const rank = { exact: 0, variant: 1, similar: 2 } as const;
    const list = [...out.values()].sort(
      (a, b) => Number(b.category === input.category) - Number(a.category === input.category) || rank[a.layer] - rank[b.layer] || b.score - a.score,
    );

    const toJudge = list.filter((c) => c.layer === 'similar');
    if (input.ai && toJudge.length && !this.ai.disabled) {
      const verdicts = await this.ai.judgeDuplicates(userId, input.term, input.category, toJudge.map(({ id, term, category }) => ({ id, term, category })));
      for (const c of toJudge) {
        const v = verdicts.get(c.id);
        if (v) Object.assign(c, { aiSame: v.same, ...(v.reason ? { aiReason: v.reason } : {}) });
      }
    }
    return list;
  }

  /** Exact or variant matches for many terms at once (the inbox), keyed `category:term` and `*:term`. */
  async strongMatches(userId: string, items: { category: string | null; term: string }[]) {
    const map = new Map<string, string>();
    const norms = [...new Set(items.map((i) => normalizeTerm(i.term)))];
    const keys = [...new Set(items.map((i) => matchKey(i.term)))];
    if (norms.length === 0) return map;
    const rows = await this.prisma.vocabularyEntry.findMany({
      where: { userId, deletedAt: null, OR: [{ termNormalized: { in: norms } }, { matchKey: { in: keys } }] },
      select: { id: true, termNormalized: true, matchKey: true, category: { select: { slug: true } } },
      orderBy: { createdAt: 'asc' },
    });
    for (const i of items) {
      const n = normalizeTerm(i.term);
      const k = matchKey(i.term);
      const pick = (cat: string | null) =>
        rows.find((r) => r.termNormalized === n && (!cat || r.category.slug === cat)) ?? rows.find((r) => r.matchKey === k && (!cat || r.category.slug === cat));
      const hit = pick(i.category);
      if (hit) map.set(`${i.category ?? '*'}:${n}`, hit.id);
    }
    return map;
  }
}
