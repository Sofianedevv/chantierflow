import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser } from '@chantierflow/shared';
import type { Role } from '../generated/prisma/enums.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

/** Route accessible sans session (le JwtAuthGuard global est contourné). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restreint la route aux rôles donnés ; sinon 403. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Utilisateur authentifié, chargé par JwtAuthGuard. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<{ user: AuthUser }>().user,
);
