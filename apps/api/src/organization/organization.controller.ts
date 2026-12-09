import { Body, Controller, Get, Put } from '@nestjs/common';
import { organizationSettingsSchema, type AuthUser, type OrganizationSettingsInput } from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { OrganizationService } from './organization.service.js';

@Controller('organization')
@Roles(Role.OWNER)
export class OrganizationController {
  constructor(private readonly organization: OrganizationService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.organization.get(user.organizationId);
  }

  /** Remplacement complet : le formulaire renvoie toujours tous les champs. */
  @Put()
  update(@CurrentUser() user: AuthUser, @Body({ schema: organizationSettingsSchema }) body: OrganizationSettingsInput) {
    return this.organization.update(user.organizationId, body);
  }
}
