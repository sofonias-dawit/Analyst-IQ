import { ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { COOKIE_NAMES, CSRF_HEADER_NAME, GlobalRole, ProjectRole } from '@analystiq/shared';
import { CsrfGuard } from './csrf.guard';
import { GlobalRoleGuard } from './global-role.guard';
import { ProjectAccessGuard } from './project-access.guard';
import type { PrismaService } from '../prisma/prisma.service';

function makeContext(req: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('Security guards', () => {
  describe('CsrfGuard', () => {
    it('allows safe methods without CSRF header', () => {
      const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
      const guard = new CsrfGuard(reflector);
      expect(guard.canActivate(makeContext({ method: 'GET' }))).toBe(true);
    });

    it('blocks mutating requests when CSRF cookie/header mismatch', () => {
      const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
      const guard = new CsrfGuard(reflector);
      const ctx = makeContext({
        method: 'POST',
        cookies: { [COOKIE_NAMES.CSRF_TOKEN]: 'token-a' },
        header: (name: string) => (name === CSRF_HEADER_NAME ? 'token-b' : undefined),
      });
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('allows mutating requests with matching CSRF cookie and header', () => {
      const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
      const guard = new CsrfGuard(reflector);
      const ctx = makeContext({
        method: 'PATCH',
        cookies: { [COOKIE_NAMES.CSRF_TOKEN]: 'match-token' },
        header: (name: string) => (name === CSRF_HEADER_NAME ? 'match-token' : undefined),
      });
      expect(guard.canActivate(ctx)).toBe(true);
    });
  });

  describe('GlobalRoleGuard', () => {
    it('rejects users without required global role', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([GlobalRole.ADMIN]),
      } as unknown as Reflector;
      const guard = new GlobalRoleGuard(reflector);
      const ctx = makeContext({ user: { id: 'u1', globalRole: GlobalRole.BUSINESS_ANALYST } });
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('allows users with matching global role', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([GlobalRole.ADMIN]),
      } as unknown as Reflector;
      const guard = new GlobalRoleGuard(reflector);
      const ctx = makeContext({ user: { id: 'u1', globalRole: GlobalRole.ADMIN } });
      expect(guard.canActivate(ctx)).toBe(true);
    });
  });

  describe('ProjectAccessGuard', () => {
    it('returns 404 for non-member attempting to access another project (IDOR defense)', async () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(undefined),
      } as unknown as Reflector;
      const prisma = {
        project: { findUnique: jest.fn().mockResolvedValue({ id: 'p1' }) },
        projectMember: { findUnique: jest.fn().mockResolvedValue(null) },
      } as unknown as PrismaService;
      const guard = new ProjectAccessGuard(reflector, prisma);

      const ctx = makeContext({
        params: { projectId: 'p1' },
        user: { id: 'u-outsider', globalRole: GlobalRole.BUSINESS_ANALYST },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(NotFoundException);
    });

    it('blocks REVIEWER from OWNER-only project actions', async () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([ProjectRole.OWNER]),
      } as unknown as Reflector;
      const prisma = {
        project: { findUnique: jest.fn().mockResolvedValue({ id: 'p1' }) },
        projectMember: { findUnique: jest.fn().mockResolvedValue({ role: ProjectRole.REVIEWER }) },
      } as unknown as PrismaService;
      const guard = new ProjectAccessGuard(reflector, prisma);

      const ctx = makeContext({
        params: { projectId: 'p1' },
        user: { id: 'u-rev', globalRole: GlobalRole.REVIEWER },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('grants ADMIN owner access to any existing project', async () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([ProjectRole.OWNER]),
      } as unknown as Reflector;
      const prisma = {
        project: { findUnique: jest.fn().mockResolvedValue({ id: 'p1' }) },
        projectMember: { findUnique: jest.fn() },
      } as unknown as PrismaService;
      const guard = new ProjectAccessGuard(reflector, prisma);

      const req: Record<string, unknown> = {
        params: { projectId: 'p1' },
        user: { id: 'u-admin', globalRole: GlobalRole.ADMIN },
      };
      expect(await guard.canActivate(makeContext(req))).toBe(true);
      expect(req.projectRole).toBe(ProjectRole.OWNER);
    });
  });
});
