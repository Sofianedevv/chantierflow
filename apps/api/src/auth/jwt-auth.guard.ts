import type { IncomingHttpHeaders } from 'node:http';
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { AuthUser } from '@chantierflow/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { IS_PUBLIC_KEY } from './auth.decorators.js';
import { SESSION_COOKIE } from './auth.constants.js';
import { authUserSelect } from './auth.service.js';

function extractToken(headers: IncomingHttpHeaders): string | undefined {
  const [scheme, value] = headers.authorization?.split(' ') ?? [];
  if (scheme === 'Bearer' && value) return value;
  const prefix = `${SESSION_COOKIE}=`;
  return headers.cookie
    ?.split(/;\s*/)
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
}

/** Global : toute route exige une session (cookie HttpOnly ou Bearer), sauf @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()])) return true;

    const req = ctx.switchToHttp().getRequest<{ headers: IncomingHttpHeaders; user?: AuthUser }>();
    const token = extractToken(req.headers);
    if (!token) throw new UnauthorizedException();

    let sub: string;
    try {
      ({ sub } = await this.jwt.verifyAsync<{ sub: string }>(token));
    } catch {
      throw new UnauthorizedException();
    }
    // Rechargé à chaque requête : un utilisateur supprimé ou dont le rôle change est pris en compte immédiatement.
    const user = await this.prisma.user.findUnique({ where: { id: sub }, select: authUserSelect });
    if (!user) throw new UnauthorizedException();
    req.user = user;
    return true;
  }
}
