import { Body, Controller, Delete, Get, Post, Put } from '@nestjs/common';
import {
  organizationSettingsSchema,
  requestLogoUploadSchema,
  setLogoSchema,
  type AuthUser,
  type OrganizationSettingsInput,
  type RequestLogoUploadInput,
  type SetLogoInput,
} from '@chantierflow/shared';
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

  @Post('logo/upload-url')
  requestLogoUpload(@CurrentUser() user: AuthUser, @Body({ schema: requestLogoUploadSchema }) body: RequestLogoUploadInput) {
    return this.organization.requestLogoUpload(user.organizationId, body);
  }

  @Put('logo')
  setLogo(@CurrentUser() user: AuthUser, @Body({ schema: setLogoSchema }) body: SetLogoInput) {
    return this.organization.setLogo(user.organizationId, body.key);
  }

  @Delete('logo')
  deleteLogo(@CurrentUser() user: AuthUser) {
    return this.organization.deleteLogo(user.organizationId);
  }
}
