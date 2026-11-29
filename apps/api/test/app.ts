import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadEnv } from '../src/config/env';
import { EmailService } from '../src/email/email.service';

/** Boots the real application (all modules, guards, filters) against the test database. */
export async function createTestApp(overrides: Record<string, string> = {}): Promise<{ app: INestApplication; email: EmailService }> {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(overrides)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  try {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    configureApp(app, loadEnv());
    await app.init();
    return { app, email: app.get(EmailService) };
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/** Extracts the token query parameter from the newest email sent to `to`. */
export function tokenFromEmail(email: EmailService, to: string, path: string): string {
  const mail = [...email.outbox].reverse().find((m) => m.to === to && m.text.includes(path));
  if (!mail) throw new Error(`No email to ${to} containing ${path}`);
  const url = mail.text.split(/\s+/).find((w) => w.includes(path))!;
  return new URL(url).searchParams.get('token')!;
}
