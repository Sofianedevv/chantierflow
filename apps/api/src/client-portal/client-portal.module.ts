import { Module } from '@nestjs/common';
import Stripe from 'stripe';
import { MailService } from '../common/mail/mail.service.js';
import { QuotesModule } from '../quotes/quotes.module.js';
import { ClientPortalController } from './client-portal.controller.js';
import { ClientPortalService } from './client-portal.service.js';

@Module({
  imports: [QuotesModule],
  controllers: [ClientPortalController],
  providers: [
    ClientPortalService,
    MailService,
    // null sans clé : le checkout répond 503 au lieu d'empêcher l'API de démarrer en local.
    { provide: Stripe, useFactory: () => (process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null) },
  ],
})
export class ClientPortalModule {}
