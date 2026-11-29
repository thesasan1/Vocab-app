import { PrismaClient } from '@prisma/client';

export default async function globalTeardown(): Promise<void> {
  const schema = process.env.TEST_SCHEMA;
  if (!schema || !/^test_\d+_\d+$/.test(schema)) return;
  const prisma = new PrismaClient();
  try {
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  } finally {
    await prisma.$disconnect();
  }
}
