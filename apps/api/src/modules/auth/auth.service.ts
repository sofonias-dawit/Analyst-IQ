import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { GlobalRole, type PublicUser } from '@analystiq/shared';
import type {
  LoginInput,
  PasswordResetConfirmInput,
  PasswordResetRequestInput,
  RegisterInput,
} from '@analystiq/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../common/crypto/password.util';
import { getEnv } from '../../config/env';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  toPublicUser(user: {
    id: string;
    email: string;
    fullName: string;
    globalRole: GlobalRole;
    isActive: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
  }): PublicUser {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      globalRole: user.globalRole,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async register(
    input: RegisterInput,
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<IssuedTokens> {
    const env = getEnv();
    const existingCount = await this.prisma.user.count();

    if (existingCount > 0 && !env.ALLOW_OPEN_REGISTRATION) {
      throw new ForbiddenException({
        error: 'REGISTRATION_DISABLED',
        message: 'Self-registration is disabled. Please contact an administrator.',
      });
    }

    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new ConflictException({
        error: 'EMAIL_EXISTS',
        message: 'An account with this email already exists.',
      });
    }

    // First user on a fresh instance automatically becomes ADMIN (D-10).
    const globalRole = existingCount === 0 ? GlobalRole.ADMIN : GlobalRole.BUSINESS_ANALYST;

    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        fullName: input.fullName,
        passwordHash: hashPassword(input.password),
        globalRole,
        lastLoginAt: new Date(),
      },
    });

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'USER_REGISTERED',
        entityType: 'USER',
        entityId: user.id,
        metadata: { globalRole },
      },
    });

    return this.issueSessionTokens(user, meta);
  }

  async login(
    input: LoginInput,
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<IssuedTokens> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !user.isActive || !verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedException({
        error: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.issueSessionTokens(updated, meta);
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<IssuedTokens> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        error: 'REFRESH_MISSING',
        message: 'Refresh token missing.',
      });
    }

    const tokenHash = sha256Hex(rawRefreshToken);
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (!session) {
      throw new UnauthorizedException({
        error: 'REFRESH_INVALID',
        message: 'Session is invalid or expired.',
      });
    }

    // Reuse detection: revoke entire token family if a previously revoked token is presented.
    if (session.revokedAt) {
      await this.prisma.session.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        error: 'REFRESH_REUSED',
        message: 'Session invalidated for security. Please log in again.',
      });
    }

    if (session.expiresAt < new Date() || !session.user.isActive) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        error: 'REFRESH_EXPIRED',
        message: 'Session expired. Please log in again.',
      });
    }

    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    return this.issueSessionTokens(session.user, meta, session.familyId);
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = sha256Hex(rawRefreshToken);
    await this.prisma.session.updateMany({
      where: { refreshTokenHash: tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async requestPasswordReset(input: PasswordResetRequestInput): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    // Always return generic response to prevent account enumeration.
    if (user && user.isActive) {
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      });

      if (getEnv().NODE_ENV !== 'production') {
        this.logger.log(
          `[DEV MAILER] Password reset requested for ${user.email}. Token issued (expires ${expiresAt.toISOString()}).`,
        );
      }
    }

    return {
      message: 'If an active account matches that email, password reset instructions have been issued.',
    };
  }

  async confirmPasswordReset(input: PasswordResetConfirmInput): Promise<{ message: string }> {
    const tokenHash = sha256Hex(input.token);
    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt < new Date()) {
      throw new BadRequestException({
        error: 'INVALID_RESET_TOKEN',
        message: 'Password reset token is invalid or expired.',
      });
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: hashPassword(input.newPassword) },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.session.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { message: 'Password updated successfully. Please log in.' };
  }

  private async issueSessionTokens(
    user: {
      id: string;
      email: string;
      fullName: string;
      globalRole: GlobalRole;
      isActive: boolean;
      lastLoginAt: Date | null;
      createdAt: Date;
    },
    meta: { userAgent?: string; ipAddress?: string },
    familyId?: string,
  ): Promise<IssuedTokens> {
    const env = getEnv();
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.globalRole },
      {
        secret: env.JWT_ACCESS_SECRET,
        expiresIn: env.JWT_ACCESS_EXPIRES_IN as `${number}${'s' | 'm' | 'h' | 'd'}`,
      },
    );

    const refreshToken = generateOpaqueToken(48);
    const csrfToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await this.prisma.session.create({
      data: {
        userId: user.id,
        familyId: familyId ?? generateOpaqueToken(16),
        refreshTokenHash: sha256Hex(refreshToken),
        userAgent: meta.userAgent?.slice(0, 300),
        ipAddress: meta.ipAddress?.slice(0, 64),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      csrfToken,
      user: this.toPublicUser(user),
    };
  }
}
