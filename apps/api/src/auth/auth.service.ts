import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { StorageDisk } from '@nestjs/storage';
import type { AcceptInvitationInput, AuthUser, ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput, VerifyEmailInput } from '@telio/shared';
import { renderTelioEmail } from '../common/mail/mail-template.js';
import { MailService } from '../common/mail/mail.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashInvitationToken, newInvitationToken } from '../team/invitation-token.js';
import { DEMO_TTL_MS, purgeOrganizations, seedDemoOrganization } from '../demo/demo-data.js';
import { EMAIL_VERIFICATION_TTL_MS, MAX_ACTIVE_DEMOS, PASSWORD_RESET_TTL_MS } from './auth.constants.js';
import type { GoogleProfile } from './google-oauth.js';
import { hashPassword, verifyPassword } from './password.js';

export const authUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  organizationId: true,
  emailVerifiedAt: true,
} satisfies Prisma.UserSelect;

const verificationData = (token: string) => ({
  emailVerificationTokenHash: hashInvitationToken(token),
  emailVerificationExpiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
});

// Comparé quand l'email est inconnu, pour que la réponse prenne le même temps (pas d'énumération des comptes).
const dummyHash = hashPassword(randomUUID());

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly disk: StorageDisk,
    private readonly mail: MailService,
  ) {}

  async register({ organizationName, siret, name, email, password }: RegisterInput): Promise<AuthUser> {
    const token = newInvitationToken();
    let user: AuthUser;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          name,
          role: 'OWNER',
          passwordHash: await hashPassword(password),
          organization: { create: { name: organizationName, siret } },
          ...verificationData(token),
        },
        select: authUserSelect,
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Email ou SIRET déjà utilisé');
      throw e;
    }
    void this.sendVerificationMail(user, token);
    return user;
  }

  /** Usage unique : la même requête vérifie le lien, confirme l'adresse et efface le lien. */
  async verifyEmail({ token }: VerifyEmailInput): Promise<void> {
    const { count } = await this.prisma.user.updateMany({
      where: { emailVerificationTokenHash: hashInvitationToken(token), emailVerificationExpiresAt: { gt: new Date() } },
      data: { emailVerifiedAt: new Date(), emailVerificationTokenHash: null, emailVerificationExpiresAt: null },
    });
    if (!count) throw new BadRequestException('Lien de confirmation invalide ou expiré');
  }

  /** Nouveau lien : l'ancien cesse de fonctionner. */
  async resendVerification(user: AuthUser): Promise<void> {
    if (user.emailVerifiedAt) throw new BadRequestException('Adresse email déjà confirmée');
    const token = newInvitationToken();
    await this.prisma.user.update({ where: { id: user.id }, data: verificationData(token) });
    await this.sendVerificationMail(user, token);
  }

  private sendVerificationMail({ email, name }: AuthUser, token: string) {
    return this.mail.send({
      to: email,
      subject: 'Bienvenue sur Telio : confirmez votre adresse email',
      ...renderTelioEmail({
        badge: 'Espace Artisan',
        title: 'Bienvenue sur Telio',
        greeting: `Bonjour ${name},`,
        paragraphs: [
          'Votre compte est prêt : devis, chantiers et factures vous attendent dans votre tableau de bord.',
          'Pour bien démarrer :',
        ],
        steps: ['Complétez le profil de votre entreprise', 'Créez votre premier devis', 'Encaissez vos factures en ligne'],
        cta: { label: 'Confirmer mon adresse e-mail', url: `${process.env.WEB_URL ?? 'http://localhost:3000'}/verify-email?token=${token}` },
        notes: ['Ce lien est valable 24 heures.', "Si vous n'êtes pas à l'origine de cette inscription, vous pouvez ignorer cet e-mail."],
      }),
    });
  }

  async login({ email, password }: LoginInput): Promise<AuthUser> {
    const found = await this.prisma.user.findUnique({ where: { email }, select: { ...authUserSelect, passwordHash: true } });
    // Compte Google sans mot de passe (passwordHash null) : même rejet, même durée qu'un email inconnu.
    const valid = await verifyPassword(password, found?.passwordHash ?? (await dummyHash));
    if (!found || !valid) throw new UnauthorizedException('Identifiants invalides');
    return { id: found.id, email: found.email, name: found.name, role: found.role, organizationId: found.organizationId, emailVerifiedAt: found.emailVerifiedAt };
  }

  /** Compte existant (même Google ID ou même email, vérifié par Google) : lié puis connecté. Sinon : entreprise + OWNER créés. */
  async google({ sub, email, name, givenName, picture }: GoogleProfile): Promise<AuthUser> {
    const linked = await this.prisma.user.findUnique({ where: { googleId: sub }, select: authUserSelect });
    if (linked) return linked;
    const byEmail = await this.prisma.user.findUnique({ where: { email }, select: { googleId: true } });
    if (byEmail) {
      if (byEmail.googleId) throw new UnauthorizedException('Email déjà lié à un autre compte Google');
      // Google a vérifié l'adresse : elle vaut confirmation, un lien en attente devient inutile.
      return this.prisma.user.update({
        where: { email },
        data: { googleId: sub, avatarUrl: picture, emailVerifiedAt: new Date(), emailVerificationTokenHash: null, emailVerificationExpiresAt: null },
        select: authUserSelect,
      });
    }
    // Création imbriquée : une seule requête, donc atomique. Le SIRET reste à compléter dans les paramètres.
    return this.prisma.user.create({
      data: { email, name, googleId: sub, avatarUrl: picture, emailVerifiedAt: new Date(), role: 'OWNER', organization: { create: { name: `Entreprise de ${givenName || name}` } } },
      select: authUserSelect,
    });
  }

  /** Chaque visiteur reçoit sa propre organisation de démo, jetable : personne ne voit les modifications d'un autre. */
  async demo(): Promise<AuthUser> {
    const now = new Date();
    // Ménage à la demande (pas de tâche planifiée) ; un échec ne doit pas bloquer la démo, demo:reset rattrapera.
    await purgeOrganizations(this.prisma, this.disk, { demoExpiresAt: { lt: now } }).catch((e: unknown) => this.logger.warn(`Purge des démos expirées : ${String(e)}`));
    if ((await this.prisma.organization.count({ where: { demoExpiresAt: { gte: now } } })) >= MAX_ACTIVE_DEMOS) {
      throw new ServiceUnavailableException('La démo est très demandée, réessayez dans quelques minutes');
    }
    const email = await seedDemoOrganization(this.prisma, this.disk, { demoExpiresAt: new Date(now.getTime() + DEMO_TTL_MS) });
    return this.prisma.user.findUniqueOrThrow({ where: { email }, select: authUserSelect });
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
        // Le lien d'invitation est arrivé à cette adresse : elle est confirmée.
        return tx.user.create({ data: { organizationId, email, role, name, passwordHash, emailVerifiedAt: new Date() }, select: authUserSelect });
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Un compte existe déjà avec cet email');
      throw e;
    }
  }

  /** Silencieux si l'email est inconnu ou de démo : l'appelant répond toujours la même chose (pas d'énumération). */
  async forgotPassword({ email }: ForgotPasswordInput): Promise<void> {
    const token = newInvitationToken();
    const { count } = await this.prisma.user.updateMany({
      where: { email, organization: { demoExpiresAt: null } },
      data: { passwordResetTokenHash: hashInvitationToken(token), passwordResetExpiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS) },
    });
    if (!count) return;
    // Non attendu : la durée de la réponse ne doit pas révéler qu'un email part.
    void this.mail.send({
      to: email,
      subject: 'Réinitialisation de votre mot de passe Telio',
      ...renderTelioEmail({
        badge: 'Notification sécurisée',
        title: 'Réinitialisation de votre mot de passe',
        greeting: 'Bonjour,',
        paragraphs: ['Vous avez demandé à changer le mot de passe de votre compte Telio.'],
        cta: { label: 'Choisir un nouveau mot de passe', url: `${process.env.WEB_URL ?? 'http://localhost:3000'}/reset-password?token=${token}` },
        notes: ["Ce lien est valable 1 heure et ne sert qu'une fois.", "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail."],
      }),
    });
  }

  /** Usage unique : la même requête vérifie le lien, change le mot de passe et efface le lien. */
  async resetPassword({ token, newPassword }: ResetPasswordInput): Promise<void> {
    const { count } = await this.prisma.user.updateMany({
      where: { passwordResetTokenHash: hashInvitationToken(token), passwordResetExpiresAt: { gt: new Date() } },
      data: { passwordHash: await hashPassword(newPassword), passwordResetTokenHash: null, passwordResetExpiresAt: null },
    });
    if (!count) throw new BadRequestException('Lien de réinitialisation invalide ou expiré');
  }

  signToken(user: AuthUser): Promise<string> {
    return this.jwt.signAsync({ sub: user.id });
  }
}
