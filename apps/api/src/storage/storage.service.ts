import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

/**
 * File storage (D-057). Keys look like `users/<userId>/captures/<captureId>/<name>`; everything a
 * user uploaded sits under `users/<userId>/` so account deletion can remove it in one call.
 * Drivers: `local` (a directory, for one server or a mounted volume) and `memory` (tests).
 * An S3-compatible driver can be added behind the same interface without touching callers.
 */
export interface FileStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  deletePrefix(prefix: string): Promise<void>;
}

const KEY = /^[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,400}$/;
function checkKey(key: string) {
  if (!KEY.test(key) || key.includes('..') || key.includes('//')) throw new Error(`Unsafe storage key: ${key}`);
}

class MemoryStorage implements FileStorage {
  readonly files = new Map<string, { body: Buffer; contentType: string }>();
  async put(key: string, body: Buffer, contentType: string) {
    checkKey(key);
    this.files.set(key, { body, contentType });
  }
  async get(key: string) {
    checkKey(key);
    return this.files.get(key)?.body ?? null;
  }
  async deletePrefix(prefix: string) {
    checkKey(prefix);
    for (const k of [...this.files.keys()]) if (k.startsWith(prefix)) this.files.delete(k);
  }
}

class LocalStorage implements FileStorage {
  private readonly root: string;
  constructor(dir: string) {
    this.root = resolve(dir);
  }
  private path(key: string) {
    checkKey(key);
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error(`Unsafe storage key: ${key}`);
    return p;
  }
  async put(key: string, body: Buffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body, { mode: 0o600 });
  }
  async get(key: string) {
    try {
      return await readFile(this.path(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
  async deletePrefix(prefix: string) {
    await rm(this.path(prefix.replace(/\/+$/, '')), { recursive: true, force: true });
  }
}

@Injectable()
export class StorageService implements FileStorage {
  private readonly log = new Logger(StorageService.name);
  readonly driver: FileStorage;

  constructor(@Inject(ENV) env: Env) {
    this.driver = env.STORAGE_DRIVER === 'memory' ? new MemoryStorage() : new LocalStorage(env.STORAGE_DIR);
  }

  put(key: string, body: Buffer, contentType: string) {
    return this.driver.put(key, body, contentType);
  }
  get(key: string) {
    return this.driver.get(key);
  }
  /** Never throws: a leftover file must not block deleting an account. */
  async deletePrefix(prefix: string) {
    try {
      await this.driver.deletePrefix(prefix);
    } catch (e) {
      this.log.error(`Could not delete ${prefix}: ${(e as Error).message}`);
    }
  }

  static userPrefix(userId: string) {
    return `users/${userId}/`;
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
