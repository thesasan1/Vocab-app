import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { AccessTokenService } from './access-token.service';
import { IS_PUBLIC, type AuthedRequest } from './decorators';

/**
 * Global guard: every route requires a valid access token unless marked @Public().
 * The session is checked on each request so logout, password reset and account
 * deletion take effect immediately rather than when the access token expires.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized();
    const claims = await this.tokens.verify(token);
    if (!claims) throw unauthorized();
    const session = await this.prisma.session.findUnique({
      where: { id: claims.sessionId },
      select: { userId: true, revokedAt: true, expiresAt: true, user: { select: { deletedAt: true } } },
    });
    if (!session || session.userId !== claims.userId || session.revokedAt || session.expiresAt <= new Date() || session.user.deletedAt) {
      throw unauthorized();
    }
    req.auth = { userId: claims.userId, sessionId: claims.sessionId };
    return true;
  }
}

const unauthorized = () => new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Sign in to continue' });
