import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { COOKIE_NAMES, type GlobalRole } from '@analystiq/shared';
import { AuthenticatedUser, IS_PUBLIC_KEY } from '../decorators/auth.decorators';
import { getEnv } from '../../config/env';
import { PrismaService } from '../prisma/prisma.service';

interface AccessJwtPayload {
  sub: string;
  email: string;
  role: GlobalRole;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException({
        error: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    let payload: AccessJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessJwtPayload>(token, {
        secret: getEnv().JWT_ACCESS_SECRET,
      });
    } catch {
      throw new UnauthorizedException({
        error: 'TOKEN_INVALID',
        message: 'Access token is invalid or expired.',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, fullName: true, globalRole: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        error: 'ACCOUNT_DISABLED',
        message: 'User account is missing or disabled.',
      });
    }

    request.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      globalRole: user.globalRole,
    };
    return true;
  }

  private extractToken(request: Request): string | null {
    const cookieToken = request.cookies?.[COOKIE_NAMES.ACCESS_TOKEN];
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      return cookieToken;
    }
    return null;
  }
}
