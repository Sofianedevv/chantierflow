import { randomBytes } from 'node:crypto';
import { Body, Controller, Cookies, Get, HttpCode, Logger, Param, Post, Query, Redirect, Res, UseGuards } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  acceptInvitationSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type AcceptInvitationInput,
  type AuthUser,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
  type VerifyEmailInput,
} from '@telio/shared';
import { CurrentUser, Public } from './auth.decorators.js';
import { SESSION_COOKIE, SESSION_TTL_SECONDS } from './auth.constants.js';
import { AuthService } from './auth.service.js';
import { fetchGoogleProfile, GOOGLE_STATE_COOKIE, GOOGLE_STATE_TTL_SECONDS, googleAuthUrl, googleEnabled } from './google-oauth.js';

// Chemins relatifs : la réponse traverse le proxy /api du front, le navigateur les résout sur l'origine du site.
const loginError = (code: string) => ({ url: `/login?error=${code}` });

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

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

  /** Même réponse que le compte existe ou non. Limité par IP : chaque appel peut envoyer un email. */
  @Public()
  @Post('forgot-password')
  @UseGuards(ThrottlerGuard)
  @HttpCode(200)
  async forgotPassword(@Body({ schema: forgotPasswordSchema }) body: ForgotPasswordInput) {
    await this.auth.forgotPassword(body);
    return { message: 'Si un compte existe avec cette adresse, un lien de réinitialisation a été envoyé' };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  resetPassword(@Body({ schema: resetPasswordSchema }) body: ResetPasswordInput): Promise<void> {
    return this.auth.resetPassword(body);
  }

  @Public()
  @Post('verify-email')
  @HttpCode(204)
  verifyEmail(@Body({ schema: verifyEmailSchema }) body: VerifyEmailInput): Promise<void> {
    return this.auth.verifyEmail(body);
  }

  /** Chaque appel envoie un email : limité comme forgot-password. */
  @Post('resend-verification')
  @UseGuards(ThrottlerGuard)
  @HttpCode(204)
  resendVerification(@CurrentUser() user: AuthUser): Promise<void> {
    return this.auth.resendVerification(user);
  }

  /** Le front n'affiche « Continuer avec Google » que si les clés sont configurées. */
  @Public()
  @Get('providers')
  providers() {
    return { googleEnabled: googleEnabled() };
  }

  @Public()
  @Get('google')
  @Redirect()
  google(@Res({ passthrough: true }) res: unknown) {
    if (!googleEnabled()) return loginError('google_unavailable');
    // Anti-CSRF : la valeur revient dans l'URL de retour et doit égaler ce cookie, illisible par un autre site.
    const state = randomBytes(24).toString('base64url');
    this.adapterHost.httpAdapter.setCookie(res, GOOGLE_STATE_COOKIE, state, { ...this.cookieOptions, maxAge: GOOGLE_STATE_TTL_SECONDS });
    return { url: googleAuthUrl(state) };
  }

  @Public()
  @Get('google/callback')
  @Redirect()
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Cookies(GOOGLE_STATE_COOKIE) expectedState: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ) {
    this.adapterHost.httpAdapter.clearCookie(res, GOOGLE_STATE_COOKIE, this.cookieOptions);
    if (!googleEnabled()) return loginError('google_unavailable');
    if (error === 'access_denied') return loginError('google_cancelled');
    if (!code || !state || state !== expectedState) return loginError('google');
    try {
      const user = await this.startSession(res, await this.auth.google(await fetchGoogleProfile(code)));
      return { url: user.role === 'OWNER' ? '/dashboard' : '/terrain' };
    } catch (e) {
      this.logger.warn(`Connexion Google refusée : ${String(e)}`);
      return loginError('google');
    }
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
    this.adapterHost.httpAdapter.setCookie(res, SESSION_COOKIE, await this.auth.signToken(user), { ...this.cookieOptions, maxAge: SESSION_TTL_SECONDS });
    return user;
  }

  // Lax : le cookie part avec la navigation de retour depuis Google (GET de premier niveau).
  private readonly cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const };
}
