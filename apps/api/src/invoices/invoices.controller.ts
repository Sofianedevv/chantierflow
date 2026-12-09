import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { markInvoicePaidSchema, type AuthUser, type MarkInvoicePaidInput } from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { pdfFile } from '../common/pdf/commercial-document.pdf.js';
import { Role } from '../generated/prisma/enums.js';
import { InvoicesService } from './invoices.service.js';

/** Le contenu émis n'est jamais modifié (trigger invoices_immutable) : seuls l'encaissement, les relances et l'annulation par avoir évoluent. */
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

  @Post(':id/payment')
  @HttpCode(200)
  markPaid(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: markInvoicePaidSchema }) body: MarkInvoicePaidInput) {
    return this.invoices.markPaid(user.organizationId, id, body);
  }

  @Post(':id/reminders')
  @HttpCode(200)
  remind(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invoices.remind(user.organizationId, id);
  }

  @Post(':id/credit-note')
  createCreditNote(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invoices.createCreditNote(user.organizationId, id);
  }

  @Get(':id/pdf')
  async pdf(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return pdfFile(await this.invoices.pdf(user.organizationId, id));
  }
}
