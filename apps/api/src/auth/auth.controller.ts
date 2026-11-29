import { Body, Controller, ForbiddenException, HttpCode, Inject, Post, Req, Res, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  signUpSchema,
  tokenSchema,
} from '@vocab/shared';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { AuthService, type ClientMeta, type IssuedSession } from './auth.service';
import { CurrentUser, Public, type AuthContext } from './decorators';

export const AUTH_RATE_LIMITED = 'authRateLimited';
/** Applies the stricter per-client auth rate limit (see AppModule throttler config). */
const AuthRateLimited = () => SetMetadata(AUTH_RATE_LIMITED, true);

export const REFRESH_COOKIE = 'vocab_rt';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * Web clients receive the refresh token only as an HttpOnly, SameSite=Strict
 * cookie scoped to /api/v1/auth. Native clients (header `X-Client-Type: native`)
 * receive it in the body and send it back in the body, since they have no cookie jar.
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @AuthRateLimited()
  @Post('register')
  async register(@Body(new ZodValidationPipe(signUpSchema)) body: ReturnType<typeof signUpSchema.parse>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(await this.auth.register(body, meta(req)), req, res);
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(200)
  @Post('login')
  async login(@Body(new ZodValidationPipe(loginSchema)) body: ReturnType<typeof loginSchema.parse>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(await this.auth.login(body.email, body.password, meta(req)), req, res);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  async refresh(@Body(new ZodValidationPipe(refreshSchema)) body: ReturnType<typeof refreshSchema.parse>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = this.refreshTokenFrom(req, body.refreshToken);
    if (!token) throw new UnauthorizedException({ code: 'SESSION_INVALID', message: 'Your session has ended. Sign in again.' });
    try {
      return this.respond(await this.auth.refresh(token, meta(req)), req, res);
    } catch (e) {
      if (!isNative(req) && !(e instanceof UnauthorizedException && codeOf(e) === 'REFRESH_RACE')) this.clearCookie(res);
      throw e;
    }
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  async logout(@Body(new ZodValidationPipe(refreshSchema)) body: ReturnType<typeof refreshSchema.parse>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.refreshTokenFrom(req, body.refreshToken));
    this.clearCookie(res);
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(204)
  @Post('verify-email')
  async verifyEmail(@Body(new ZodValidationPipe(tokenSchema)) body: { token: string }) {
    await this.auth.verifyEmail(body.token);
  }

  @AuthRateLimited()
  @HttpCode(204)
  @Post('resend-verification')
  async resendVerification(@CurrentUser() user: AuthContext) {
    await this.auth.resendVerification(user.userId);
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(202)
  @Post('forgot-password')
  async forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string }) {
    await this.auth.forgotPassword(body.email);
    return { message: 'If an account exists for that email, a reset link is on its way.' };
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(204)
  @Post('reset-password')
  async resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) body: { token: string; password: string }) {
    await this.auth.resetPassword(body.token, body.password);
  }

  // ───────────────────────── helpers ─────────────────────────

  private respond(s: IssuedSession, req: Request, res: Response) {
    const body = { accessToken: s.accessToken, expiresIn: s.expiresIn, user: s.user };
    if (isNative(req)) return { ...body, refreshToken: s.refreshToken, refreshExpiresAt: s.refreshExpiresAt.toISOString() };
    res.cookie(REFRESH_COOKIE, s.refreshToken, {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production' || this.env.NODE_ENV === 'staging',
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
      expires: s.refreshExpiresAt,
    });
    return body;
  }

  private clearCookie(res: Response) {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
  }

  /** Cookie-based calls must come from the web app's origin (defence in depth on top of SameSite). */
  private refreshTokenFrom(req: Request, bodyToken?: string): string | undefined {
    if (bodyToken) return bodyToken;
    const cookie = readCookie(req, REFRESH_COOKIE);
    if (!cookie) return undefined;
    const origin = req.headers.origin;
    if (origin && origin !== new URL(this.env.WEB_ORIGIN).origin) {
      throw new ForbiddenException({ code: 'ORIGIN_NOT_ALLOWED', message: 'Request origin not allowed' });
    }
    return cookie;
  }
}

const isNative = (req: Request) => String(req.headers['x-client-type'] ?? '').toLowerCase() === 'native';
const meta = (req: Request): ClientMeta => ({ userAgent: req.headers['user-agent'], ip: req.ip });
const codeOf = (e: UnauthorizedException) => (e.getResponse() as { code?: string }).code;

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
