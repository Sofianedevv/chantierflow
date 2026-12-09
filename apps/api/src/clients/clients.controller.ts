import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { clientInputSchema, type AuthUser, type ClientInput } from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { ClientsService } from './clients.service.js';

@Controller('clients')
@Roles(Role.OWNER)
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.clients.list(user.organizationId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: clientInputSchema }) body: ClientInput) {
    return this.clients.create(user.organizationId, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.clients.get(user.organizationId, id);
  }

  /** Remplacement complet : le formulaire renvoie toujours tous les champs. */
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: clientInputSchema }) body: ClientInput) {
    return this.clients.update(user.organizationId, id, body);
  }
}
