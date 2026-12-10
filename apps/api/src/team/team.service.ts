import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser, CreateInvitationInput, Role } from '@telio/shared';
import { authUserSelect } from '../auth/auth.service.js';
import { renderTelioEmail } from '../common/mail/mail-template.js';
import { MailService } from '../common/mail/mail.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashInvitationToken, INVITATION_TTL_MS, invitationUrl, newInvitationToken } from './invitation-token.js';

const roleLabels: Record<Role, string> = { OWNER: 'patron', COLLABORATOR: 'collaborateur' };
const pending = () => ({ acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } });

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  list(organizationId: string): Promise<AuthUser[]> {
    return this.prisma.user.findMany({ where: { organizationId }, select: authUserSelect, orderBy: { name: 'asc' } });
  }

  listInvitations(organizationId: string) {
    return this.prisma.invitation.findMany({
      where: { organizationId, ...pending() },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Une invitation en attente par email : la précédente est révoquée. Le lien est aussi renvoyé (copie manuelle si l'email ne part pas). */
  async invite(organizationId: string, { email, role }: CreateInvitationInput) {
    if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) throw new ConflictException('Un compte existe déjà avec cet email');
    const token = newInvitationToken();
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    const [, , organization] = await this.prisma.$transaction([
      this.prisma.invitation.updateMany({ where: { organizationId, email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.invitation.create({ data: { organizationId, email, role, tokenHash: hashInvitationToken(token), expiresAt } }),
      this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } }),
    ]);
    const url = invitationUrl(token);
    const emailSent = await this.mail.send({
      to: email,
      subject: `Invitation à rejoindre ${organization.name} sur Telio`,
      ...renderTelioEmail({
        badge: 'Espace Artisan',
        title: `Rejoignez ${organization.name}`,
        greeting: 'Bonjour,',
        paragraphs: [`${organization.name} vous invite à rejoindre son équipe sur Telio en tant que ${roleLabels[role]}.`],
        cta: { label: 'Choisir mon mot de passe', url },
        notes: [`Ce lien personnel est valable jusqu'au ${expiresAt.toLocaleDateString('fr-FR')}.`, "Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet e-mail."],
      }),
    });
    return { url, expiresAt, emailSent };
  }

  async revokeInvitation(organizationId: string, id: string) {
    const { count } = await this.prisma.invitation.updateMany({ where: { id, organizationId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!count) throw new NotFoundException();
  }

  updateRole(organizationId: string, memberId: string, role: Role): Promise<AuthUser> {
    return this.withOwnerGuard(organizationId, memberId, role !== 'OWNER', (tx) =>
      tx.user.update({ where: { id: memberId }, data: { role }, select: authUserSelect }),
    );
  }

  async remove(organizationId: string, memberId: string) {
    await this.withOwnerGuard(organizationId, memberId, true, (tx) => tx.user.delete({ where: { id: memberId } }));
  }

  /**
   * Refuse de retirer son rôle au dernier OWNER. La ligne de l'organisation est verrouillée : deux patrons
   * qui se rétrogradent en même temps passent l'un après l'autre et le second est refusé.
   */
  private withOwnerGuard<T>(organizationId: string, memberId: string, losesOwner: boolean, write: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId} FOR UPDATE`;
      const member = await tx.user.findFirst({ where: { id: memberId, organizationId }, select: { role: true } });
      if (!member) throw new NotFoundException();
      if (losesOwner && member.role === 'OWNER' && (await tx.user.count({ where: { organizationId, role: 'OWNER' } })) <= 1) {
        throw new ConflictException("L'équipe doit garder au moins un patron");
      }
      return write(tx);
    });
  }
}
