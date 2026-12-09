import { Module } from '@nestjs/common';
import { MailService } from '../common/mail/mail.service.js';
import { EInvoicingPlatformAdapter, MockApprovedPlatformAdapter } from './e-invoicing-platform.adapter.js';
import { InvoicesController } from './invoices.controller.js';
import { InvoicesService } from './invoices.service.js';

@Module({ controllers: [InvoicesController], providers: [InvoicesService, MailService, { provide: EInvoicingPlatformAdapter, useClass: MockApprovedPlatformAdapter }], exports: [InvoicesService] })
export class InvoicesModule {}
