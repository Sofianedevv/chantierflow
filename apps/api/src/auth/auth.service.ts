import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthUser, LoginInput, RegisterInput } from '@chantierflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEMO_EMAIL } from './auth.constants.js';
import { hashPassword, verifyPassword } from './password.js';

export const authUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  organizationId: true,
} satisfies Prisma.UserSelect;

// Comparé quand l'email est inconnu, pour que la réponse prenne le même temps (pas d'énumération des comptes).
const dummyHash = hashPassword(randomUUID());

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register({ organizationName, siret, name, email, password }: RegisterInput): Promise<AuthUser> {
    try {
      return await this.prisma.user.create({
        data: {
          email,
          name,
          role: 'OWNER',
          passwordHash: await hashPassword(password),
          organization: { create: { name: organizationName, siret } },
        },
        select: authUserSelect,
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Email ou SIRET déjà utilisé');
      throw e;
    }
  }

  async login({ email, password }: LoginInput): Promise<AuthUser> {
    const found = await this.prisma.user.findUnique({ where: { email }, select: { ...authUserSelect, passwordHash: true } });
    const valid = await verifyPassword(password, found?.passwordHash ?? (await dummyHash));
    if (!found || !valid) throw new UnauthorizedException('Identifiants invalides');
    return { id: found.id, email: found.email, name: found.name, role: found.role, organizationId: found.organizationId };
  }

  async demo(): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { email: DEMO_EMAIL }, select: authUserSelect });
    if (!user) throw new NotFoundException('Compte démo indisponible (lancer npm run db:seed)');
    return user;
  }

  signToken(user: AuthUser): Promise<string> {
    return this.jwt.signAsync({ sub: user.id });
  }
}
