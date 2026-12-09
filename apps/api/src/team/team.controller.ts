import { Body, Controller, Get, Post } from '@nestjs/common';
import { createCollaboratorSchema, type AuthUser, type CreateCollaboratorInput } from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { TeamService } from './team.service.js';

@Controller('team')
@Roles(Role.OWNER)
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.team.list(user.organizationId);
  }

  @Post('collaborators')
  create(@CurrentUser() user: AuthUser, @Body({ schema: createCollaboratorSchema }) body: CreateCollaboratorInput) {
    return this.team.createCollaborator(user.organizationId, body);
  }
}
