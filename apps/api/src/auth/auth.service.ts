import { StorageService } from '../storage/storage.service';
import { ConflictException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Logger as NestLogger } from '@nestjs/common';
import { AuthTokenPurpose, Prisma } from '@prisma/client';
import type { SignUpInput } from '@vocab/shared';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import { AccessTokenService } from './access-token.service';
import { keyedHash, randomToken, sha256 } from './crypto';
import { PasswordService } from './password.service';
import { mailLang, renderMail } from '../email/templates';

const RESEND_COOLDOWN_MS = 60_000;

export interface ClientMeta {
  userAgent?: string;
  ip?: string;
}

export interface IssuedSession {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  sessionId: string;
  user: PublicUser;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  createdAt: string;
}

const TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = {
  EMAIL_VERIFICATION: 24 * 60 * 60 * 1000,
  PASSWORD_RESET: 60 * 60 * 1000,
};

/** Two tabs refreshing at once: the loser presents the just-replaced token. Tolerate that briefly. */
const REFRESH_RACE_GRACE_MS = 15_000;

const err = (code: string, message: string) => ({ code, message });

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly accessTokens: AccessTokenService,
    private readonly email: EmailService,
    @Inject(ENV) private readonly env: Env,
    private readonly storage: StorageService,
  ) {}

  async register(input: SignUpInput, meta: ClientMeta): Promise<IssuedSession> {
    const passwordHash = await this.passwords.hash(input.password);
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          name: input.name ?? null,
          settings: { create: { timezone: input.timezone ?? 'UTC', ...(input.interfaceLanguage ? { interfaceLanguage: input.interfaceLanguage } : {}) } },
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(err('EMAIL_TAKEN', 'An account with this email already exists'));
      }
      throw e;
    }
    // A mail outage must not block sign-up: the account exists and the learner can resend from the dashboard.
    await this.sendVerification(user.id, user.email).catch((e: Error) => new NestLogger(AuthService.name).warn(`Verification email failed for a new account: ${e.message}`));
    return this.issueSession(user, meta);
  }

  async login(email: string, password: string, meta: ClientMeta): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const ok = await this.passwords.verifyOrBurn(user && !user.deletedAt ? user.passwordHash : null, password);
    if (!user || user.deletedAt || !ok) throw new UnauthorizedException(err('INVALID_CREDENTIALS', 'Email or password is incorrect'));
    return this.issueSession(user, meta);
  }

  /**
   * Rotates a refresh token. Each token works once; presenting a replaced token
   * outside the short race window revokes the session (likely theft).
   *
   * Inside the window (D-023) the replaced token is honoured once more and the
   * session rotates again: the response that carried its successor may never
   * have reached the client (navigation aborted the request, a second tab, a
   * dropped connection). The window is anchored to the original rotation and
   * is not extended by these re-issues.
   */
  async refresh(refreshToken: string, meta: ClientMeta, now = new Date()): Promise<IssuedSession> {
    const hash = sha256(refreshToken);
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: hash }, include: { user: true } });
    if (!session) {
      const replaced = await this.prisma.session.findUnique({ where: { previousTokenHash: hash }, include: { user: true } });
      if (replaced && !replaced.revokedAt) {
        if (now.getTime() - replaced.lastUsedAt.getTime() <= REFRESH_RACE_GRACE_MS) {
          if (replaced.expiresAt <= now || replaced.user.deletedAt) throw invalidSession();
          const next = randomToken();
          const refreshExpiresAt = new Date(now.getTime() + this.refreshTtlMs);
          const reissued = await this.prisma.session.updateMany({
            where: { id: replaced.id, previousTokenHash: hash, revokedAt: null },
            data: { refreshTokenHash: sha256(next), expiresAt: refreshExpiresAt },
          });
          if (reissued.count !== 1) throw new UnauthorizedException(err('REFRESH_RACE', 'Session was refreshed elsewhere; retry with the current token'));
          return {
            accessToken: await this.accessTokens.sign({ userId: replaced.userId, sessionId: replaced.id }, now),
            expiresIn: this.accessTokens.ttlSeconds,
            refreshToken: next,
            refreshExpiresAt,
            sessionId: replaced.id,
            user: toPublicUser(replaced.user),
          };
        }
        await this.prisma.session.update({ where: { id: replaced.id }, data: { revokedAt: now } });
        throw new UnauthorizedException(err('REFRESH_REUSED', 'This sign-in was ended for your security. Sign in again.'));
      }
      throw invalidSession();
    }
    if (session.revokedAt || session.expiresAt <= now || session.user.deletedAt) throw invalidSession();

    const next = randomToken();
    const refreshExpiresAt = new Date(now.getTime() + this.refreshTtlMs);
    const rotated = await this.prisma.session.updateMany({
      where: { id: session.id, refreshTokenHash: hash, revokedAt: null },
      data: {
        refreshTokenHash: sha256(next),
        previousTokenHash: hash,
        lastUsedAt: now,
        expiresAt: refreshExpiresAt,
        userAgent: truncate(meta.userAgent),
        ipHash: this.ipHash(meta.ip),
      },
    });
    if (rotated.count !== 1) throw new UnauthorizedException(err('REFRESH_RACE', 'Session was refreshed elsewhere; retry with the current token'));
    return {
      accessToken: await this.accessTokens.sign({ userId: session.userId, sessionId: session.id }, now),
      expiresIn: this.accessTokens.ttlSeconds,
      refreshToken: next,
      refreshExpiresAt,
      sessionId: session.id,
      user: toPublicUser(session.user),
    };
  }

  /** Ends the session the refresh token belongs to. Unknown tokens are ignored (idempotent logout). */
  async logout(refreshToken: string | undefined, sessionId?: string): Promise<void> {
    const where: Prisma.SessionWhereInput[] = [];
    if (refreshToken) where.push({ refreshTokenHash: sha256(refreshToken) });
    if (sessionId) where.push({ id: sessionId });
    if (where.length === 0) return;
    await this.prisma.session.updateMany({ where: { OR: where, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async verifyEmail(token: string): Promise<void> {
    let userId: string;
    try {
      userId = await this.consumeToken(token, 'EMAIL_VERIFICATION');
    } catch (e) {
      // Clicking the same link twice (or after verifying another way) isn't an error for the learner.
      const row = await this.prisma.authToken.findUnique({ where: { tokenHash: sha256(token) }, select: { purpose: true, user: { select: { emailVerifiedAt: true } } } });
      if (row?.purpose === 'EMAIL_VERIFICATION' && row.user.emailVerifiedAt) throw new ConflictException(err('ALREADY_VERIFIED', 'Your email is already verified'));
      throw e;
    }
    await this.prisma.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
  }

  async resendVerification(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) throw new ConflictException(err('ALREADY_VERIFIED', 'Your email is already verified'));
    // One email per minute: stops accidental double taps and mailbox flooding.
    const last = await this.prisma.authToken.findFirst({ where: { userId, purpose: 'EMAIL_VERIFICATION' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const wait = last ? Math.ceil((last.createdAt.getTime() + RESEND_COOLDOWN_MS - Date.now()) / 1000) : 0;
    if (wait > 0) throw new HttpException({ code: 'RESEND_TOO_SOON', message: `Please wait ${wait} seconds before asking for another email`, details: { retryAfterSeconds: wait } }, HttpStatus.TOO_MANY_REQUESTS);
    await this.sendVerification(user.id, user.email);
  }

  /** Always succeeds from the caller's view so it cannot be used to discover accounts. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) return;
    const token = await this.createToken(user.id, 'PASSWORD_RESET');
    await this.email.send({ to: user.email, ...renderMail('reset', await this.mailLangFor(user.id), this.email.link('/reset-password', token)) });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const passwordHash = await this.passwords.hash(newPassword);
    const userId = await this.consumeToken(token, 'PASSWORD_RESET');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      // Possession of the inbox proves the address.
      this.prisma.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } }),
      this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.authToken.updateMany({ where: { userId, purpose: 'PASSWORD_RESET', usedAt: null }, data: { usedAt: now } }),
    ]);
  }

  async changePassword(userId: string, currentSessionId: string, current: string, next: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, current))) {
      throw new ForbiddenException(err('WRONG_PASSWORD', 'Current password is incorrect'));
    }
    const passwordHash = await this.passwords.hash(next);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.session.updateMany({ where: { userId, revokedAt: null, id: { not: currentSessionId } }, data: { revokedAt: new Date() } }),
    ]);
  }

  /** Permanently deletes the account and all owned data (cascades). */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw new ForbiddenException(err('WRONG_PASSWORD', 'Password is incorrect'));
    }
    await this.prisma.user.delete({ where: { id: userId } });
    // Uploaded files go with the account (D-057).
    await this.storage.deletePrefix(StorageService.userPrefix(userId));
  }

  // ───────────────────────── internals ─────────────────────────

  private get refreshTtlMs(): number {
    return this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  }

  private ipHash(ip?: string): string | null {
    return ip ? keyedHash(ip, this.env.JWT_REFRESH_SECRET) : null;
  }

  private async issueSession(user: Parameters<typeof toPublicUser>[0] & { id: string }, meta: ClientMeta): Promise<IssuedSession> {
    const refreshToken = randomToken();
    const refreshExpiresAt = new Date(Date.now() + this.refreshTtlMs);
    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: sha256(refreshToken),
        userAgent: truncate(meta.userAgent),
        ipHash: this.ipHash(meta.ip),
        expiresAt: refreshExpiresAt,
      },
    });
    return {
      accessToken: await this.accessTokens.sign({ userId: user.id, sessionId: session.id }),
      expiresIn: this.accessTokens.ttlSeconds,
      refreshToken,
      refreshExpiresAt,
      sessionId: session.id,
      user: toPublicUser(user),
    };
  }

  private async sendVerification(userId: string, email: string): Promise<void> {
    const token = await this.createToken(userId, 'EMAIL_VERIFICATION');
    await this.email.send({ to: email, ...renderMail('verify', await this.mailLangFor(userId), this.email.link('/verify-email', token)) });
  }

  private async mailLangFor(userId: string) {
    const s = await this.prisma.userSettings.findUnique({ where: { userId }, select: { interfaceLanguage: true } });
    return mailLang(s?.interfaceLanguage);
  }

  /** Issues a single-use token, invalidating earlier unused tokens of the same purpose. */
  private async createToken(userId: string, purpose: AuthTokenPurpose): Promise<string> {
    const token = randomToken();
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.authToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: now } }),
      this.prisma.authToken.create({
        data: { userId, purpose, tokenHash: sha256(token), expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]) },
      }),
    ]);
    return token;
  }

  /** Atomically marks a valid token used and returns its user. */
  private async consumeToken(token: string, purpose: AuthTokenPurpose): Promise<string> {
    const tokenHash = sha256(token);
    const now = new Date();
    const row = await this.prisma.authToken.findUnique({ where: { tokenHash } });
    const claimed =
      row && row.purpose === purpose
        ? await this.prisma.authToken.updateMany({ where: { id: row.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })
        : { count: 0 };
    if (!row || claimed.count !== 1) throw new ForbiddenException(err('INVALID_TOKEN', 'This link is invalid or has expired'));
    return row.userId;
  }
}

export function toPublicUser(u: { id: string; email: string; name: string | null; emailVerifiedAt: Date | null; createdAt: Date }): PublicUser {
  return { id: u.id, email: u.email, name: u.name, emailVerified: u.emailVerifiedAt !== null, createdAt: u.createdAt.toISOString() };
}

const truncate = (s?: string) => (s ? s.slice(0, 255) : null);
const invalidSession = () => new UnauthorizedException(err('SESSION_INVALID', 'Your session has ended. Sign in again.'));
