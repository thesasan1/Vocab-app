import { Injectable } from '@nestjs/common';
import { hash, verify, Algorithm } from '@node-rs/argon2';

/**
 * Argon2id hashing with OWASP-recommended parameters (19 MiB, t=2, p=1).
 * `verifyOrBurn` spends equivalent time when the user does not exist so login
 * timing does not reveal registered emails.
 */
@Injectable()
export class PasswordService {
  private static readonly OPTIONS = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
  private dummyHash: Promise<string> | null = null;

  hash(password: string): Promise<string> {
    return hash(password, PasswordService.OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  async verifyOrBurn(passwordHash: string | null | undefined, password: string): Promise<boolean> {
    if (passwordHash) return this.verify(passwordHash, password);
    this.dummyHash ??= this.hash('timing-equalisation-placeholder');
    await this.verify(await this.dummyHash, password);
    return false;
  }
}
