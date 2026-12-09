import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  acceptInvitationSchema,
  loginSchema,
  registerSchema,
  type AcceptInvitationInput,
  type AuthUser,
  type LoginInput,
  type RegisterInput,
} from '@chantierflow/shared';
import { CurrentUser, Public } from './auth.decorators.js';
import { SESSION_COOKIE, SESSION_TTL_SECONDS } from './auth.constants.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly adapterHost: HttpAdapterHost,
  ) {}

  @Public()
  @Post('register')
  async register(@Body({ schema: registerSchema }) body: RegisterInput, @Res({ passthrough: true }) res: unknown) {
    return this.startSession(res, await this.auth.register(body));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body({ schema: loginSchema }) body: LoginInput, @Res({ passthrough: true }) res: unknown) {
    return this.startSession(res, await this.auth.login(body));
  }

  /** Connexion démo 1 clic : aucun mot de passe ne transite par le client. */
  @Public()
  @Post('demo')
  @UseGuards(ThrottlerGuard) // Chaque appel crée une organisation : limité par IP (429 au-delà).
  @HttpCode(200)
  async demo(@Res({ passthrough: true }) res: unknown) {
    return this.startSession(res, await this.auth.demo());
  }

  @Public()
  @Get('invitations/:token')
  invitation(@Param('token') token: string) {
    return this.auth.invitation(token);
  }

  /** L'invité choisit son mot de passe et repart connecté. */
  @Public()
  @Post('invitations/:token/accept')
  async acceptInvitation(@Param('token') token: string, @Body({ schema: acceptInvitationSchema }) body: AcceptInvitationInput, @Res({ passthrough: true }) res: unknown) {
    return this.startSession(res, await this.auth.acceptInvitation(token, body));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: unknown): void {
    this.adapterHost.httpAdapter.clearCookie(res, SESSION_COOKIE);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }

  private async startSession(res: unknown, user: AuthUser): Promise<AuthUser> {
    this.adapterHost.httpAdapter.setCookie(res, SESSION_COOKIE, await this.auth.signToken(user), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_TTL_SECONDS,
    });
    return user;
  }
}
