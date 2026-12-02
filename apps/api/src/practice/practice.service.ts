import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PracticeMode } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import type { LearningScope } from '@vocab/shared';
import { AiService } from '../ai/ai.service';
import { CollectionsService } from '../collections/collections.service';
import { PrismaService } from '../prisma/prisma.service';
import { MIN_ENTRIES, MODES, buildQuiz, correctAnswer, eligible, type Mode, type QuizEntry } from './quiz';

const toDb = (m: Mode) => m.toUpperCase() as PracticeMode;

@Injectable()
export class PracticeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly collections: CollectionsService,
  ) {}

  /** The practice pool: every entry, or only those in a scope (D-050). Questions and distractors both come from it. */
  private async entries(userId: string, scope?: LearningScope): Promise<QuizEntry[]> {
    const and: Prisma.VocabularyEntryWhereInput[] = [];
    if (scope?.collectionIds?.length) and.push({ OR: await Promise.all(scope.collectionIds.map((id) => this.collections.entryFilter(userId, id, scope.nested))) });
    if (scope?.category?.length) and.push({ category: { slug: { in: scope.category } } });
    if (scope?.focus === 'difficult') and.push({ status: 'DIFFICULT' });
    if (scope?.focus === 'archive') and.push({ status: 'ARCHIVED' });
    const rows = await this.prisma.vocabularyEntry.findMany({ where: { userId, deletedAt: null, ...(and.length ? { AND: and } : {}) }, select: { id: true, term: true, data: true, category: { select: { slug: true } } } });
    return rows.map((r) => ({ id: r.id, term: r.term, category: r.category.slug, data: (r.data ?? {}) as Record<string, unknown> }));
  }

  /** How many entries can be practised in each mode, and the minimum each needs. */
  async modes(userId: string, scope?: LearningScope) {
    const all = await this.entries(userId, scope);
    return [...MODES.map((mode) => ({ mode: mode as string, available: eligible(all, mode).length, minimum: MIN_ENTRIES[mode] })), { mode: 'sentence', available: all.length, minimum: 1 }];
  }

  async quiz(userId: string, mode: Mode, count: number, scope?: LearningScope) {
    return { mode, questions: buildQuiz(await this.entries(userId, scope), mode, count) };
  }

  /** AI feedback on the learner's own sentence; recorded as a SENTENCE practice attempt. Never touches the schedule. */
  async sentence(userId: string, entryId: string, sentence: string) {
    const row = await this.prisma.vocabularyEntry.findFirst({ where: { id: entryId, userId, deletedAt: null }, select: { id: true, term: true, category: { select: { slug: true } } } });
    if (!row) throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });
    const settings = await this.prisma.userSettings.findUnique({ where: { userId }, select: { explanationLanguage: true } });
    const feedback = await this.ai.sentenceFeedback(userId, { term: row.term, category: row.category.slug, sentence: sentence.trim(), explanationLanguage: settings?.explanationLanguage ?? 'en' });
    await this.prisma.practiceAttempt.create({ data: { userId, entryId, mode: 'SENTENCE', correct: feedback.verdict === 'correct', sentence: sentence.trim(), feedback: { verdict: feedback.verdict, corrected: feedback.corrected, explanation: feedback.explanation } } });
    return feedback;
  }

  /** Checks an answer against the entry itself and records it. Never touches the review schedule. */
  async answer(userId: string, entryId: string, mode: Mode, choice: string) {
    const row = await this.prisma.vocabularyEntry.findFirst({ where: { id: entryId, userId, deletedAt: null }, select: { id: true, term: true, data: true, category: { select: { slug: true } } } });
    if (!row) throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Entry not found' });
    const answer = correctAnswer({ id: row.id, term: row.term, category: row.category.slug, data: (row.data ?? {}) as Record<string, unknown> }, mode);
    if (answer === null) throw new BadRequestException({ code: 'MODE_NOT_APPLICABLE', message: 'This entry cannot be practised in this mode' });
    const correct = choice.trim() === answer;
    await this.prisma.practiceAttempt.create({ data: { userId, entryId, mode: toDb(mode), correct } });
    return { correct, correctAnswer: answer };
  }
}
