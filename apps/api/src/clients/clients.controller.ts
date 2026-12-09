import { Controller, Get } from '@nestjs/common';
import type { AuthUser } from '@chantierflow/shared';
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
}
