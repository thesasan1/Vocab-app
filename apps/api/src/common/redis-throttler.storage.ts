import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ThrottlerStorageService, type ThrottlerStorage } from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import Redis from 'ioredis';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { AlertService } from './alerts';

/**
 * Atomic fixed-window counter with a block key (D-036). Returns
 * [hits, msUntilWindowEnds, blocked(0|1), msUntilBlockEnds].
 */
const SCRIPT = `
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  local hits = tonumber(redis.call('GET', KEYS[1]) or '0')
  local ttl = redis.call('PTTL', KEYS[1])
  if ttl < 0 then ttl = 0 end
  return {hits, ttl, 1, blockTtl}
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return {hits, ttl, 1, tonumber(ARGV[3])}
end
return {hits, ttl, 0, 0}
`;

const secs = (ms: number) => Math.ceil(ms / 1000);

/**
 * Rate-limit counters shared by every API instance through Redis. If Redis is unreachable
 * the request is counted in this instance's memory instead (limits stay on, just per
 * instance), a warning is logged and an operator alert is sent.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly log = new Logger('Throttler');
  private readonly fallback = new ThrottlerStorageService();

  constructor(
    readonly redis: Redis,
    private readonly alerts?: AlertService,
    private readonly prefix = 'vocab:rl:',
  ) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, throttlerName: string): Promise<ThrottlerStorageRecord> {
    const base = `${this.prefix}${throttlerName}:${key}`;
    try {
      const [hits, ttlMs, blocked, blockMs] = (await this.redis.eval(SCRIPT, 2, `${base}:h`, `${base}:b`, ttl, limit, blockDuration)) as number[];
      return { totalHits: hits!, timeToExpire: secs(ttlMs!), isBlocked: blocked === 1, timeToBlockExpire: secs(blockMs!) };
    } catch (e) {
      this.log.warn(`Redis unavailable, counting in memory: ${(e as Error).message}`);
      this.alerts?.notify('throttler-redis', 'Rate limiting fell back to per-instance memory: Redis is unreachable.');
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }
  }
}

export const THROTTLER_STORAGE = Symbol('THROTTLER_STORAGE');

class StorageHolder implements OnApplicationShutdown {
  constructor(readonly storage: ThrottlerStorage | undefined) {}
  async onApplicationShutdown() {
    if (this.storage instanceof RedisThrottlerStorage) this.storage.redis.disconnect(); // no reconnect loop after shutdown
    if (this.storage instanceof ThrottlerStorageService) this.storage.onApplicationShutdown();
  }
}

/** Provides the throttler storage: Redis when REDIS_URL is set, otherwise the default in-memory one. */
@Global()
@Module({
  providers: [
    {
      provide: StorageHolder,
      inject: [ENV, AlertService],
      useFactory: (env: Env, alerts: AlertService) => {
        if (!env.REDIS_URL) return new StorageHolder(undefined);
        const redis = new Redis(env.REDIS_URL, {
          // Fail fast instead of queueing requests while Redis is down.
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          commandTimeout: 500,
          lazyConnect: false,
        });
        redis.on('error', () => undefined); // reported per request by increment()
        return new StorageHolder(new RedisThrottlerStorage(redis, alerts));
      },
    },
    { provide: THROTTLER_STORAGE, inject: [StorageHolder], useFactory: (h: StorageHolder) => h.storage ?? null },
  ],
  exports: [THROTTLER_STORAGE],
})
export class ThrottlerStorageModule {}
