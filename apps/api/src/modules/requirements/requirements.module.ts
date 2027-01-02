import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createCommentSchema,
  createRequirementSchema,
  ProjectRole,
  requirementListQuerySchema,
  reviewRequirementSchema,
  updateRequirementSchema,
  type CreateCommentInput,
  type CreateRequirementInput,
  type RequirementListQuery,
  type ReviewRequirementInput,
  type UpdateRequirementInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  ProjectRoles,
} from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RequirementsService } from './requirements.service';

@ApiTags('requirements')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId/requirements')
export class RequirementsController {
  constructor(private readonly requirementsService: RequirementsService) {}

  @Get()
  list(
    @Param('projectId') projectId: string,
    @Query(new ZodValidationPipe(requirementListQuerySchema)) query: RequirementListQuery,
  ) {
    return this.requirementsService.list(projectId, query);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(createRequirementSchema)) body: CreateRequirementInput,
  ) {
    return this.requirementsService.create(user, projectId, body);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Post('scan-duplicates')
  scanDuplicates(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
  ) {
    return this.requirementsService.scanDuplicates(user, projectId);
  }

  @Get(':reqId')
  getById(@Param('projectId') projectId: string, @Param('reqId') reqId: string) {
    return this.requirementsService.getById(projectId, reqId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Patch(':reqId')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('reqId') reqId: string,
    @Body(new ZodValidationPipe(updateRequirementSchema)) body: UpdateRequirementInput,
  ) {
    return this.requirementsService.update(user, projectId, reqId, body);
  }

  // Decision D-04: REVIEWER may approve/reject directly within assigned projects.
  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST, ProjectRole.REVIEWER)
  @Post(':reqId/review')
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('reqId') reqId: string,
    @Body(new ZodValidationPipe(reviewRequirementSchema)) body: ReviewRequirementInput,
  ) {
    return this.requirementsService.review(user, projectId, reqId, body);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST, ProjectRole.REVIEWER)
  @Post(':reqId/comments')
  addComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('reqId') reqId: string,
    @Body(new ZodValidationPipe(createCommentSchema)) body: CreateCommentInput,
  ) {
    return this.requirementsService.addComment(user, projectId, reqId, body);
  }

  @Get(':reqId/history')
  getHistory(@Param('projectId') projectId: string, @Param('reqId') reqId: string) {
    return this.requirementsService.getHistory(projectId, reqId);
  }
}

@Module({
  controllers: [RequirementsController],
  providers: [RequirementsService],
  exports: [RequirementsService],
})
export class RequirementsModule {}
