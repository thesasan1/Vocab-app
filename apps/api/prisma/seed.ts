import { PrismaClient } from '@prisma/client';
import { seedCategories } from '../src/categories/categories.seed';

async function main() {
  const prisma = new PrismaClient();
  try {
    await seedCategories(prisma);
    console.log('Seeded categories');
  } finally {
    await prisma.$disconnect();
  }
}

void main();
