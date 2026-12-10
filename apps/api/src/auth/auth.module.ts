import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { MailService } from '../common/mail/mail.service.js';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller.js';
import { DEMO_THROTTLE, SESSION_TTL_SECONDS } from './auth.constants.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RolesGuard } from './roles.guard.js';

@Module({
  imports: [
    // Pas de garde globale : seuls POST /auth/demo, /auth/forgot-password et /auth/resend-verification sont limités (@UseGuards(ThrottlerGuard)). Stockage en mémoire, par instance.
    ThrottlerModule.forRoot([DEMO_THROTTLE]),
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_SECRET;
        if (!secret) throw new Error('JWT_SECRET manquant (voir .env.example)');
        return { secret, signOptions: { expiresIn: SESSION_TTL_SECONDS } };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    MailService,
    // Ordre significatif : authentification puis rôles, sur toutes les routes.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
