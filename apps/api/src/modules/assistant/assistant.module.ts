import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { askAssistantSchema, type AskAssistantInput } from '@analystiq/shared';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AssistantService } from './assistant.service';

@ApiTags('assistant')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId/assistant')
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Get('threads')
  listThreads(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
  ) {
    return this.assistantService.listThreads(user, projectId);
  }

  @Get('threads/:threadId/messages')
  getMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('threadId') threadId: string,
  ) {
    return this.assistantService.getThreadMessages(user, projectId, threadId);
  }

  @Post('ask')
  ask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(askAssistantSchema)) body: AskAssistantInput,
  ) {
    return this.assistantService.ask(user, projectId, body);
  }
}

@Module({
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
