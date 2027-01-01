import {
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DocumentStatus, ProjectRole, type AnalysisJobView } from '@analystiq/shared';
import { ProjectRoles } from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AnalysisRunnerService } from './analysis-runner.service';

@ApiTags('analysis-jobs')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId/jobs')
export class JobsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: AnalysisRunnerService,
  ) {}

  @Get()
  async list(@Param('projectId') projectId: string): Promise<{ data: AnalysisJobView[] }> {
    const jobs = await this.prisma.analysisJob.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { data: jobs.map(toJobView) };
  }

  @Get(':jobId')
  async getOne(
    @Param('projectId') projectId: string,
    @Param('jobId') jobId: string,
  ): Promise<AnalysisJobView> {
    const job = await this.prisma.analysisJob.findFirst({ where: { id: jobId, projectId } });
    if (!job) throw new NotFoundException('Analysis job not found.');
    return toJobView(job);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Post(':jobId/retry')
  async retry(
    @Param('projectId') projectId: string,
    @Param('jobId') jobId: string,
  ): Promise<AnalysisJobView> {
    const job = await this.prisma.analysisJob.findFirst({
      where: { id: jobId, projectId },
      include: { documentVersion: true },
    });
    if (!job || !job.documentVersion) {
      throw new NotFoundException('Analysis job not found.');
    }

    const updated = await this.prisma.analysisJob.update({
      where: { id: jobId },
      data: { status: 'QUEUED', progress: 0, errorCode: null, errorMessage: null },
    });
    await this.prisma.document.update({
      where: { id: job.documentVersion.documentId },
      data: { status: DocumentStatus.PROCESSING },
    });

    // Fire asynchronously so HTTP response returns immediately.
    setImmediate(() => {
      void this.runner.runDocumentAnalysis(jobId);
    });

    return toJobView(updated);
  }
}

function toJobView(j: {
  id: string;
  projectId: string;
  documentVersionId: string | null;
  jobType: string;
  status: string;
  progress: number;
  modelName: string | null;
  attempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
}): AnalysisJobView {
  return {
    ...j,
    startedAt: j.startedAt ? j.startedAt.toISOString() : null,
    finishedAt: j.finishedAt ? j.finishedAt.toISOString() : null,
    createdAt: j.createdAt.toISOString(),
  };
}

@Module({
  controllers: [JobsController],
  providers: [AnalysisRunnerService],
  exports: [AnalysisRunnerService],
})
export class JobsModule {}
