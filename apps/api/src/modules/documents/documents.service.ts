import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import {
  DocumentStatus,
  DocumentType,
  type AnalysisJobView,
  type DocumentChunkView,
  type DocumentSummary,
  type SourceReference,
  type UpdateDocumentInput,
} from '@analystiq/shared';
import {
  InvalidDocumentFileError,
  sanitizeDownloadFilename,
  validateUploadedFile,
} from '@analystiq/document-engine';
import { sha256Hex } from '../../common/crypto/password.util';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { STORAGE_ADAPTER, type StorageAdapter } from '../../common/storage/storage.adapter';
import { getEnv } from '../../config/env';
import { AnalysisRunnerService } from '../jobs/analysis-runner.service';

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
    private readonly runner: AnalysisRunnerService,
  ) {}

  async list(projectId: string): Promise<{ data: DocumentSummary[] }> {
    const docs = await this.prisma.document.findMany({
      where: { projectId },
      orderBy: { updatedAt: 'desc' },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, take: 1, include: { _count: { select: { chunks: true } } } },
        _count: { select: { versions: true } },
      },
    });

    return {
      data: docs.map((d) => {
        const latest = d.versions[0] ?? null;
        return {
          id: d.id,
          projectId: d.projectId,
          title: d.title,
          documentType: d.documentType,
          status: d.status,
          currentVersionId: d.currentVersionId,
          latestVersion: latest
            ? {
                id: latest.id,
                versionNumber: latest.versionNumber,
                originalFilename: latest.originalFilename,
                fileFormat: latest.fileFormat,
                mimeType: latest.mimeType,
                sizeBytes: latest.sizeBytes,
                sha256: latest.sha256,
                pageCount: latest.pageCount,
                errorMessage: latest.errorMessage,
                createdAt: latest.createdAt.toISOString(),
              }
            : null,
          versionCount: d._count.versions,
          chunkCount: latest?._count.chunks ?? 0,
          createdAt: d.createdAt.toISOString(),
          updatedAt: d.updatedAt.toISOString(),
        };
      }),
    };
  }

  async uploadNewDocument(
    user: AuthenticatedUser,
    projectId: string,
    file: UploadedFileLike,
    meta: { title?: string; documentType?: DocumentType },
  ): Promise<DocumentSummary> {
    const validated = this.validateFile(file);
    const storageKey = await this.storage.save(projectId, file.buffer);
    const title = (meta.title?.trim() || file.originalname.replace(/\.[^.]+$/, '')).slice(0, 200);
    const documentType = meta.documentType ?? DocumentType.OTHER;

    const doc = await this.prisma.document.create({
      data: {
        projectId,
        title,
        documentType,
        status: DocumentStatus.UPLOADED,
        createdById: user.id,
        versions: {
          create: {
            versionNumber: 1,
            originalFilename: sanitizeDownloadFilename(file.originalname),
            fileFormat: validated.fileFormat,
            mimeType: validated.mimeType,
            sizeBytes: file.buffer.length,
            sha256: sha256Hex(file.buffer.toString('latin1')),
            storageKey,
            uploadedById: user.id,
          },
        },
      },
      include: { versions: true },
    });

    const v1 = doc.versions[0];
    await this.prisma.$transaction([
      this.prisma.document.update({
        where: { id: doc.id },
        data: { currentVersionId: v1.id },
      }),
      this.prisma.activityLog.create({
        data: {
          projectId,
          actorId: user.id,
          action: 'DOCUMENT_UPLOADED',
          entityType: 'DOCUMENT',
          entityId: doc.id,
          metadata: { title, documentType, format: validated.fileFormat, version: 1 },
        },
      }),
    ]);

    return {
      id: doc.id,
      projectId,
      title: doc.title,
      documentType: doc.documentType,
      status: doc.status,
      currentVersionId: v1.id,
      latestVersion: {
        id: v1.id,
        versionNumber: v1.versionNumber,
        originalFilename: v1.originalFilename,
        fileFormat: v1.fileFormat,
        mimeType: v1.mimeType,
        sizeBytes: v1.sizeBytes,
        sha256: v1.sha256,
        pageCount: null,
        errorMessage: null,
        createdAt: v1.createdAt.toISOString(),
      },
      versionCount: 1,
      chunkCount: 0,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  async uploadNewVersion(
    user: AuthenticatedUser,
    projectId: string,
    docId: string,
    file: UploadedFileLike,
  ): Promise<DocumentSummary> {
    const doc = await this.prisma.document.findFirst({
      where: { id: docId, projectId },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!doc) throw new NotFoundException('Document not found.');

    const validated = this.validateFile(file);
    const nextVersion = (doc.versions[0]?.versionNumber ?? 0) + 1;
    const storageKey = await this.storage.save(projectId, file.buffer);

    const version = await this.prisma.documentVersion.create({
      data: {
        documentId: doc.id,
        versionNumber: nextVersion,
        originalFilename: sanitizeDownloadFilename(file.originalname),
        fileFormat: validated.fileFormat,
        mimeType: validated.mimeType,
        sizeBytes: file.buffer.length,
        sha256: sha256Hex(file.buffer.toString('latin1')),
        storageKey,
        uploadedById: user.id,
      },
    });

    await this.prisma.document.update({
      where: { id: doc.id },
      data: { currentVersionId: version.id, status: DocumentStatus.UPLOADED },
    });

    const listRes = await this.list(projectId);
    return listRes.data.find((d) => d.id === doc.id)!;
  }

  async updateMetadata(projectId: string, docId: string, input: UpdateDocumentInput) {
    const existing = await this.prisma.document.findFirst({ where: { id: docId, projectId } });
    if (!existing) throw new NotFoundException('Document not found.');

    await this.prisma.document.update({
      where: { id: docId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.documentType !== undefined ? { documentType: input.documentType } : {}),
      },
    });

    const listRes = await this.list(projectId);
    return listRes.data.find((d) => d.id === docId)!;
  }

  async getDownloadFile(projectId: string, docId: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id: docId, projectId },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!doc || !doc.versions[0]) throw new NotFoundException('Document not found.');

    const v = doc.versions[0];
    const buffer = await this.storage.read(v.storageKey);
    return {
      filename: sanitizeDownloadFilename(v.originalFilename),
      mimeType: v.mimeType,
      buffer,
    };
  }

  async getChunks(projectId: string, docId: string): Promise<{ data: DocumentChunkView[] }> {
    const doc = await this.prisma.document.findFirst({
      where: { id: docId, projectId },
    });
    if (!doc || !doc.currentVersionId) {
      throw new NotFoundException('Document not found.');
    }

    const chunks = await this.prisma.documentChunk.findMany({
      where: { projectId, documentVersionId: doc.currentVersionId },
      orderBy: { chunkIndex: 'asc' },
    });

    return {
      data: chunks.map((c) => ({
        id: c.id,
        chunkIndex: c.chunkIndex,
        content: c.content,
        tokenCount: c.tokenCount,
        pageStart: c.pageStart,
        pageEnd: c.pageEnd,
        headingPath: c.headingPath,
        paragraphIndex: c.paragraphIndex,
        sourceRef: c.sourceRef as unknown as SourceReference,
      })),
    };
  }

  async triggerAnalysis(
    user: AuthenticatedUser,
    projectId: string,
    docId: string,
  ): Promise<AnalysisJobView> {
    const doc = await this.prisma.document.findFirst({ where: { id: docId, projectId } });
    if (!doc || !doc.currentVersionId) {
      throw new NotFoundException('Document not found.');
    }

    const job = await this.prisma.analysisJob.create({
      data: {
        projectId,
        documentVersionId: doc.currentVersionId,
        jobType: 'EXTRACT_ENTITIES',
        status: 'QUEUED',
        progress: 0,
        createdById: user.id,
      },
    });

    await this.prisma.document.update({
      where: { id: doc.id },
      data: { status: DocumentStatus.PROCESSING },
    });

    // Run asynchronously so the API responds immediately with 202 Accepted.
    setImmediate(() => {
      void this.runner.runDocumentAnalysis(job.id);
    });

    return {
      id: job.id,
      projectId: job.projectId,
      documentVersionId: job.documentVersionId,
      jobType: job.jobType,
      status: job.status,
      progress: job.progress,
      modelName: job.modelName,
      attempts: job.attempts,
      errorCode: job.errorCode,
      errorMessage: job.errorMessage,
      startedAt: null,
      finishedAt: null,
      createdAt: job.createdAt.toISOString(),
    };
  }

  async delete(user: AuthenticatedUser, projectId: string, docId: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id: docId, projectId },
      include: { versions: true },
    });
    if (!doc) throw new NotFoundException('Document not found.');

    for (const v of doc.versions) {
      await this.storage.delete(v.storageKey);
    }

    await this.prisma.document.delete({ where: { id: doc.id } });
    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: 'DOCUMENT_DELETED',
        entityType: 'DOCUMENT',
        entityId: doc.id,
        metadata: { title: doc.title },
      },
    });

    return { message: 'Document and stored files deleted.' };
  }

  private validateFile(file: UploadedFileLike | undefined) {
    if (!file || !file.buffer) {
      throw new BadRequestException({ error: 'FILE_REQUIRED', message: 'Please attach a file.' });
    }
    const maxBytes = getEnv().MAX_UPLOAD_MB * 1024 * 1024;
    try {
      return validateUploadedFile(file.originalname, file.buffer, maxBytes);
    } catch (err) {
      if (err instanceof InvalidDocumentFileError) {
        if (err.code === 'FILE_TOO_LARGE') {
          throw new PayloadTooLargeException({ error: err.code, message: err.message });
        }
        throw new BadRequestException({ error: err.code, message: err.message });
      }
      throw err;
    }
  }
}
