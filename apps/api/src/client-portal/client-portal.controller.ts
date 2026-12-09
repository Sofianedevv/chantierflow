import { Body, Controller, Get, Headers, HttpCode, Ip, Param, Post, Req, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { declineQuoteSchema, signQuoteSchema, type AuthUser, type DeclineQuoteInput, type SignQuoteInput } from '@chantierflow/shared';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import { pdfFile } from '../common/pdf/commercial-document.pdf.js';
import { Role } from '../generated/prisma/enums.js';
import { ClientPortalService } from './client-portal.service.js';

@Controller()
export class ClientPortalController {
  constructor(private readonly portal: ClientPortalService) {}

  @Post('quotes/:id/share')
  @Roles(Role.OWNER)
  share(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.portal.share(user.organizationId, id);
  }

  @Get('portal/:token')
  @Public()
  view(@Param('token') token: string) {
    return this.portal.view(token);
  }

  @Post('portal/:token/sign')
  @Public()
  @HttpCode(200)
  // shortcut: req.ip est l'IP du pair TCP ; derrière un reverse proxy, régler `trust proxy` d'Express pour garder l'IP du client.
  sign(@Param('token') token: string, @Body({ schema: signQuoteSchema }) body: SignQuoteInput, @Ip() ip: string) {
    return this.portal.sign(token, body, ip);
  }

  @Get('portal/:token/pdf')
  @Public()
  async pdf(@Param('token') token: string) {
    return pdfFile(await this.portal.pdf(token));
  }

  @Post('portal/:token/decline')
  @Public()
  @HttpCode(200)
  decline(@Param('token') token: string, @Body({ schema: declineQuoteSchema }) body: DeclineQuoteInput) {
    return this.portal.decline(token, body);
  }

  @Post('portal/:token/checkout-deposit')
  @Public()
  checkoutDeposit(@Param('token') token: string) {
    return this.portal.checkoutDeposit(token);
  }

  @Post('webhooks/stripe')
  @Public()
  @HttpCode(200)
  async stripeWebhook(@Req() req: RawBodyRequest<Request>, @Headers('stripe-signature') signature?: string) {
    await this.portal.handleStripeWebhook(req.rawBody, signature);
    return { received: true };
  }
}
