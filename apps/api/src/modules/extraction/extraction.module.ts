import { Controller, Get, Module, Param, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { PrismaService } from '../../common/prisma/prisma.service';

@ApiTags('extraction')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId')
export class ExtractionController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('actors')
  async actors(@Param('projectId') projectId: string) {
    const data = await this.prisma.businessActor.findMany({
      where: { projectId },
      orderBy: { code: 'asc' },
    });
    return { data };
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

  @Get('findings')
  async findings(@Param('projectId') projectId: string) {
    const data = await this.prisma.analysisFinding.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });
    return { data };
  }
}

@Module({
  controllers: [ExtractionController],
})
export class ExtractionModule {}
