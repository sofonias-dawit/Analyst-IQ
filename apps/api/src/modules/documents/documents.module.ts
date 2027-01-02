import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Module,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  DocumentType,
  ProjectRole,
  updateDocumentSchema,
  type UpdateDocumentInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  ProjectRoles,
} from '../../common/decorators/auth.decorators';
import { ProjectAccessGuard } from '../../common/guards/project-access.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JobsModule } from '../jobs/jobs.module';
import { DocumentsService, type UploadedFileLike } from './documents.service';

const MAX_MULTER_BYTES =
  Math.min(Math.max(Number(process.env.MAX_UPLOAD_MB ?? 25) || 25, 1), 200) * 1024 * 1024;

@ApiTags('documents')
@UseGuards(ProjectAccessGuard)
@Controller('projects/:projectId/documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  list(@Param('projectId') projectId: string) {
    return this.documentsService.list(projectId);
  }

  @ApiConsumes('multipart/form-data')
  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MULTER_BYTES, files: 1 } }))
  @Post()
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @UploadedFile() file: UploadedFileLike,
    @Body() body: { title?: string; documentType?: string },
  ) {
    const validDocType = Object.values(DocumentType).includes(body.documentType as DocumentType)
      ? (body.documentType as DocumentType)
      : DocumentType.OTHER;

    return this.documentsService.uploadNewDocument(user, projectId, file, {
      title: body.title,
      documentType: validDocType,
    });
  }

  @ApiConsumes('multipart/form-data')
  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MULTER_BYTES, files: 1 } }))
  @Post(':docId/versions')
  uploadVersion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('docId') docId: string,
    @UploadedFile() file: UploadedFileLike,
  ) {
    return this.documentsService.uploadNewVersion(user, projectId, docId, file);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Patch(':docId')
  update(
    @Param('projectId') projectId: string,
    @Param('docId') docId: string,
    @Body(new ZodValidationPipe(updateDocumentSchema)) body: UpdateDocumentInput,
  ) {
    return this.documentsService.updateMetadata(projectId, docId, body);
  }

  @Get(':docId/download')
  async download(
    @Param('projectId') projectId: string,
    @Param('docId') docId: string,
    @Res() res: Response,
  ) {
    const file = await this.documentsService.getDownloadFile(projectId, docId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Get(':docId/chunks')
  getChunks(@Param('projectId') projectId: string, @Param('docId') docId: string) {
    return this.documentsService.getChunks(projectId, docId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':docId/analyze')
  analyze(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('docId') docId: string,
  ) {
    return this.documentsService.triggerAnalysis(user, projectId, docId);
  }

  @ProjectRoles(ProjectRole.OWNER, ProjectRole.ANALYST)
  @Delete(':docId')
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('docId') docId: string,
  ) {
    return this.documentsService.delete(user, projectId, docId);
  }
}

@Module({
  imports: [JobsModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
