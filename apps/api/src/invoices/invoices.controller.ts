import { Body, Controller, Get, HttpCode, Param, Post, StreamableFile } from '@nestjs/common';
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

  @Post(':id/e-invoice')
  @HttpCode(200)
  submitEInvoice(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invoices.submitToPlatform(user.organizationId, id);
  }

  @Get(':id/facturx-xml')
  async facturXml(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const { xml, filename } = await this.invoices.facturXml(user.organizationId, id);
    return new StreamableFile(Buffer.from(xml), { type: 'application/xml; charset=utf-8', disposition: `inline; filename="${filename}"` });
  }

  @Get(':id/pdf')
  async pdf(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return pdfFile(await this.invoices.pdf(user.organizationId, id));
  }
}
