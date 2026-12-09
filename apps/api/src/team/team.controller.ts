import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  createInvitationSchema,
  updateMemberRoleSchema,
  type AuthUser,
  type CreateInvitationInput,
  type UpdateMemberRoleInput,
} from '@chantierflow/shared';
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

  @Get('invitations')
  listInvitations(@CurrentUser() user: AuthUser) {
    return this.team.listInvitations(user.organizationId);
  }

  @Post('invitations')
  invite(@CurrentUser() user: AuthUser, @Body({ schema: createInvitationSchema }) body: CreateInvitationInput) {
    return this.team.invite(user.organizationId, body);
  }

  @Delete('invitations/:id')
  @HttpCode(204)
  revokeInvitation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.team.revokeInvitation(user.organizationId, id);
  }

  @Patch('members/:id/role')
  updateRole(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: updateMemberRoleSchema }) body: UpdateMemberRoleInput) {
    return this.team.updateRole(user.organizationId, id, body.role);
  }

  @Delete('members/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.team.remove(user.organizationId, id);
  }
}
