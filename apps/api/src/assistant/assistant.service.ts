import { BadRequestException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ASSISTANT_APP_TOOLS,
  ASSISTANT_CHANGE_TOOLS,
  ASSISTANT_PAGES,
  ASSISTANT_READ_TOOLS,
  normalizeTerm,
  type AssistantCall,
  type AssistantCard,
  type AssistantContext,
  type AssistantMessageInput,
  type AssistantTool,
  type AssistantToolArgs,
  type CategorySlug,
} from '@vocab/shared';
import { AiService } from '../ai/ai.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { CollectionsService } from '../collections/collections.service';
import { retention } from '../analytics/stats';
import { PracticeService } from '../practice/practice.service';
import type { Mode } from '../practice/quiz';
import { PrismaService } from '../prisma/prisma.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';

const HISTORY = 8;
const conversationNotFound = () => new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found' });
const actionNotFound = () => new NotFoundException({ code: 'ACTION_NOT_FOUND', message: 'Action not found' });

type Lang = 'en' | 'fa';
type CollectionRef = { id: string; name: string; path: string; entryCount: number };

/**
 * The learning assistant (D-059). The model plans; this service is the tool layer: it checks every
 * id against the learner's own data, runs read tools through the app's services, turns changes into
 * proposals the learner confirms, and records each tool call in AssistantAction (the audit trail).
 */
@Injectable()
export class AssistantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly vocabulary: VocabularyService,
    private readonly collections: CollectionsService,
    private readonly analytics: AnalyticsService,
    private readonly practice: PracticeService,
  ) {}

  async send(userId: string, input: AssistantMessageInput, now = new Date()) {
    const conversation = input.conversationId
      ? await this.prisma.assistantConversation.findFirst({ where: { id: input.conversationId, userId } })
      : null;
    if (input.conversationId && !conversation) throw conversationNotFound();
    // Quota first, so a learner at the limit doesn't collect unanswered messages.
    await this.ai.assertCanUseAi(userId, now);

    const lang: Lang = input.language;
    const tree = await this.collectionRefs(userId);
    const page = await this.pageContext(userId, input.context, tree);
    const history = conversation
      ? (await this.prisma.assistantMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: 'desc' }, take: HISTORY })).reverse().map((m) => ({ role: m.role === 'USER' ? ('user' as const) : ('assistant' as const), content: m.content.slice(0, 1500) }))
      : [];
    const modelInput = { language: lang, message: input.message, history, page, collections: tree.map(({ id, name, path }) => ({ id, name, path })) };

    const plan = await this.ai.assistantStep(userId, modelInput, now);

    const convo =
      conversation ?? (await this.prisma.assistantConversation.create({ data: { userId, title: input.message.replace(/\s+/g, ' ').slice(0, 80) } }));
    const userMessage = await this.prisma.assistantMessage.create({
      data: { conversationId: convo.id, role: 'USER', content: input.message, context: (input.context ?? Prisma.JsonNull) as Prisma.InputJsonValue, createdAt: now },
    });

    const cards: AssistantCard[] = [];
    const results: { tool: string; result: unknown }[] = [];
    const audit: { tool: AssistantTool; args: unknown; status: 'EXECUTED' | 'PROPOSED' | 'FAILED'; summary?: string; result?: unknown; error?: string }[] = [];
    for (const call of plan.calls) {
      try {
        if (ASSISTANT_READ_TOOLS.includes(call.tool)) {
          const { card, result } = await this.read(userId, call, lang, tree, now);
          cards.push(card);
          results.push({ tool: call.tool, result });
          audit.push({ tool: call.tool, args: call.args, status: 'EXECUTED', result: { count: countOf(result) } });
        } else if (ASSISTANT_CHANGE_TOOLS.includes(call.tool)) {
          const summary = await this.describeChange(userId, call, tree);
          audit.push({ tool: call.tool, args: call.args, status: 'PROPOSED', summary });
        } else if (ASSISTANT_APP_TOOLS.includes(call.tool)) {
          cards.push(appCard(call));
          audit.push({ tool: call.tool, args: call.args, status: 'EXECUTED' });
        } else {
          cards.push(this.link(call, tree));
          audit.push({ tool: call.tool, args: call.args, status: 'EXECUTED' });
        }
      } catch (e) {
        audit.push({ tool: call.tool, args: call.args, status: 'FAILED', error: errorCode(e) });
      }
    }

    let reply = plan.reply;
    if (plan.followUp && results.length) {
      try {
        const answer = await this.ai.assistantStep(userId, { ...modelInput, results }, now);
        if (answer.reply) reply = answer.reply;
      } catch (e) {
        if (e instanceof HttpException && e.getStatus() === 402) {
          /* At the plan limit after the first step: keep the first reply and the results. */
        } else if (!(e instanceof HttpException)) throw e;
      }
    }
    if (!reply) reply = lang === 'fa' ? 'انجام شد.' : 'Here you go.';

    const assistantMessage = await this.prisma.assistantMessage.create({
      data: { conversationId: convo.id, role: 'ASSISTANT', content: reply, createdAt: new Date(now.getTime() + 1) },
    });
    for (const a of audit) {
      const row = await this.prisma.assistantAction.create({
        data: {
          userId,
          conversationId: convo.id,
          messageId: assistantMessage.id,
          tool: a.tool,
          args: a.args as Prisma.InputJsonValue,
          status: a.status,
          summary: a.summary ?? null,
          result: (a.result ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          error: a.error ?? null,
          createdAt: now,
          decidedAt: a.status === 'PROPOSED' ? null : now,
        },
      });
      if (a.status === 'PROPOSED') cards.push({ type: 'action', actionId: row.id, tool: a.tool, summary: a.summary! });
    }
    const saved = await this.prisma.assistantMessage.update({ where: { id: assistantMessage.id }, data: { cards: cards as unknown as Prisma.InputJsonValue } });
    await this.prisma.assistantConversation.update({ where: { id: convo.id }, data: { updatedAt: now } });

    return {
      conversation: { id: convo.id, title: convo.title },
      mock: plan.mock,
      messages: await this.toDtos(userId, [userMessage, saved]),
    };
  }

  async conversations(userId: string) {
    const rows = await this.prisma.assistantConversation.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take: 30 });
    return { items: rows.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString() })) };
  }

  async conversation(userId: string, id: string) {
    const c = await this.prisma.assistantConversation.findFirst({ where: { id, userId } });
    if (!c) throw conversationNotFound();
    const messages = await this.prisma.assistantMessage.findMany({ where: { conversationId: id }, orderBy: { createdAt: 'asc' }, take: 200 });
    return { id: c.id, title: c.title, messages: await this.toDtos(userId, messages) };
  }

  /** Deletes the messages; the audit trail of actions stays (its conversation link becomes empty). */
  async deleteConversation(userId: string, id: string) {
    const { count } = await this.prisma.assistantConversation.deleteMany({ where: { id, userId } });
    if (!count) throw conversationNotFound();
    await this.prisma.assistantAction.updateMany({ where: { userId, conversationId: null, status: 'PROPOSED' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
  }

  /** Runs a proposed change through the app's own services, once. */
  async confirm(userId: string, id: string, now = new Date()) {
    const action = await this.prisma.assistantAction.findFirst({ where: { id, userId } });
    if (!action) throw actionNotFound();
    if (action.status !== 'PROPOSED') throw new BadRequestException({ code: 'ACTION_DECIDED', message: 'This action was already handled' });
    // Claim it first so a double tap can't run it twice.
    const claimed = await this.prisma.assistantAction.updateMany({ where: { id, status: 'PROPOSED' }, data: { status: 'EXECUTED', decidedAt: now } });
    if (!claimed.count) throw new BadRequestException({ code: 'ACTION_DECIDED', message: 'This action was already handled' });
    const call = { tool: action.tool, args: action.args } as AssistantCall;
    try {
      const result = await this.execute(userId, call, now);
      const row = await this.prisma.assistantAction.update({ where: { id }, data: { result: result as Prisma.InputJsonValue } });
      return this.actionDto(row);
    } catch (e) {
      const row = await this.prisma.assistantAction.update({ where: { id }, data: { status: 'FAILED', error: errorCode(e) } });
      return this.actionDto(row);
    }
  }

  async cancel(userId: string, id: string, now = new Date()) {
    const action = await this.prisma.assistantAction.findFirst({ where: { id, userId } });
    if (!action) throw actionNotFound();
    if (action.status !== 'PROPOSED') throw new BadRequestException({ code: 'ACTION_DECIDED', message: 'This action was already handled' });
    const row = await this.prisma.assistantAction.update({ where: { id }, data: { status: 'CANCELLED', decidedAt: now } });
    return this.actionDto(row);
  }

  // ---- tools ---------------------------------------------------------------------------------

  private async read(userId: string, call: AssistantCall, lang: Lang, tree: CollectionRef[], now: Date): Promise<{ card: AssistantCard; result: unknown }> {
    switch (call.tool) {
      case 'search_vocabulary': {
        const a = call.args;
        const where: Prisma.VocabularyEntryWhereInput = { userId, deletedAt: null };
        const and: Prisma.VocabularyEntryWhereInput[] = [];
        if (a.query) and.push({ searchText: { contains: normalizeTerm(a.query) } });
        if (a.category) and.push({ category: { slug: a.category } });
        if (a.status) and.push({ status: a.status.toUpperCase() as never });
        if (a.collectionId) {
          this.collectionOf(tree, a.collectionId);
          and.push(await this.collections.entryFilter(userId, a.collectionId, true));
        }
        if (a.notReviewedDays) {
          const cutoff = new Date(now.getTime() - a.notReviewedDays * 86_400_000);
          and.push({ createdAt: { lt: cutoff } }, { attempts: { none: { reviewedAt: { gte: cutoff } } } }, { status: { not: 'ARCHIVED' } });
        }
        if (and.length) where.AND = and;
        const [total, rows] = await Promise.all([
          this.prisma.vocabularyEntry.count({ where }),
          this.prisma.vocabularyEntry.findMany({ where, include: { category: true }, orderBy: { createdAt: 'desc' }, take: a.limit }),
        ]);
        const items = rows.map((r) => ({ id: r.id, term: r.term, category: r.category.slug, status: r.status.toLowerCase(), meaning: meaningOf(r.data, lang) }));
        return { card: { type: 'entries', title: titleFor(a, tree), total, items }, result: { total, items } };
      }
      case 'search_collections': {
        const q = call.args.query?.toLowerCase();
        const items = tree.filter((c) => !q || c.path.toLowerCase().includes(q)).slice(0, 30);
        return { card: { type: 'collections', items }, result: { items } };
      }
      case 'learning_summary': {
        const s = await this.analytics.summary(userId, now);
        const card: AssistantCard = { type: 'summary', streak: s.streak.current, total: s.entries.total, dueToday: s.dueToday, reviews30: s.last30.reviews, retention30: s.last30.retention };
        return { card, result: { ...card, byCategory: s.entries.byCategory, retentionByCategory: s.retentionByCategory } };
      }
      case 'difficult_items': {
        const s = await this.analytics.summary(userId, now);
        const items = s.hardest.slice(0, call.args.limit).map((h) => ({ id: h.entryId, term: h.term, category: h.category, forgotten: h.forgotten, difficult: h.difficult }));
        return { card: { type: 'difficult', items }, result: { items } };
      }
      case 'review_insights': {
        const days = call.args.days;
        const rows = await this.prisma.reviewAttempt.findMany({
          where: { userId, reviewedAt: { gte: new Date(now.getTime() - days * 86_400_000) }, entry: { deletedAt: null } },
          select: { outcome: true, reviewedAt: true, reviewedOn: true, entry: { select: { id: true, term: true, category: { select: { slug: true } } } } },
          orderBy: { reviewedAt: 'desc' },
          take: 2000,
        });
        const tally = (list: typeof rows) => {
          const n = (o: string) => list.filter((r) => r.outcome === o).length;
          return { attempts: list.length, retention: retention(n('REMEMBERED'), n('DIFFICULT'), n('FORGOTTEN')) };
        };
        const slugs = [...new Set(rows.map((r) => r.entry.category.slug))];
        const byCategory = slugs.map((category) => ({ category, ...tally(rows.filter((r) => r.entry.category.slug === category)) }));
        const misses = new Map<string, { id: string; term: string; misses: number }>();
        for (const r of rows) {
          if (r.outcome === 'REMEMBERED') continue;
          const m = misses.get(r.entry.id) ?? { id: r.entry.id, term: r.entry.term, misses: 0 };
          m.misses += r.outcome === 'FORGOTTEN' ? 2 : 1;
          misses.set(r.entry.id, m);
        }
        const repeated = [...misses.values()].filter((m) => m.misses >= 2).sort((a, b) => b.misses - a.misses || a.term.localeCompare(b.term)).slice(0, 5);
        const recent = rows.filter((r) => r.outcome !== 'REMEMBERED').slice(0, 8).map((r) => ({ id: r.entry.id, term: r.entry.term, outcome: r.outcome.toLowerCase(), on: r.reviewedOn.toISOString().slice(0, 10) }));
        const all = tally(rows);
        const card: AssistantCard = { type: 'insights', days, reviews: all.attempts, retention: all.retention, byCategory, repeated, recent };
        return { card, result: card };
      }
      case 'make_quiz': {
        const a = call.args;
        if (a.collectionId) this.collectionOf(tree, a.collectionId);
        const scope = { nested: true, focus: a.focus, ...(a.collectionId ? { collectionIds: [a.collectionId] } : {}), ...(a.category ? { category: [a.category] } : {}) };
        const modes: Mode[] = a.mode ? [a.mode] : ['meaning_choice', 'complete_sentence', 'correct_version'];
        for (const mode of modes) {
          const q = await this.practice.quiz(userId, mode, a.count, scope);
          if (q.questions.length) return { card: { type: 'quiz', mode, questions: q.questions }, result: { mode, questions: q.questions.length } };
        }
        return { card: { type: 'quiz', mode: modes[0]!, questions: [] }, result: { questions: 0, reason: 'not enough entries with meanings or examples' } };
      }
      default:
        throw new BadRequestException({ code: 'ASSISTANT_TOOL', message: 'Not a read tool' });
    }
  }

  /** The confirmation text, written from the database so the card says exactly what will happen. */
  private async describeChange(userId: string, call: AssistantCall, tree: CollectionRef[]): Promise<string> {
    switch (call.tool) {
      case 'create_entry': {
        const into = call.args.collectionId ? ` → ${this.collectionOf(tree, call.args.collectionId).path}` : '';
        return `${call.args.term} (${call.args.category})${into}`;
      }
      case 'add_to_collection': {
        const target = this.collectionOf(tree, call.args.collectionId);
        return `${(await this.termsOf(userId, call.args.entryIds)).join(', ')} → ${target.path}`;
      }
      case 'move_to_collection': {
        const from = this.collectionOf(tree, call.args.fromCollectionId);
        const to = this.collectionOf(tree, call.args.toCollectionId);
        return `${(await this.termsOf(userId, call.args.entryIds)).join(', ')}: ${from.path} → ${to.path}`;
      }
      case 'remove_from_collection': {
        const c = this.collectionOf(tree, call.args.collectionId);
        return `${(await this.termsOf(userId, call.args.entryIds)).join(', ')} ✕ ${c.path}`;
      }
      case 'update_entry': {
        const e = await this.prisma.vocabularyEntry.findFirst({ where: { id: call.args.entryId, userId, deletedAt: null }, include: { category: true } });
        if (!e) throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });
        const mapped = updateData(e.category.slug as CategorySlug, call.args.fields);
        if (!Object.keys(mapped).length) throw new BadRequestException({ code: 'FIELD_NOT_APPLICABLE', message: 'These fields do not exist for this entry' });
        const old = (e.data ?? {}) as Record<string, unknown>;
        const parts = Object.entries(mapped).map(([k, v]) => `${k}: ${typeof old[k] === 'string' && old[k] ? `“${String(old[k]).slice(0, 80)}”` : '—'} → “${v.slice(0, 120)}”`);
        return `${e.term} · ${parts.join(' · ')}`;
      }
      case 'create_collection': {
        const parent = call.args.parentId ? `${this.collectionOf(tree, call.args.parentId).path} / ` : '';
        return `${parent}${call.args.name}`;
      }
      default:
        throw new BadRequestException({ code: 'ASSISTANT_TOOL', message: 'Not a change tool' });
    }
  }

  private async execute(userId: string, call: AssistantCall, now: Date): Promise<Record<string, unknown>> {
    switch (call.tool) {
      case 'create_entry': {
        const a = call.args;
        const data = entryData(a.category, a);
        // AI-written fields keep their provenance (D-053): the learner confirmed, but didn't write them.
        const entry = await this.vocabulary.create(
          userId,
          { category: a.category, term: a.term, data, aiValues: data, collectionIds: a.collectionId ? [a.collectionId] : [] } as never,
          now,
        );
        return { entryId: entry.id, term: entry.term };
      }
      case 'add_to_collection':
        await this.collections.addEntries(userId, call.args.collectionId, call.args.entryIds);
        return { collectionId: call.args.collectionId, added: call.args.entryIds.length };
      case 'move_to_collection':
        await this.collections.addEntries(userId, call.args.toCollectionId, call.args.entryIds);
        await this.collections.removeEntries(userId, call.args.fromCollectionId, call.args.entryIds);
        return { collectionId: call.args.toCollectionId, moved: call.args.entryIds.length };
      case 'remove_from_collection':
        await this.collections.removeEntries(userId, call.args.collectionId, call.args.entryIds);
        return { collectionId: call.args.collectionId, removed: call.args.entryIds.length };
      case 'update_entry': {
        const e = await this.prisma.vocabularyEntry.findFirst({ where: { id: call.args.entryId, userId, deletedAt: null }, include: { category: true } });
        if (!e) throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });
        const mapped = updateData(e.category.slug as CategorySlug, call.args.fields);
        // The learner confirmed old → new; the new values keep AI provenance (D-053) and the edit history records the change.
        await this.vocabulary.update(userId, e.id, { data: { ...((e.data ?? {}) as Record<string, unknown>), ...mapped }, aiValues: mapped }, now);
        return { entryId: e.id, fields: Object.keys(mapped) };
      }
      case 'create_collection': {
        const c = await this.collections.create(userId, { name: call.args.name, parentId: call.args.parentId ?? null });
        return { collectionId: c.id, name: c.name };
      }
      default:
        throw new BadRequestException({ code: 'ASSISTANT_TOOL', message: 'Not a change tool' });
    }
  }

  private link(call: AssistantCall, tree: CollectionRef[]): AssistantCard {
    if (call.tool !== 'open_review' && call.tool !== 'open_practice') throw new BadRequestException({ code: 'ASSISTANT_TOOL', message: 'Not a link tool' });
    const a = call.args as AssistantToolArgs<'open_review'>;
    const c = a.collectionId ? this.collectionOf(tree, a.collectionId) : null;
    return {
      type: 'link',
      kind: call.tool === 'open_review' ? 'review' : 'practice',
      ...(c ? { collectionId: c.id, collectionName: c.path } : {}),
      ...(a.category ? { category: a.category } : {}),
      ...(call.tool === 'open_review' && a.focus !== 'all' ? { focus: a.focus } : {}),
    };
  }

  // ---- helpers -------------------------------------------------------------------------------

  /** Terms of the learner's own entries, in the order asked; any missing id fails the whole proposal. */
  private async termsOf(userId: string, ids: string[]): Promise<string[]> {
    const rows = await this.prisma.vocabularyEntry.findMany({ where: { id: { in: ids }, userId, deletedAt: null }, select: { id: true, term: true } });
    if (rows.length !== new Set(ids).size) throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });
    const byId = new Map(rows.map((r) => [r.id, r.term]));
    return [...new Set(ids)].map((id) => byId.get(id)!);
  }

  private collectionOf(tree: CollectionRef[], id: string): CollectionRef {
    const c = tree.find((x) => x.id === id);
    if (!c) throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
    return c;
  }

  private async collectionRefs(userId: string): Promise<CollectionRef[]> {
    const all = await this.collections.list(userId, false);
    const byId = new Map(all.map((c) => [c.id, c]));
    const pathOf = (id: string): string => {
      const c = byId.get(id)!;
      return c.parentId && byId.has(c.parentId) ? `${pathOf(c.parentId)} › ${c.name}` : c.name;
    };
    return all.slice(0, 200).map((c) => ({ id: c.id, name: c.name, path: pathOf(c.id), entryCount: c.totalCount }));
  }

  /** What the learner is looking at, from ids checked against their own data. */
  private async pageContext(userId: string, ctx: AssistantContext | undefined, tree: CollectionRef[]) {
    if (!ctx) return null;
    const page: Record<string, unknown> = { path: ctx.path };
    if (ctx.entryId) {
      const e = await this.prisma.vocabularyEntry.findFirst({ where: { id: ctx.entryId, userId, deletedAt: null }, include: { category: true } });
      if (e) Object.assign(page, { entryId: e.id, entryTerm: e.term, entryCategory: e.category.slug });
    }
    if (ctx.collectionId) {
      const c = tree.find((x) => x.id === ctx.collectionId);
      if (c) Object.assign(page, { collectionId: c.id, collectionName: c.path });
    }
    return page;
  }

  private async toDtos(userId: string, rows: { id: string; role: string; content: string; cards: Prisma.JsonValue; createdAt: Date }[]) {
    const ids = rows.filter((r) => r.role === 'ASSISTANT').map((r) => r.id);
    const actions = ids.length ? await this.prisma.assistantAction.findMany({ where: { userId, messageId: { in: ids }, tool: { in: ASSISTANT_CHANGE_TOOLS } } }) : [];
    const byId = new Map(actions.map((a) => [a.id, a]));
    return rows.map((r) => ({
      id: r.id,
      role: r.role === 'USER' ? 'user' : 'assistant',
      content: r.content,
      createdAt: r.createdAt.toISOString(),
      cards: ((r.cards as AssistantCard[] | null) ?? []).map((c) => (c.type === 'action' && byId.has(c.actionId) ? { ...c, ...this.actionDto(byId.get(c.actionId)!) } : c)),
    }));
  }

  private actionDto(a: { id: string; tool: string; status: string; summary: string | null; result: Prisma.JsonValue; error: string | null }) {
    return { actionId: a.id, tool: a.tool, status: a.status.toLowerCase(), summary: a.summary ?? '', result: a.result ?? null, error: a.error };
  }
}

function errorCode(e: unknown): string {
  if (e instanceof HttpException) {
    const r = e.getResponse() as { code?: string } | string;
    return typeof r === 'object' && r.code ? r.code : `HTTP_${e.getStatus()}`;
  }
  return 'INTERNAL';
}

function countOf(result: unknown): number {
  const r = result as { items?: unknown[]; total?: number };
  return r?.total ?? r?.items?.length ?? 1;
}

function meaningOf(data: Prisma.JsonValue, lang: Lang): string | null {
  const d = (data ?? {}) as Record<string, unknown>;
  const pick = lang === 'fa' ? [d.meaningFa, d.explanationFa, d.meaningEn, d.explanationEn, d.correctSentence] : [d.meaningEn, d.explanationEn, d.meaningFa, d.correctSentence, d.explanationFa];
  const v = pick.find((x) => typeof x === 'string' && x.trim());
  return v ? String(v).slice(0, 200) : null;
}

function titleFor(a: AssistantToolArgs<'search_vocabulary'>, tree: CollectionRef[]): string {
  const parts = [a.query, a.category, a.status, a.collectionId ? tree.find((c) => c.id === a.collectionId)?.path : undefined, a.notReviewedDays ? `>${a.notReviewedDays}d` : undefined];
  return parts.filter(Boolean).join(' · ');
}

/** Maps the assistant's generic fields onto the category's own data fields. */
function entryData(category: CategorySlug, a: AssistantToolArgs<'create_entry'>): Record<string, string> {
  const out: Record<string, string> = {};
  if (category === 'common_mistakes') {
    if (a.meaningEn) out.explanationEn = a.meaningEn;
    if (a.meaningFa) out.explanationFa = a.meaningFa;
    if (a.example) out.correctSentence = a.example;
    return out;
  }
  if (a.meaningFa) out.meaningFa = a.meaningFa;
  if (a.meaningEn) out[category === 'phrasal_verbs' ? 'explanationEn' : 'meaningEn'] = a.meaningEn;
  if (a.example) out.example = a.example;
  return out;
}

/** The assistant's update fields mapped onto the category's own data fields; fields a category lacks are dropped. */
function updateData(category: CategorySlug, f: AssistantToolArgs<'update_entry'>['fields']): Record<string, string> {
  const out: Record<string, string> = {};
  if (category === 'common_mistakes') {
    if (f.meaningEn) out.explanationEn = f.meaningEn;
    if (f.meaningFa) out.explanationFa = f.meaningFa;
    if (f.example) out.correctSentence = f.example;
    return out;
  }
  if (f.meaningFa) out.meaningFa = f.meaningFa;
  if (f.meaningEn) out[category === 'phrasal_verbs' ? 'explanationEn' : 'meaningEn'] = f.meaningEn;
  if (f.example) out.example = f.example;
  if (f.context && category === 'expressions') out.context = f.context;
  return out;
}

/** The app runs these on the learner's device when the reply arrives (D-061); the address comes from a fixed list. */
function appCard(call: AssistantCall): AssistantCard {
  switch (call.tool) {
    case 'open_page':
      return { type: 'app', kind: 'page', page: call.args.page, href: ASSISTANT_PAGES[call.args.page] };
    case 'set_theme':
      return { type: 'app', kind: 'theme', theme: call.args.theme };
    case 'set_language':
      return { type: 'app', kind: 'language', language: call.args.language };
    default:
      throw new BadRequestException({ code: 'ASSISTANT_TOOL', message: 'Not an app tool' });
  }
}
