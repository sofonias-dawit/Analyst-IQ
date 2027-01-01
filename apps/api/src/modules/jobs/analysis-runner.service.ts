import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AiProviderType,
  DocumentStatus,
  GroundingType,
  RequirementStatus,
} from '@analystiq/shared';
import { createAiProvider, extractFromChunk } from '@analystiq/ai-engine';
import { chunkSegments, parseDocumentBuffer } from '@analystiq/document-engine';
import { getEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { STORAGE_ADAPTER, type StorageAdapter } from '../../common/storage/storage.adapter';

@Injectable()
export class AnalysisRunnerService {
  private readonly logger = new Logger(AnalysisRunnerService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  /**
   * Executes document parsing, chunking with source anchors, AI structured extraction,
   * quote verification, and transactional persistence.
   *
   * Hard invariants:
   *  - All AI-generated requirements start with status = DRAFT (never auto-APPROVED).
   *  - Reprocessing never overwrites human-edited or APPROVED requirements.
   */
  async runDocumentAnalysis(jobId: string): Promise<void> {
    const job = await this.prisma.analysisJob.findUnique({
      where: { id: jobId },
      include: { documentVersion: { include: { document: true } } },
    });

    if (!job || !job.documentVersion) {
      return;
    }

    const version = job.documentVersion;
    const document = version.document;

    await this.prisma.analysisJob.update({
      where: { id: jobId },
      data: {
        status: 'RUNNING',
        progress: 10,
        attempts: { increment: 1 },
        startedAt: new Date(),
        errorCode: null,
        errorMessage: null,
      },
    });

    try {
      // 1. Read stored binary & parse with source anchors
      const buffer = await this.storage.read(version.storageKey);
      const parsed = await parseDocumentBuffer(version.fileFormat, buffer);
      const chunks = chunkSegments(parsed.segments);

      if (chunks.length === 0) {
        throw new Error('No readable chunks could be produced from this document.');
      }

      // 2. Replace previous chunks for this specific version (safe; source links recreated below)
      await this.prisma.$transaction([
        this.prisma.documentChunk.deleteMany({ where: { documentVersionId: version.id } }),
        this.prisma.documentVersion.update({
          where: { id: version.id },
          data: { pageCount: parsed.pageCount, errorMessage: null },
        }),
      ]);

      const persistedChunks = await Promise.all(
        chunks.map((c) =>
          this.prisma.documentChunk.create({
            data: {
              documentVersionId: version.id,
              projectId: job.projectId,
              chunkIndex: c.chunkIndex,
              content: c.content,
              tokenCount: c.tokenCount,
              pageStart: c.pageStart,
              pageEnd: c.pageEnd,
              headingPath: c.headingPath,
              paragraphIndex: c.paragraphIndex,
              sourceRef: c.sourceRef as object,
            },
          }),
        ),
      );

      await this.prisma.analysisJob.update({
        where: { id: jobId },
        data: { progress: 40 },
      });

      // 3. Configure AI provider honoring persisted runtime settings & egress guard
      const aiConfig = await this.resolveAiConfig();
      const provider = createAiProvider(aiConfig);

      const seenActors = new Set<string>();
      const actorIdByName = new Map<string, string>();
      const processIdByName = new Map<string, string>();

      const existingActors = await this.prisma.businessActor.findMany({
        where: { projectId: job.projectId },
        select: { id: true, name: true },
      });
      for (const a of existingActors) {
        const key = a.name.toLowerCase().trim();
        seenActors.add(key);
        actorIdByName.set(key, a.id);
      }

      const existingProcesses = await this.prisma.businessProcess.findMany({
        where: { projectId: job.projectId },
        select: { id: true, name: true },
      });
      for (const p of existingProcesses) {
        processIdByName.set(p.name.toLowerCase().trim(), p.id);
      }

      let modelUsed = aiConfig.chatModel;

      // 4. Sliding per-chunk extraction + quote verification
      for (let i = 0; i < persistedChunks.length; i += 1) {
        const chunk = persistedChunks[i];
        const sourceRef = chunk.sourceRef as { label?: string };
        const bundle = await extractFromChunk(provider, {
          id: chunk.id,
          label: sourceRef.label ?? `Chunk ${chunk.chunkIndex + 1}`,
          content: chunk.content,
        });
        modelUsed = bundle.model;

        // Persist actors (deduped by normalized name)
        for (const actor of bundle.actors) {
          const norm = actor.name.toLowerCase().trim();
          if (seenActors.has(norm)) continue;
          const code = await this.nextProjectCode(job.projectId, 'ACT');
          const created = await this.prisma.businessActor.create({
            data: {
              projectId: job.projectId,
              code,
              name: actor.name,
              actorType: actor.actorType,
              responsibilities: actor.responsibilities ?? null,
              groundingType: actor.groundingType,
              reviewStatus: RequirementStatus.DRAFT,
              sourceChunkId: chunk.id,
              sourceRef: { ...sourceRef, quoteVerified: actor.quoteVerified },
            },
          });
          seenActors.add(norm);
          actorIdByName.set(norm, created.id);
        }

        // Persist processes
        for (const proc of bundle.processes) {
          const norm = proc.name.toLowerCase().trim();
          if (processIdByName.has(norm)) continue;
          const code = await this.nextProjectCode(job.projectId, 'PROC');
          const created = await this.prisma.businessProcess.create({
            data: {
              projectId: job.projectId,
              code,
              name: proc.name,
              description: proc.description ?? null,
              groundingType: proc.groundingType,
              reviewStatus: RequirementStatus.DRAFT,
              sourceChunkId: chunk.id,
              sourceRef: { ...sourceRef, quoteVerified: proc.quoteVerified },
            },
          });
          processIdByName.set(norm, created.id);
        }

        // Persist business rules
        for (const rule of bundle.businessRules) {
          const code = await this.nextProjectCode(job.projectId, 'RULE');
          const processId = rule.processName
            ? processIdByName.get(rule.processName.toLowerCase().trim()) ?? null
            : null;
          await this.prisma.businessRule.create({
            data: {
              projectId: job.projectId,
              code,
              statement: rule.statement,
              conditionText: rule.conditionText ?? null,
              approvalThreshold: rule.approvalThreshold ?? null,
              processId,
              groundingType: rule.groundingType,
              reviewStatus: RequirementStatus.DRAFT,
              sourceChunkId: chunk.id,
              sourceRef: { ...sourceRef, quoteVerified: rule.quoteVerified },
            },
          });
        }

        // Persist requirements (ALWAYS status = DRAFT; human approval required)
        for (const req of bundle.requirements) {
          const code = await this.nextProjectCode(
            job.projectId,
            req.requirementType === 'BUSINESS' ? 'BR' : 'SR',
          );
          const actorId = req.actorName
            ? actorIdByName.get(req.actorName.toLowerCase().trim()) ?? null
            : null;
          const processId = req.processName
            ? processIdByName.get(req.processName.toLowerCase().trim()) ?? null
            : null;

          const createdReq = await this.prisma.requirement.create({
            data: {
              projectId: job.projectId,
              code,
              title: req.title,
              description: req.description,
              requirementType: req.requirementType,
              priority: req.priority,
              status: RequirementStatus.DRAFT,
              groundingType: req.groundingType,
              origin: 'AI_EXTRACTED',
              actorId,
              processId,
              confidenceScore: req.confidence ?? null,
              sources: {
                create: {
                  documentId: document.id,
                  documentVersionId: version.id,
                  chunkId: chunk.id,
                  sourceRef: { ...sourceRef, quoteVerified: req.quoteVerified },
                  quote: req.quote ?? null,
                },
              },
              revisions: {
                create: {
                  changeType: 'CREATED',
                  newData: {
                    code,
                    title: req.title,
                    status: RequirementStatus.DRAFT,
                    groundingType: req.groundingType,
                    quoteVerified: req.quoteVerified,
                  },
                  note: `Extracted by AI (${bundle.provider}/${bundle.model})`,
                },
              },
            },
          });

          if (req.groundingType === GroundingType.MISSING_UNCLEAR) {
            this.logger.debug(`Flagged MISSING_UNCLEAR req ${createdReq.code}`);
          }
        }

        // Persist clarification questions as OPEN AnalysisFindings
        for (const q of bundle.clarifications) {
          const code = await this.nextProjectCode(job.projectId, 'Q');
          await this.prisma.analysisFinding.create({
            data: {
              projectId: job.projectId,
              code,
              findingType: 'CLARIFICATION_QUESTION',
              severity: q.severity,
              title: q.title,
              description: q.question,
              suggestedClarification: q.question,
              status: 'OPEN',
              sourceRef: sourceRef as object,
            },
          });
        }

        const pct = 40 + Math.round(((i + 1) / persistedChunks.length) * 55);
        await this.prisma.analysisJob.update({
          where: { id: jobId },
          data: { progress: pct, modelName: modelUsed },
        });
      }

      await this.prisma.$transaction([
        this.prisma.analysisJob.update({
          where: { id: jobId },
          data: {
            status: 'COMPLETED',
            progress: 100,
            modelName: modelUsed,
            finishedAt: new Date(),
          },
        }),
        this.prisma.document.update({
          where: { id: document.id },
          data: { status: DocumentStatus.ANALYZED },
        }),
        this.prisma.activityLog.create({
          data: {
            projectId: job.projectId,
            actorId: job.createdById,
            action: 'DOCUMENT_ANALYZED',
            entityType: 'DOCUMENT',
            entityId: document.id,
            metadata: { chunks: persistedChunks.length, model: modelUsed },
          },
        }),
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Document analysis failed.';
      const code =
        err instanceof Error && 'code' in err && typeof err.code === 'string'
          ? err.code
          : 'ANALYSIS_FAILED';

      this.logger.error(`Analysis job ${jobId} failed [${code}]: ${message}`);

      await this.prisma.$transaction([
        this.prisma.analysisJob.update({
          where: { id: jobId },
          data: {
            status: 'FAILED',
            errorCode: code,
            errorMessage: message.slice(0, 1000),
            finishedAt: new Date(),
          },
        }),
        this.prisma.documentVersion.update({
          where: { id: version.id },
          data: { errorMessage: message.slice(0, 1000) },
        }),
        this.prisma.document.update({
          where: { id: document.id },
          data: { status: DocumentStatus.FAILED },
        }),
      ]);
    }
  }

  private async nextProjectCode(projectId: string, prefix: string): Promise<string> {
    const counter = await this.prisma.projectCounter.upsert({
      where: { projectId_entityType: { projectId, entityType: prefix } },
      update: { nextNumber: { increment: 1 } },
      create: { projectId, entityType: prefix, nextNumber: 2 },
    });
    const seq = counter.nextNumber === 2 ? 1 : counter.nextNumber - 1;
    return `${prefix}-${String(seq).padStart(3, '0')}`;
  }

  private async resolveAiConfig() {
    const env = getEnv();
    const row = await this.prisma.systemSetting.findUnique({
      where: { key: 'ai_runtime_config' },
    });
    const stored = (row?.valueJson ?? {}) as Partial<{
      provider: AiProviderType;
      allowExternalEgress: boolean;
      ollamaBaseUrl: string;
      chatModel: string;
      embedModel: string;
      requestTimeoutMs: number;
    }>;

    return {
      provider: stored.provider ?? env.AI_PROVIDER,
      allowExternalEgress: stored.allowExternalEgress ?? env.AI_ALLOW_EXTERNAL_EGRESS,
      ollamaBaseUrl: stored.ollamaBaseUrl ?? env.OLLAMA_BASE_URL,
      chatModel: stored.chatModel ?? env.OLLAMA_CHAT_MODEL,
      embedModel: stored.embedModel ?? env.OLLAMA_EMBED_MODEL,
      timeoutMs: stored.requestTimeoutMs ?? env.AI_REQUEST_TIMEOUT_MS,
      groqApiKey: env.GROQ_API_KEY,
      groqBaseUrl: env.GROQ_BASE_URL,
      groqModel: env.GROQ_MODEL,
      geminiApiKey: env.GEMINI_API_KEY,
      geminiModel: env.GEMINI_MODEL,
    };
  }
}
