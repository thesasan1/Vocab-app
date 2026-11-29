import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { seedCategories } from '../src/categories/categories.seed';
import type { LearningService } from '../src/learning/learning.service';

export async function createUser(prisma: PrismaClient, timezone = 'UTC') {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@test.local`, passwordHash: 'x' } });
  await prisma.userSettings.create({ data: { userId: user.id, timezone } });
  return user;
}

/** Creates an entry and its initial learning cycle the way the vocabulary service will. */
export async function createEntry(prisma: PrismaClient, learning: LearningService, userId: string, createdAt: Date, term = 'carry out') {
  await seedCategories(prisma);
  const category = await prisma.vocabularyCategory.findUniqueOrThrow({ where: { slug: 'phrasal_verbs' } });
  const timezone = await learning.timezoneFor(userId);
  return prisma.$transaction(async (tx) => {
    const entry = await tx.vocabularyEntry.create({
      data: { userId, categoryId: category.id, term, termNormalized: term.toLowerCase(), data: {}, createdAt },
    });
    await learning.startInitialCycle(tx, { userId, entryId: entry.id, createdAt, timezone });
    return entry;
  });
}

export const at = (date: string, time = '10:00:00') => new Date(`${date}T${time}Z`);
export const key = () => randomUUID();
