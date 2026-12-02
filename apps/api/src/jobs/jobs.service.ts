import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Job, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

export interface JobHandler {
  run(payload: unknown, job: Job): Promise<void>;
  /** Called once when the last attempt fails, so the owner can show the failure. */
  onFailed?(payload: unknown, error: Error, job: Job): Promise<void>;
}

/** Thrown by a handler for a failure no retry will fix. */
export class PermanentJobError extends Error {}

const POLL_MS = 2_000;
/** A RUNNING job whose worker vanished (crash, deploy) is claimed again after this. */
const STALE_MS = 5 * 60_000;

/**
 * A small Postgres job queue (D-051): no extra infrastructure, transactional enqueue
 * (a job and the row it works on commit together), and safe on several API replicas
 * because each claim uses FOR UPDATE SKIP LOCKED. Retries back off: 30 s, 2 min, 8 min.
 */
@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(JobsService.name);
  private readonly handlers = new Map<string, JobHandler>();
  private readonly workerId = `w-${randomUUID().slice(0, 8)}`;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    if (!this.env.JOB_WORKER) return;
    this.timer = setInterval(() => void this.drain(), POLL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  register(type: string, handler: JobHandler) {
    this.handlers.set(type, handler);
  }

  enqueue(type: string, payload: Prisma.InputJsonObject, db: Db = this.prisma, opts: { maxAttempts?: number } = {}) {
    return db.job.create({ data: { type, payload, maxAttempts: opts.maxAttempts ?? 3 } });
  }

  /** Runs jobs until none are ready (or `max` ran). Overlapping ticks in one process are skipped. */
  async drain(max = 20): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    let n = 0;
    try {
      while (n < max && (await this.runOnce())) n++;
    } catch (e) {
      this.log.error(`Job worker tick failed: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
    return n;
  }

  /** Claims and runs one ready job. Returns false when the queue had nothing ready. */
  async runOnce(now = new Date()): Promise<boolean> {
    const stale = new Date(now.getTime() - STALE_MS);
    const rows = await this.prisma.$queryRaw<Job[]>`
      UPDATE "Job" SET status = 'RUNNING', "lockedAt" = ${now}, "lockedBy" = ${this.workerId}, attempts = attempts + 1, "updatedAt" = ${now}
       WHERE id = (
         SELECT id FROM "Job"
          WHERE (status = 'QUEUED' AND "runAfter" <= ${now}) OR (status = 'RUNNING' AND "lockedAt" < ${stale})
          ORDER BY "runAfter", "createdAt"
          FOR UPDATE SKIP LOCKED
          LIMIT 1)
      RETURNING *`;
    const job = rows[0];
    if (!job) return false;
    const handler = this.handlers.get(job.type);
    try {
      if (!handler) throw new PermanentJobError(`No handler for job type ${job.type}`);
      await handler.run(job.payload, job);
      await this.prisma.job.update({ where: { id: job.id }, data: { status: 'DONE', finishedAt: new Date(), lockedAt: null, lastError: null } });
    } catch (e) {
      const err = e as Error;
      const last = e instanceof PermanentJobError || job.attempts >= job.maxAttempts;
      this.log.warn(`Job ${job.type} ${job.id} attempt ${job.attempts} failed${last ? ' (final)' : ''}: ${err.message}`);
      await this.prisma.job.update({
        where: { id: job.id },
        data: last
          ? { status: 'FAILED', finishedAt: new Date(), lockedAt: null, lastError: err.message.slice(0, 2000) }
          : { status: 'QUEUED', lockedAt: null, lastError: err.message.slice(0, 2000), runAfter: new Date(now.getTime() + 30_000 * 4 ** (job.attempts - 1)) },
      });
      if (last && handler?.onFailed) await handler.onFailed(job.payload, err, job).catch((x: Error) => this.log.error(`onFailed for ${job.id}: ${x.message}`));
    }
    return true;
  }
}
