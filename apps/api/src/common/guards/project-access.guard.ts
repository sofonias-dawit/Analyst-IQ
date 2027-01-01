import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GlobalRole, type ProjectRole } from '@analystiq/shared';
import {
  AuthenticatedUser,
  REQUIRED_PROJECT_ROLES_KEY,
} from '../decorators/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProjectAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredProjectRoles = this.reflector.getAllAndOverride<ProjectRole[]>(
      REQUIRED_PROJECT_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    const request = context.switchToHttp().getRequest<{
      params: { projectId?: string };
      user?: AuthenticatedUser;
      projectRole?: ProjectRole;
    }>();

    const projectId = request.params.projectId;
    if (!projectId) {
      return true;
    }
    const user = request.user;
    if (!user) {
      throw new ForbiddenException({ error: 'FORBIDDEN', message: 'Authentication required.' });
    }

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) {
      throw new NotFoundException({ error: 'PROJECT_NOT_FOUND', message: 'Project not found.' });
    }

    if (user.globalRole === GlobalRole.ADMIN) {
      request.projectRole = 'OWNER';
      return true;
    }

    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: user.id } },
      select: { role: true },
    });

    if (!membership) {
      // Return 404 to prevent unauthorized project ID enumeration.
      throw new NotFoundException({ error: 'PROJECT_NOT_FOUND', message: 'Project not found.' });
    }

    if (
      requiredProjectRoles &&
      requiredProjectRoles.length > 0 &&
      !requiredProjectRoles.includes(membership.role)
    ) {
      throw new ForbiddenException({
        error: 'INSUFFICIENT_PROJECT_ROLE',
        message: 'Your role in this project does not permit this action.',
      });
    }

    request.projectRole = membership.role;
    return true;
  }
}
