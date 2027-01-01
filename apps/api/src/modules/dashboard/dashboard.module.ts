import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  GlobalRole,
  ProjectStatus,
  RequirementStatus,
  type DashboardSummary,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * All KPIs are computed directly from live PostgreSQL records (zero placeholder data).
   */
  @Get('summary')
  async getSummary(@CurrentUser() user: AuthenticatedUser): Promise<DashboardSummary> {
    const projectFilter =
      user.globalRole === GlobalRole.ADMIN
        ? {}
        : { members: { some: { userId: user.id } } };

    const accessibleProjects = await this.prisma.project.findMany({
      where: projectFilter,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        name: true,
        targetErp: true,
        status: true,
        _count: {
          select: {
            documents: true,
            requirements: true,
            generatedArtifacts: true,
          },
        },
      },
    });

    const projectIds = accessibleProjects.map((p) => p.id);

    if (projectIds.length === 0) {
      return {
        totalProjects: 0,
        activeProjects: 0,
        uploadedDocuments: 0,
        extractedRequirements: 0,
        approvedRequirements: 0,
        pendingReviews: 0,
        detectedConflicts: 0,
        generatedDocuments: 0,
        projectProgress: [],
        recentActivity: [],
      };
    }

    const [
      uploadedDocuments,
      extractedRequirements,
      approvedRequirements,
      pendingReviews,
      detectedConflicts,
      generatedDocuments,
      approvedByProject,
      recentLogs,
    ] = await Promise.all([
      this.prisma.document.count({ where: { projectId: { in: projectIds } } }),
      this.prisma.requirement.count({ where: { projectId: { in: projectIds } } }),
      this.prisma.requirement.count({
        where: { projectId: { in: projectIds }, status: RequirementStatus.APPROVED },
      }),
      this.prisma.requirement.count({
        where: {
          projectId: { in: projectIds },
          status: { in: [RequirementStatus.DRAFT, RequirementStatus.UNDER_REVIEW] },
        },
      }),
      this.prisma.analysisFinding.count({
        where: { projectId: { in: projectIds }, status: 'OPEN' },
      }),
      this.prisma.generatedArtifact.count({ where: { projectId: { in: projectIds } } }),
      this.prisma.requirement.groupBy({
        by: ['projectId'],
        where: { projectId: { in: projectIds }, status: RequirementStatus.APPROVED },
        _count: { _all: true },
      }),
      this.prisma.activityLog.findMany({
        where: { projectId: { in: projectIds } },
        orderBy: { createdAt: 'desc' },
        take: 12,
        include: {
          actor: { select: { fullName: true } },
          project: { select: { name: true } },
        },
      }),
    ]);

    const approvedMap = new Map(approvedByProject.map((row) => [row.projectId, row._count._all]));

    const activeProjects = accessibleProjects.filter((p) => p.status === ProjectStatus.ACTIVE);

    return {
      totalProjects: accessibleProjects.length,
      activeProjects: activeProjects.length,
      uploadedDocuments,
      extractedRequirements,
      approvedRequirements,
      pendingReviews,
      detectedConflicts,
      generatedDocuments,
      projectProgress: activeProjects.slice(0, 8).map((p) => {
        const reqCount = p._count.requirements;
        const appCount = approvedMap.get(p.id) ?? 0;
        return {
          id: p.id,
          name: p.name,
          targetErp: p.targetErp,
          documentCount: p._count.documents,
          requirementCount: reqCount,
          approvedRequirementCount: appCount,
          approvalPercentage: reqCount > 0 ? Math.round((appCount / reqCount) * 100) : 0,
        };
      }),
      recentActivity: recentLogs.map((log) => ({
        id: log.id,
        projectId: log.projectId,
        projectName: log.project?.name ?? null,
        actorName: log.actor?.fullName ?? 'System',
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        createdAt: log.createdAt.toISOString(),
      })),
    };
  }
}

@Module({
  controllers: [DashboardController],
})
export class DashboardModule {}
