import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AcceptInvitationInput, AuthUser, LoginInput, RegisterInput } from '@chantierflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashInvitationToken } from '../team/invitation-token.js';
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

  /** Même 404 pour un lien inconnu, révoqué, expiré ou déjà utilisé. */
  async invitation(token: string) {
    const invitation = await this.prisma.invitation.findFirst({
      where: { tokenHash: hashInvitationToken(token), acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { email: true, role: true, organization: { select: { name: true } } },
    });
    if (!invitation) throw new NotFoundException('Invitation invalide ou expirée');
    return invitation;
  }

  /** Usage unique : l'invitation est consommée dans la transaction qui crée le compte. */
  async acceptInvitation(token: string, { name, password }: AcceptInvitationInput): Promise<AuthUser> {
    const tokenHash = hashInvitationToken(token);
    const passwordHash = await hashPassword(password);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.invitation.updateMany({
          where: { tokenHash, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
          data: { acceptedAt: new Date() },
        });
        if (!count) throw new NotFoundException('Invitation invalide ou expirée');
        const { organizationId, email, role } = await tx.invitation.findUniqueOrThrow({ where: { tokenHash } });
        return tx.user.create({ data: { organizationId, email, role, name, passwordHash }, select: authUserSelect });
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Un compte existe déjà avec cet email');
      throw e;
    }
  }

  signToken(user: AuthUser): Promise<string> {
    return this.jwt.signAsync({ sub: user.id });
  }
}
