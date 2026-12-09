import { Controller, Get, Param } from '@nestjs/common';
import type { AuthUser } from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { InvoicesService } from './invoices.service.js';

@Controller('invoices')
@Roles(Role.OWNER)
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.invoices.list(user.organizationId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invoices.get(user.organizationId, id);
  }
}
