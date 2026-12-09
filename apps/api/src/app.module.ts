import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { StorageModule } from '@nestjs/storage';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ClientsModule } from './clients/clients.module.js';
import { ClientPortalModule } from './client-portal/client-portal.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { FilesController } from './common/storage/files.controller.js';
import { createStorageOptions } from './common/storage/storage.config.js';
import { InterventionsModule } from './interventions/interventions.module.js';
import { InvoicesModule } from './invoices/invoices.module.js';
import { OrganizationModule } from './organization/organization.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { QuotesModule } from './quotes/quotes.module.js';
import { TeamModule } from './team/team.module.js';

@Module({
  imports: [
    PrismaModule,
    StorageModule.forRootAsync({ useFactory: createStorageOptions }),
    AuthModule,
    ClientsModule, TeamModule, InterventionsModule, QuotesModule, InvoicesModule, ClientPortalModule, CatalogModule, OrganizationModule,
  ],
  controllers: [AppController, FilesController],
  providers: [AppService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
