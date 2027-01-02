import {
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ProjectRole,
  updateBusinessActorSchema,
  updateBusinessRuleSchema,
  updateFindingStatusSchema,
  type UpdateBusinessActorInput,
  type UpdateBusinessRuleInput,
  type UpdateFindingStatusInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  ProjectRoles,
} from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { GapAnalyzerService } from './gap-analyzer.service';

@ApiTags('extraction')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId')
export class ExtractionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gapAnalyzer: GapAnalyzerService,
  ) {}

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Post('findings/analyze')
  analyzeGaps(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
  ) {
    return this.gapAnalyzer.runScan(user, projectId);
  }

  @Get('actors')
  async actors(@Param('projectId') projectId: string) {
    const data = await this.prisma.businessActor.findMany({
      where: { projectId },
      orderBy: { code: 'asc' },
    });
    return { data };
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST, ProjectRole.REVIEWER)
  @Patch('actors/:actorId')
  async updateActor(
    @Param('projectId') projectId: string,
    @Param('actorId') actorId: string,
    @Body(new ZodValidationPipe(updateBusinessActorSchema)) body: UpdateBusinessActorInput,
  ) {
    const existing = await this.prisma.businessActor.findFirst({
      where: { id: actorId, projectId },
    });
    if (!existing) throw new NotFoundException('Business actor not found.');
    return this.prisma.businessActor.update({
      where: { id: actorId },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.responsibilities !== undefined ? { responsibilities: body.responsibilities } : {}),
        ...(body.reviewStatus !== undefined ? { reviewStatus: body.reviewStatus } : {}),
      },
    });
  }

  @Get('processes')
  async processes(@Param('projectId') projectId: string) {
    const data = await this.prisma.businessProcess.findMany({
      where: { projectId },
      orderBy: { code: 'asc' },
    });
    return { data };
  }

  @Get('business-rules')
  async rules(@Param('projectId') projectId: string) {
    const data = await this.prisma.businessRule.findMany({
      where: { projectId },
      orderBy: { code: 'asc' },
    });
    return { data };
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST, ProjectRole.REVIEWER)
  @Patch('business-rules/:ruleId')
  async updateRule(
    @Param('projectId') projectId: string,
    @Param('ruleId') ruleId: string,
    @Body(new ZodValidationPipe(updateBusinessRuleSchema)) body: UpdateBusinessRuleInput,
  ) {
    const existing = await this.prisma.businessRule.findFirst({
      where: { id: ruleId, projectId },
    });
    if (!existing) throw new NotFoundException('Business rule not found.');
    return this.prisma.businessRule.update({
      where: { id: ruleId },
      data: {
        ...(body.statement !== undefined ? { statement: body.statement } : {}),
        ...(body.conditionText !== undefined ? { conditionText: body.conditionText } : {}),
        ...(body.approvalThreshold !== undefined ? { approvalThreshold: body.approvalThreshold } : {}),
        ...(body.reviewStatus !== undefined ? { reviewStatus: body.reviewStatus } : {}),
      },
    });
  }

  @Get('findings')
  async findings(@Param('projectId') projectId: string) {
    const data = await this.prisma.analysisFinding.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });
    return { data };
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST, ProjectRole.REVIEWER)
  @Patch('findings/:findingId')
  async updateFinding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('findingId') findingId: string,
    @Body(new ZodValidationPipe(updateFindingStatusSchema)) body: UpdateFindingStatusInput,
  ) {
    const existing = await this.prisma.analysisFinding.findFirst({
      where: { id: findingId, projectId },
    });
    if (!existing) throw new NotFoundException('Finding not found.');
    return this.prisma.analysisFinding.update({
      where: { id: findingId },
      data: { status: body.status, reviewedById: user.id },
    });
  }
}

@Module({
  controllers: [ExtractionController],
  providers: [GapAnalyzerService],
})
export class ExtractionModule {}
