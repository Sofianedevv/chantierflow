import { Module } from '@nestjs/common';
import { MailService } from '../common/mail/mail.service.js';
import { B2BrouterPlatformAdapter, EInvoicingPlatformAdapter, MockApprovedPlatformAdapter } from './e-invoicing-platform.adapter.js';
import { InvoicesController } from './invoices.controller.js';
import { InvoicesService } from './invoices.service.js';

@Module({ controllers: [InvoicesController], providers: [InvoicesService, MailService, { provide: EInvoicingPlatformAdapter, useClass: process.env.B2BROUTER_API_KEY ? B2BrouterPlatformAdapter : MockApprovedPlatformAdapter }], exports: [InvoicesService] })
export class InvoicesModule {}
