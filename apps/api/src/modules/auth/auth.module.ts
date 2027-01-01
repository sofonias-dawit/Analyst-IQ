import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Module,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  COOKIE_NAMES,
  loginSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerSchema,
  type LoginInput,
  type PasswordResetConfirmInput,
  type PasswordResetRequestInput,
  type RegisterInput,
} from '@analystiq/shared';
import { Public, SkipCsrf } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { getEnv } from '../../config/env';
import { AuthService, IssuedTokens } from './auth.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.authService.register(body, this.extractMeta(req));
    this.setAuthCookies(res, tokens);
    return { user: tokens.user };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.authService.login(body, this.extractMeta(req));
    this.setAuthCookies(res, tokens);
    return { user: tokens.user };
  }

  @Public()
  @SkipCsrf()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const rawRefresh = req.cookies?.[COOKIE_NAMES.REFRESH_TOKEN];
    const tokens = await this.authService.refresh(rawRefresh, this.extractMeta(req));
    this.setAuthCookies(res, tokens);
    return { user: tokens.user };
  }

  @SkipCsrf()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const rawRefresh = req.cookies?.[COOKIE_NAMES.REFRESH_TOKEN];
    await this.authService.logout(rawRefresh);
    this.clearAuthCookies(res);
    return { message: 'Logged out successfully.' };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('password-reset/request')
  async requestPasswordReset(
    @Body(new ZodValidationPipe(passwordResetRequestSchema)) body: PasswordResetRequestInput,
  ) {
    return this.authService.requestPasswordReset(body);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('password-reset/confirm')
  async confirmPasswordReset(
    @Body(new ZodValidationPipe(passwordResetConfirmSchema)) body: PasswordResetConfirmInput,
  ) {
    return this.authService.confirmPasswordReset(body);
  }

  private extractMeta(req: Request) {
    return {
      userAgent: req.header('user-agent'),
      ipAddress: req.ip,
    };
  }

  private setAuthCookies(res: Response, tokens: IssuedTokens): void {
    const env = getEnv();
    const base = {
      secure: env.COOKIE_SECURE,
      sameSite: 'lax' as const,
      path: '/',
      ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    };

    res.cookie(COOKIE_NAMES.ACCESS_TOKEN, tokens.accessToken, {
      ...base,
      httpOnly: true,
      maxAge: 15 * 60 * 1000,
    });
    res.cookie(COOKIE_NAMES.REFRESH_TOKEN, tokens.refreshToken, {
      ...base,
      httpOnly: true,
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
    // Readable by frontend to echo back in x-csrf-token header (double-submit defense).
    res.cookie(COOKIE_NAMES.CSRF_TOKEN, tokens.csrfToken, {
      ...base,
      httpOnly: false,
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: Response): void {
    const env = getEnv();
    const base = {
      secure: env.COOKIE_SECURE,
      sameSite: 'lax' as const,
      path: '/',
      ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    };
    res.clearCookie(COOKIE_NAMES.ACCESS_TOKEN, { ...base, httpOnly: true });
    res.clearCookie(COOKIE_NAMES.REFRESH_TOKEN, { ...base, httpOnly: true });
    res.clearCookie(COOKIE_NAMES.CSRF_TOKEN, { ...base, httpOnly: false });
  }
}

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
