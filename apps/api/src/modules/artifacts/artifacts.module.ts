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
import { ArtifactsService } from './artifacts.service';

@ApiTags('artifacts')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId/artifacts')
export class ArtifactsController {
  constructor(private readonly artifactsService: ArtifactsService) {}

  @Get()
  list(@Param('projectId') projectId: string) {
    return this.artifactsService.list(projectId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Post('generate')
  generate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(generateArtifactSchema)) body: GenerateArtifactInput,
  ) {
    return this.artifactsService.generateBrs(user, projectId, body);
  }

  @Get(':artifactId')
  getOne(@Param('projectId') projectId: string, @Param('artifactId') artifactId: string) {
    return this.artifactsService.getById(projectId, artifactId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Patch(':artifactId')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('artifactId') artifactId: string,
    @Body(new ZodValidationPipe(updateArtifactSchema)) body: UpdateArtifactInput,
  ) {
    return this.artifactsService.update(user, projectId, artifactId, body);
  }

  @Get(':artifactId/export')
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
