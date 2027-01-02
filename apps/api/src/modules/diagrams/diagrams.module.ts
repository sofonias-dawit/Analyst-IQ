import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  generateDiagramSchema,
  ProjectRole,
  updateDiagramSchema,
  type GenerateDiagramInput,
  type UpdateDiagramInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  ProjectRoles,
} from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { DiagramsService } from './diagrams.service';

@ApiTags('diagrams')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId/diagrams')
export class DiagramsController {
  constructor(private readonly diagramsService: DiagramsService) {}

  @Get()
  list(@Param('projectId') projectId: string) {
    return this.diagramsService.list(projectId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Post('generate')
  generate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(generateDiagramSchema)) body: GenerateDiagramInput,
  ) {
    return this.diagramsService.generate(user, projectId, body);
  }

  @Get(':diagramId')
  getOne(@Param('projectId') projectId: string, @Param('diagramId') diagramId: string) {
    return this.diagramsService.getById(projectId, diagramId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Patch(':diagramId')
  update(
    @Param('projectId') projectId: string,
    @Param('diagramId') diagramId: string,
    @Body(new ZodValidationPipe(updateDiagramSchema)) body: UpdateDiagramInput,
  ) {
    return this.diagramsService.update(projectId, diagramId, body);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Delete(':diagramId')
  remove(@Param('projectId') projectId: string, @Param('diagramId') diagramId: string) {
    return this.diagramsService.remove(projectId, diagramId);
  }
}

@Module({
  controllers: [DiagramsController],
  providers: [DiagramsService],
})
export class DiagramsModule {}
