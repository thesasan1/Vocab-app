import type { PrismaClient } from '@prisma/client';
import { CATEGORIES } from '@vocab/shared';

/** Idempotently ensures the built-in categories exist (AGENTS.md §5.1). */
export async function seedCategories(prisma: PrismaClient): Promise<void> {
  for (const [i, c] of CATEGORIES.entries()) {
    await prisma.vocabularyCategory.upsert({
      where: { slug: c.slug },
      update: { name: c.name, schemaVersion: c.schemaVersion, sortOrder: i },
      create: { slug: c.slug, name: c.name, schemaVersion: c.schemaVersion, sortOrder: i },
    });
  }
}
