import { ConflictException, Injectable } from '@nestjs/common';
import type { AuthUser, CreateCollaboratorInput } from '@chantierflow/shared';
import { authUserSelect } from '../auth/auth.service.js';
import { hashPassword } from '../auth/password.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class TeamService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string): Promise<AuthUser[]> {
    return this.prisma.user.findMany({ where: { organizationId }, select: authUserSelect, orderBy: { name: 'asc' } });
  }

  async createCollaborator(organizationId: string, { name, email, password }: CreateCollaboratorInput): Promise<AuthUser> {
    try {
      return await this.prisma.user.create({
        data: { organizationId, name, email, role: 'COLLABORATOR', passwordHash: await hashPassword(password) },
        select: authUserSelect,
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Email déjà utilisé');
      throw e;
    }
  }
}
