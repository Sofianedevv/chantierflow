import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  changeQuoteStatusSchema,
  createQuoteSchema,
  recordDepositSchema,
  updateQuoteSchema,
  type AuthUser,
  type ChangeQuoteStatusInput,
  type CreateQuoteInput,
  type RecordDepositInput,
  type UpdateQuoteInput,
} from '@chantierflow/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { pdfFile } from '../common/pdf/commercial-document.pdf.js';
import { Role } from '../generated/prisma/enums.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { QuotesService } from './quotes.service.js';

@Controller('quotes')
@Roles(Role.OWNER)
export class QuotesController {
  constructor(
    private readonly quotes: QuotesService,
    private readonly invoices: InvoicesService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.quotes.list(user.organizationId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: createQuoteSchema }) body: CreateQuoteInput) {
    return this.quotes.create(user.organizationId, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.quotes.get(user.organizationId, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: updateQuoteSchema }) body: UpdateQuoteInput) {
    return this.quotes.update(user.organizationId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.quotes.remove(user.organizationId, id);
  }

  @Post(':id/duplicate')
  duplicate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.quotes.duplicate(user.organizationId, id);
  }

  @Patch(':id/status')
  changeStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: changeQuoteStatusSchema }) body: ChangeQuoteStatusInput) {
    return this.quotes.changeStatus(user.organizationId, id, body);
  }

  @Post(':id/deposit')
  @HttpCode(200)
  recordDeposit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: recordDepositSchema }) body: RecordDepositInput) {
    return this.quotes.recordDeposit(user.organizationId, id, body);
  }

  @Get(':id/pdf')
  async pdf(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return pdfFile(await this.quotes.pdf(user.organizationId, id));
  }

  @Post(':id/convert-to-invoice')
  @HttpCode(201)
  convertToInvoice(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invoices.convertFromQuote(user.organizationId, id);
  }
}
