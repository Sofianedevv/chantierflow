import { Controller, Get, Param } from '@nestjs/common';
import type { AuthUser } from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { QuotesService } from './quotes.service.js';

@Controller('quotes')
@Roles(Role.OWNER)
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.quotes.list(user.organizationId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.quotes.get(user.organizationId, id);
  }
}
