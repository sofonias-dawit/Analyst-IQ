import {
  Body,
  Controller,
  Delete,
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
  addProjectMemberSchema,
  archiveProjectSchema,
  createProjectSchema,
  GlobalRole,
  ProjectRole,
  projectListQuerySchema,
  updateProjectMemberSchema,
  updateProjectSchema,
  type AddProjectMemberInput,
  type ArchiveProjectInput,
  type CreateProjectInput,
  type ProjectListQuery,
  type UpdateProjectInput,
  type UpdateProjectMemberInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  ProjectRoles,
  Roles,
} from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(projectListQuerySchema)) query: ProjectListQuery,
  ) {
    return this.projectsService.list(user, query);
  }

  @Roles(GlobalRole.ADMIN, GlobalRole.BUSINESS_ANALYST)
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectInput,
  ) {
    return this.projectsService.create(user, body);
  }

  @UseGuards(ProjectAccessGuard)
  @Get(':projectId')
  getById(@CurrentUser() user: AuthenticatedUser, @Param('projectId') projectId: string) {
    return this.projectsService.getById(user, projectId);
  }

  @UseGuards(ProjectAccessGuard)
  @ProjectRoles(ProjectRole.OWNER)
  @Patch(':projectId')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(updateProjectSchema)) body: UpdateProjectInput,
  ) {
    return this.projectsService.update(user, projectId, body);
  }

  @UseGuards(ProjectAccessGuard)
  @ProjectRoles(ProjectRole.OWNER)
  @Post(':projectId/archive')
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(archiveProjectSchema)) body: ArchiveProjectInput,
  ) {
    return this.projectsService.setStatus(user, projectId, body.status);
  }

  @UseGuards(ProjectAccessGuard)
  @Get(':projectId/members')
  listMembers(@Param('projectId') projectId: string) {
    return this.projectsService.listMembers(projectId);
  }

  @UseGuards(ProjectAccessGuard)
  @ProjectRoles(ProjectRole.OWNER)
  @Post(':projectId/members')
  addMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(addProjectMemberSchema)) body: AddProjectMemberInput,
  ) {
    return this.projectsService.addMember(user, projectId, body);
  }

  @UseGuards(ProjectAccessGuard)
  @ProjectRoles(ProjectRole.OWNER)
  @Patch(':projectId/members/:memberId')
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('memberId') memberId: string,
    @Body(new ZodValidationPipe(updateProjectMemberSchema)) body: UpdateProjectMemberInput,
  ) {
    return this.projectsService.updateMemberRole(user, projectId, memberId, body);
  }

  @UseGuards(ProjectAccessGuard)
  @ProjectRoles(ProjectRole.OWNER)
  @Delete(':projectId/members/:memberId')
  removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('memberId') memberId: string,
  ) {
    return this.projectsService.removeMember(user, projectId, memberId);
  }

  @UseGuards(ProjectAccessGuard)
  @Get(':projectId/activity')
  listActivity(@Param('projectId') projectId: string) {
    return this.projectsService.listActivity(projectId);
  }
}

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
