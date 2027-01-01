import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { GlobalRole, ProjectRole } from '@analystiq/shared';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  globalRole: GlobalRole;
}

export const IS_PUBLIC_KEY = 'isPublic';
export const REQUIRED_GLOBAL_ROLES_KEY = 'requiredGlobalRoles';
export const REQUIRED_PROJECT_ROLES_KEY = 'requiredProjectRoles';
export const SKIP_CSRF_KEY = 'skipCsrf';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);
export const Roles = (...roles: GlobalRole[]) => SetMetadata(REQUIRED_GLOBAL_ROLES_KEY, roles);
export const ProjectRoles = (...roles: ProjectRole[]) =>
  SetMetadata(REQUIRED_PROJECT_ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return request.user;
  },
);
