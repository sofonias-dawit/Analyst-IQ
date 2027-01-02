import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  RequirementStatus,
  type BrsDocumentContent,
  type GenerateArtifactInput,
  type GeneratedArtifactDetail,
  type GeneratedArtifactSummary,
  type SourceReference,
  type UpdateArtifactInput,
} from '@analystiq/shared';
import {
  exportBrsToDocx,
  exportBrsToPdf,
  sanitizeDownloadFilename,
} from '@analystiq/document-engine';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class ArtifactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(projectId: string): Promise<{ data: GeneratedArtifactSummary[] }> {
    const rows = await this.prisma.generatedArtifact.findMany({
      where: { projectId },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        generatedBy: { select: { fullName: true } },
        finalizedBy: { select: { fullName: true } },
      },
    });
    return { data: rows.map((r) => this.mapSummary(r)) };
  }

  async getById(projectId: string, artifactId: string): Promise<GeneratedArtifactDetail> {
    const row = await this.prisma.generatedArtifact.findFirst({
      where: { id: artifactId, projectId },
      include: {
        generatedBy: { select: { fullName: true } },
        finalizedBy: { select: { fullName: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({ error: 'ARTIFACT_NOT_FOUND', message: 'Generated document not found.' });
    }
    return {
      ...this.mapSummary(row),
      contentJson: row.contentJson as unknown as BrsDocumentContent,
    };
  }

  /**
   * Compiles a 14-section draft BRS strictly from APPROVED requirements, extracted actors,
   * processes, business rules, and OPEN clarification questions (RULE-02).
   * DRAFT and REJECTED requirements are NEVER included in the formal BRS requirements table.
   */
  async generateBrs(
    user: AuthenticatedUser,
    projectId: string,
    input: GenerateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw new NotFoundException({ error: 'PROJECT_NOT_FOUND', message: 'Project not found.' });
    }

    const [approvedReqs, actors, processes, rules, openQuestions, existingCount] =
      await Promise.all([
        this.prisma.requirement.findMany({
          where: { projectId, status: RequirementStatus.APPROVED },
          orderBy: { code: 'asc' },
          include: {
            actor: { select: { name: true } },
            process: { select: { name: true } },
            sources: {
              include: { document: { select: { title: true } } },
              take: 1,
            },
          },
        }),
        this.prisma.businessActor.findMany({
          where: { projectId },
          orderBy: { code: 'asc' },
        }),
        this.prisma.businessProcess.findMany({
          where: { projectId },
          orderBy: { code: 'asc' },
        }),
        this.prisma.businessRule.findMany({
          where: { projectId },
          orderBy: { code: 'asc' },
        }),
        this.prisma.analysisFinding.findMany({
          where: {
            projectId,
            findingType: 'CLARIFICATION_QUESTION',
            status: 'OPEN',
          },
          orderBy: { code: 'asc' },
        }),
        this.prisma.generatedArtifact.count({
          where: { projectId, artifactType: 'BRS' },
        }),
      ]);

    const versionNumber = existingCount + 1;
    const generatedAt = new Date().toISOString();
    const title = input.title ?? `${project.name} — Business Requirements Specification (v${versionNumber})`;

    const content: BrsDocumentContent = {
      projectName: project.name,
      targetErp: project.targetErp,
      generatedAt,
      versionNumber,
      sections: [
        {
          number: 1,
          key: 'introduction',
          title: 'Introduction',
          body: `This Business Requirements Specification (BRS) consolidates the analyst-approved business requirements, actors, processes, and business rules for ${project.name}. Target ERP platform: ${project.targetErp}.`,
        },
        {
          number: 2,
          key: 'purpose',
          title: 'Purpose',
          body: 'To provide an auditable, traceable baseline agreed upon by business stakeholders prior to system specification, ERP configuration, development, and acceptance testing.',
        },
        {
          number: 3,
          key: 'scope',
          title: 'Scope',
          body:
            input.scopeSummary ||
            project.description ||
            `Covers the documented business processes, actors, rules, and approved requirements compiled within ${project.name}.`,
        },
        {
          number: 4,
          key: 'business_objectives',
          title: 'Business Objectives',
          body: (input.objectives && input.objectives.length > 0
            ? input.objectives
            : [
                'Standardize and digitize documented operational workflows.',
                'Enforce approval controls and business rules consistently.',
                'Maintain end-to-end traceability from policy documents to system implementation.',
              ]
          )
            .map((o, i) => `${i + 1}. ${o}`)
            .join('\n'),
        },
        {
          number: 5,
          key: 'stakeholders',
          title: 'Stakeholders',
          body:
            actors.length > 0
              ? `Key stakeholders correspond to the documented roles and departments: ${actors.map((a) => a.name).join(', ')}.`
              : 'Stakeholders to be confirmed during analyst review.',
        },
        {
          number: 6,
          key: 'business_actors',
          title: 'Business Actors',
          body:
            actors.length > 0
              ? `${actors.length} business actor(s) identified from authorized project documentation.`
              : 'No business actors documented yet.',
        },
        {
          number: 7,
          key: 'business_processes',
          title: 'Business Processes',
          body:
            processes.length > 0
              ? `${processes.length} business process(es) documented within scope.`
              : 'No business processes documented yet.',
        },
        {
          number: 8,
          key: 'business_requirements',
          title: 'Business Requirements',
          body:
            approvedReqs.length > 0
              ? `Contains strictly ${approvedReqs.length} human-approved requirement(s). Unreviewed Draft and Rejected items are intentionally excluded.`
              : 'No requirements have been approved yet. Approve requirements in the Requirements workspace before finalizing this BRS.',
        },
        {
          number: 9,
          key: 'business_rules',
          title: 'Business Rules',
          body:
            rules.length > 0
              ? `${rules.length} business rule(s) extracted and linked to supporting source references.`
              : 'No business rules recorded yet.',
        },
        {
          number: 10,
          key: 'assumptions',
          title: 'Assumptions',
          body: (input.assumptions && input.assumptions.length > 0
            ? input.assumptions
            : [
                'Uploaded operational manuals accurately reflect current approved company policy.',
                'Department owners will resolve open clarification questions prior to final sign-off.',
              ]
          )
            .map((a, i) => `${i + 1}. ${a}`)
            .join('\n'),
        },
        {
          number: 11,
          key: 'constraints',
          title: 'Constraints',
          body: (input.constraints && input.constraints.length > 0
            ? input.constraints
            : [
                `Target ERP solution platform is ${project.targetErp}.`,
                'No unapproved AI-generated requirement may be treated as binding company policy.',
              ]
          )
            .map((c, i) => `${i + 1}. ${c}`)
            .join('\n'),
        },
        {
          number: 12,
          key: 'dependencies',
          title: 'Dependencies',
          body: (input.dependencies && input.dependencies.length > 0
            ? input.dependencies
            : ['Stakeholder review and sign-off on outstanding clarification questions.']
          )
            .map((d, i) => `${i + 1}. ${d}`)
            .join('\n'),
        },
        {
          number: 13,
          key: 'outstanding_questions',
          title: 'Outstanding Questions',
          body:
            openQuestions.length > 0
              ? `${openQuestions.length} open clarification question(s) require stakeholder input. These are NOT confirmed requirements.`
              : 'No open clarification questions remain.',
        },
        {
          number: 14,
          key: 'traceability',
          title: 'Requirement Traceability',
          body: 'Maps every approved requirement back to its originating document and page/section anchor.',
        },
      ],
      actors: actors.map((a) => ({
        code: a.code,
        name: a.name,
        actorType: a.actorType,
        responsibilities: a.responsibilities,
      })),
      processes: processes.map((p) => ({
        code: p.code,
        name: p.name,
        description: p.description,
      })),
      businessRequirements: approvedReqs.map((r) => {
        const src = r.sources[0];
        const ref = src?.sourceRef as unknown as SourceReference | undefined;
        return {
          code: r.code,
          title: r.title,
          description: r.description,
          priority: r.priority,
          requirementType: r.requirementType,
          groundingType: r.groundingType,
          actorName: r.actor?.name ?? null,
          processName: r.process?.name ?? null,
          sourceDocument: src?.document.title ?? 'Manual Entry',
          sourceRefLabel: ref?.label ?? 'Analyst Input',
          quote: src?.quote ?? null,
        };
      }),
      businessRules: rules.map((r) => {
        const ref = r.sourceRef as unknown as SourceReference | null;
        return {
          code: r.code,
          statement: r.statement,
          conditionText: r.conditionText,
          approvalThreshold: r.approvalThreshold,
          sourceRefLabel: ref?.label ?? 'Document',
        };
      }),
      outstandingQuestions: openQuestions.map((q) => ({
        code: q.code,
        title: q.title,
        question: q.description,
        severity: q.severity,
      })),
    };

    const created = await this.prisma.generatedArtifact.create({
      data: {
        projectId,
        artifactType: 'BRS',
        title,
        versionNumber,
        status: 'DRAFT',
        contentJson: content as object,
        sourceSnapshot: {
          approvedRequirementIds: approvedReqs.map((r) => r.id),
          openQuestionIds: openQuestions.map((q) => q.id),
          generatedAt,
        },
        generatedById: user.id,
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: 'BRS_GENERATED',
        entityType: 'ARTIFACT',
        entityId: created.id,
        metadata: {
          versionNumber,
          approvedRequirements: approvedReqs.length,
          openQuestions: openQuestions.length,
        },
      },
    });

    return this.getById(projectId, created.id);
  }

  async update(
    user: AuthenticatedUser,
    projectId: string,
    artifactId: string,
    input: UpdateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    const existing = await this.prisma.generatedArtifact.findFirst({
      where: { id: artifactId, projectId },
    });
    if (!existing) {
      throw new NotFoundException('Generated document not found.');
    }
    if (existing.version !== input.version) {
      throw new ConflictException({
        error: 'VERSION_CONFLICT',
        message: 'Document was updated by another user. Refresh and try again.',
      });
    }

    const currentContent = existing.contentJson as unknown as BrsDocumentContent;
    const nextContent = input.sections
      ? { ...currentContent, sections: input.sections }
      : currentContent;

    const finalizing = input.status === 'FINALIZED' && existing.status !== 'FINALIZED';

    await this.prisma.generatedArtifact.update({
      where: { id: artifactId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        contentJson: nextContent as object,
        ...(finalizing ? { finalizedById: user.id, finalizedAt: new Date() } : {}),
        version: { increment: 1 },
      },
    });

    if (finalizing) {
      await this.prisma.activityLog.create({
        data: {
          projectId,
          actorId: user.id,
          action: 'BRS_FINALIZED',
          entityType: 'ARTIFACT',
          entityId: artifactId,
        },
      });
    }

    return this.getById(projectId, artifactId);
  }

  async exportArtifact(projectId: string, artifactId: string, format: string) {
    const artifact = await this.getById(projectId, artifactId);
    const baseName = sanitizeDownloadFilename(artifact.title).replace(/\s+/g, '_');

    if (format === 'docx') {
      const buffer = await exportBrsToDocx(artifact.title, artifact.contentJson, artifact.status);
      return {
        filename: `${baseName}.docx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer,
      };
    }

    if (format === 'pdf') {
      const buffer = await exportBrsToPdf(artifact.title, artifact.contentJson, artifact.status);
      return {
        filename: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        buffer,
      };
    }

    throw new BadRequestException({
      error: 'UNSUPPORTED_EXPORT_FORMAT',
      message: 'Supported export formats are "pdf" and "docx".',
    });
  }

  private mapSummary(r: {
    id: string;
    projectId: string;
    artifactType: GeneratedArtifactSummary['artifactType'];
    title: string;
    versionNumber: number;
    status: 'DRAFT' | 'FINALIZED';
    version: number;
    contentJson: unknown;
    generatedBy: { fullName: string };
    finalizedBy: { fullName: string } | null;
    finalizedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): GeneratedArtifactSummary {
    const content = r.contentJson as Partial<BrsDocumentContent>;
    return {
      id: r.id,
      projectId: r.projectId,
      artifactType: r.artifactType,
      title: r.title,
      versionNumber: r.versionNumber,
      status: r.status,
      version: r.version,
      approvedRequirementCount: content.businessRequirements?.length ?? 0,
      outstandingQuestionCount: content.outstandingQuestions?.length ?? 0,
      generatedByName: r.generatedBy.fullName,
      finalizedByName: r.finalizedBy?.fullName ?? null,
      finalizedAt: r.finalizedAt ? r.finalizedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}
