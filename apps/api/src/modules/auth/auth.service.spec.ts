import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { GlobalRole } from '@analystiq/shared';
import { hashPassword } from '../../common/crypto/password.util';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { resetEnvCache } from '../../config/env';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/analystiq',
      JWT_ACCESS_SECRET: 'test-secret-that-is-definitely-longer-than-32-chars',
      ALLOW_OPEN_REGISTRATION: 'true',
    };
    resetEnvCache();
  });

  afterAll(() => {
    process.env = originalEnv;
    resetEnvCache();
  });

  it('promotes the very first registered user to ADMIN', async () => {
    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'u1',
          ...data,
          isActive: true,
          createdAt: new Date(),
        })),
      },
      activityLog: { create: jest.fn().mockResolvedValue({}) },
      session: { create: jest.fn().mockResolvedValue({}) },
    } as unknown as PrismaService;

    const jwt = { signAsync: jest.fn().mockResolvedValue('jwt-token') } as unknown as JwtService;
    const service = new AuthService(prisma, jwt);

    const result = await service.register(
      { email: 'first@example.com', password: 'StrongPassword123!', fullName: 'First Admin' },
      {},
    );

    expect(result.user.globalRole).toBe(GlobalRole.ADMIN);
    expect(result.accessToken).toBe('jwt-token');
    expect((result.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it('rejects duplicate email registration with 409', async () => {
    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue({ id: 'existing' }),
      },
    } as unknown as PrismaService;
    const jwt = new JwtService();
    const service = new AuthService(prisma, jwt);

    await expect(
      service.register(
        { email: 'dup@example.com', password: 'StrongPassword123!', fullName: 'Dup User' },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('revokes entire session family on refresh token reuse', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    const prisma = {
      session: {
        findUnique: jest.fn().mockResolvedValue({
          id: 's1',
          familyId: 'fam-1',
          revokedAt: new Date(),
          expiresAt: new Date(Date.now() + 60_000),
          user: { id: 'u1', isActive: true },
        }),
        updateMany,
      },
    } as unknown as PrismaService;
    const jwt = new JwtService();
    const service = new AuthService(prisma, jwt);

    await expect(service.refresh('reused-raw-token', {})).rejects.toThrow(UnauthorizedException);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { familyId: 'fam-1', revokedAt: null },
      }),
    );
  });

  it('rejects invalid login credentials', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          email: 'user@example.com',
          isActive: true,
          passwordHash: hashPassword('CorrectPassword123!'),
        }),
      },
    } as unknown as PrismaService;
    const jwt = new JwtService();
    const service = new AuthService(prisma, jwt);

    await expect(
      service.login({ email: 'user@example.com', password: 'WrongPassword123!' }, {}),
    ).rejects.toThrow(UnauthorizedException);
  });
});
