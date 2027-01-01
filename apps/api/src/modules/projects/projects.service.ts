import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GlobalRole,
  ProjectRole,
  ProjectStatus,
  RequirementStatus,
  type AddProjectMemberInput,
  type CreateProjectInput,
  type PaginatedResponse,
  type ProjectListQuery,
  type ProjectSummary,
  type UpdateProjectInput,
  type UpdateProjectMemberInput,
} from '@analystiq/shared';
import { slugify } from '../../common/crypto/password.util';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    user: AuthenticatedUser,
    query: ProjectListQuery,
  ): Promise<PaginatedResponse<ProjectSummary>> {
    const where: Record<string, unknown> = {
      status: query.status ?? ProjectStatus.ACTIVE,
      ...(user.globalRole !== GlobalRole.ADMIN
        ? { members: { some: { userId: user.id } } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, projects] = await Promise.all([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          members: { where: { userId: user.id }, select: { role: true } },
          _count: {
            select: {
              members: true,
              documents: true,
              requirements: true,
              generatedArtifacts: true,
            },
          },
        },
      }),
    ]);

    const summaries = await Promise.all(
      projects.map(async (project) => {
        const [approvedCount, pendingCount, openFindingCount] = await Promise.all([
          this.prisma.requirement.count({
            where: { projectId: project.id, status: RequirementStatus.APPROVED },
          }),
          this.prisma.requirement.count({
            where: {
              projectId: project.id,
              status: { in: [RequirementStatus.DRAFT, RequirementStatus.UNDER_REVIEW] },
            },
          }),
          this.prisma.analysisFinding.count({
            where: { projectId: project.id, status: 'OPEN' },
          }),
        ]);

        return {
          id: project.id,
          name: project.name,
          slug: project.slug,
          description: project.description,
          targetErp: project.targetErp,
          status: project.status,
          createdAt: project.createdAt.toISOString(),
          updatedAt: project.updatedAt.toISOString(),
          archivedAt: project.archivedAt ? project.archivedAt.toISOString() : null,
          memberCount: project._count.members,
          documentCount: project._count.documents,
          requirementCount: project._count.requirements,
          approvedRequirementCount: approvedCount,
          pendingReviewCount: pendingCount,
          openFindingCount,
          artifactCount: project._count.generatedArtifacts,
          myRole:
            project.members[0]?.role ??
            (user.globalRole === GlobalRole.ADMIN ? ProjectRole.OWNER : null),
        } satisfies ProjectSummary;
      }),
    );

    return {
      data: summaries,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async create(user: AuthenticatedUser, input: CreateProjectInput): Promise<ProjectSummary> {
    const project = await this.prisma.project.create({
      data: {
        name: input.name,
        slug: slugify(input.name),
        description: input.description ?? null,
        targetErp: input.targetErp,
        createdById: user.id,
        members: {
          create: { userId: user.id, role: ProjectRole.OWNER },
        },
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId: project.id,
        actorId: user.id,
        action: 'PROJECT_CREATED',
        entityType: 'PROJECT',
        entityId: project.id,
        metadata: { name: project.name, targetErp: project.targetErp },
      },
    });

    return {
      id: project.id,
      name: project.name,
      slug: project.slug,
      description: project.description,
      targetErp: project.targetErp,
      status: project.status,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
      archivedAt: null,
      memberCount: 1,
      documentCount: 0,
      requirementCount: 0,
      approvedRequirementCount: 0,
      pendingReviewCount: 0,
      openFindingCount: 0,
      artifactCount: 0,
      myRole: ProjectRole.OWNER,
    };
  }

  async getById(user: AuthenticatedUser, projectId: string): Promise<ProjectSummary> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: { where: { userId: user.id }, select: { role: true } },
        _count: {
          select: {
            members: true,
            documents: true,
            requirements: true,
            generatedArtifacts: true,
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException({ error: 'PROJECT_NOT_FOUND', message: 'Project not found.' });
    }

    const [approvedCount, pendingCount, openFindingCount] = await Promise.all([
      this.prisma.requirement.count({
        where: { projectId, status: RequirementStatus.APPROVED },
      }),
      this.prisma.requirement.count({
        where: {
          projectId,
          status: { in: [RequirementStatus.DRAFT, RequirementStatus.UNDER_REVIEW] },
        },
      }),
      this.prisma.analysisFinding.count({
        where: { projectId, status: 'OPEN' },
      }),
    ]);

    return {
      id: project.id,
      name: project.name,
      slug: project.slug,
      description: project.description,
      targetErp: project.targetErp,
      status: project.status,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
      archivedAt: project.archivedAt ? project.archivedAt.toISOString() : null,
      memberCount: project._count.members,
      documentCount: project._count.documents,
      requirementCount: project._count.requirements,
      approvedRequirementCount: approvedCount,
      pendingReviewCount: pendingCount,
      openFindingCount,
      artifactCount: project._count.generatedArtifacts,
      myRole:
        project.members[0]?.role ??
        (user.globalRole === GlobalRole.ADMIN ? ProjectRole.OWNER : null),
    };
  }

  async update(
    user: AuthenticatedUser,
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectSummary> {
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.targetErp !== undefined ? { targetErp: input.targetErp } : {}),
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: 'PROJECT_UPDATED',
        entityType: 'PROJECT',
        entityId: projectId,
        metadata: input as object,
      },
    });

    return this.getById(user, projectId);
  }

  async setStatus(
    user: AuthenticatedUser,
    projectId: string,
    status: ProjectStatus,
  ): Promise<ProjectSummary> {
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        status,
        archivedAt: status === ProjectStatus.ARCHIVED ? new Date() : null,
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: status === ProjectStatus.ARCHIVED ? 'PROJECT_ARCHIVED' : 'PROJECT_RESTORED',
        entityType: 'PROJECT',
        entityId: projectId,
      },
    });

    return this.getById(user, projectId);
  }

  async listMembers(projectId: string) {
    const members = await this.prisma.projectMember.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
      include: {
        user: {
          select: { id: true, email: true, fullName: true, globalRole: true, isActive: true },
        },
      },
    });
    return {
      data: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        createdAt: m.createdAt.toISOString(),
        user: m.user,
      })),
    };
  }

  async addMember(
    actor: AuthenticatedUser,
    projectId: string,
    input: AddProjectMemberInput,
  ) {
    const targetUser = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, email: true, fullName: true, globalRole: true, isActive: true },
    });
    if (!targetUser || !targetUser.isActive) {
      throw new NotFoundException({
        error: 'USER_NOT_FOUND',
        message: 'No active user found with that email address.',
      });
    }

    const existing = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: targetUser.id } },
    });
    if (existing) {
      throw new ConflictException({
        error: 'MEMBER_EXISTS',
        message: 'User is already a member of this project.',
      });
    }

    const member = await this.prisma.projectMember.create({
      data: { projectId, userId: targetUser.id, role: input.role },
      include: {
        user: {
          select: { id: true, email: true, fullName: true, globalRole: true, isActive: true },
        },
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: actor.id,
        action: 'MEMBER_ADDED',
        entityType: 'PROJECT_MEMBER',
        entityId: member.id,
        metadata: { email: targetUser.email, role: input.role },
      },
    });

    return {
      id: member.id,
      userId: member.userId,
      role: member.role,
      createdAt: member.createdAt.toISOString(),
      user: member.user,
    };
  }

  async updateMemberRole(
    actor: AuthenticatedUser,
    projectId: string,
    memberId: string,
    input: UpdateProjectMemberInput,
  ) {
    const member = await this.prisma.projectMember.findFirst({
      where: { id: memberId, projectId },
    });
    if (!member) {
      throw new NotFoundException('Project member not found.');
    }

    const updated = await this.prisma.projectMember.update({
      where: { id: memberId },
      data: { role: input.role },
      include: {
        user: {
          select: { id: true, email: true, fullName: true, globalRole: true, isActive: true },
        },
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: actor.id,
        action: 'MEMBER_ROLE_UPDATED',
        entityType: 'PROJECT_MEMBER',
        entityId: memberId,
        metadata: { role: input.role },
      },
    });

    return {
      id: updated.id,
      userId: updated.userId,
      role: updated.role,
      createdAt: updated.createdAt.toISOString(),
      user: updated.user,
    };
  }

  async removeMember(actor: AuthenticatedUser, projectId: string, memberId: string) {
    const member = await this.prisma.projectMember.findFirst({
      where: { id: memberId, projectId },
    });
    if (!member) {
      throw new NotFoundException('Project member not found.');
    }

    if (member.role === ProjectRole.OWNER) {
      const ownerCount = await this.prisma.projectMember.count({
        where: { projectId, role: ProjectRole.OWNER },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException({
          error: 'LAST_OWNER',
          message: 'A project must retain at least one owner.',
        });
      }
    }

    await this.prisma.projectMember.delete({ where: { id: memberId } });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: actor.id,
        action: 'MEMBER_REMOVED',
        entityType: 'PROJECT_MEMBER',
        entityId: memberId,
      },
    });

    return { message: 'Member removed.' };
  }

  async listActivity(projectId: string, limit = 30) {
    const logs = await this.prisma.activityLog.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100),
      include: { actor: { select: { id: true, fullName: true, email: true } } },
    });
    return {
      data: logs.map((l) => ({
        id: l.id,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        metadata: l.metadata,
        actorName: l.actor?.fullName ?? 'System',
        createdAt: l.createdAt.toISOString(),
      })),
    };
  }
}
