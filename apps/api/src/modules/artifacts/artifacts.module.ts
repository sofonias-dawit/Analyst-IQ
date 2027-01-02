import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  generateArtifactSchema,
  ProjectRole,
  updateArtifactSchema,
  type GenerateArtifactInput,
  type UpdateArtifactInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  ProjectRoles,
} from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildCsv } from '../../common/utils/csv.util';
import { ArtifactsService } from './artifacts.service';

@ApiTags('artifacts')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId')
export class ArtifactsController {
  constructor(private readonly artifactsService: ArtifactsService) {}

  @Get('rtm')
  getRtm(@Param('projectId') projectId: string) {
    return this.artifactsService.getRtm(projectId);
  }

  @Get('rtm/export')
  async exportRtmCsv(@Param('projectId') projectId: string, @Res() res: Response) {
    const rtm = await this.artifactsService.getRtm(projectId);
    const buffer = buildCsv(
      ['Req ID', 'Title', 'Status', 'Grounding', 'Source Document', 'Source Ref', 'SRS Codes', 'User Stories', 'Test Cases', 'Fully Covered'],
      rtm.rows.map((row) => [
        row.code,
        row.title,
        row.status,
        row.groundingType,
        row.sourceDocument,
        row.sourceRefLabel,
        row.srsCodes.join('; '),
        row.userStoryCodes.join('; '),
        row.testCaseCodes.join('; '),
        row.fullyCovered ? 'Yes' : 'Gap',
      ]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'attachment; filename="analystiq-rtm.csv"');
    res.send(buffer);
  }

  @Get('artifacts')
  list(@Param('projectId') projectId: string) {
    return this.artifactsService.list(projectId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Post('artifacts/generate')
  generate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(generateArtifactSchema)) body: GenerateArtifactInput,
  ) {
    return this.artifactsService.generate(user, projectId, body);
  }

  @Get('artifacts/:artifactId')
  getOne(@Param('projectId') projectId: string, @Param('artifactId') artifactId: string) {
    return this.artifactsService.getById(projectId, artifactId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Patch('artifacts/:artifactId')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('artifactId') artifactId: string,
    @Body(new ZodValidationPipe(updateArtifactSchema)) body: UpdateArtifactInput,
  ) {
    return this.artifactsService.update(user, projectId, artifactId, body);
  }

  @Get('artifacts/:artifactId/export')
  async exportFile(
    @Param('projectId') projectId: string,
    @Param('artifactId') artifactId: string,
    @Query('format') format = 'pdf',
    @Res() res: Response,
  ) {
    const file = await this.artifactsService.exportArtifact(projectId, artifactId, format.toLowerCase());
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }
}

@Module({
  controllers: [ArtifactsController],
  providers: [ArtifactsService],
  exports: [ArtifactsService],
})
export class ArtifactsModule {}
