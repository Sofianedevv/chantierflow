import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { catalogItemInputSchema, type AuthUser, type CatalogItemInput } from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { CatalogService } from './catalog.service.js';

@Controller('catalog')
@Roles(Role.OWNER)
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.catalog.list(user.organizationId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: catalogItemInputSchema }) body: CatalogItemInput) {
    return this.catalog.create(user.organizationId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.catalog.remove(user.organizationId, id);
  }
}
