import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  RequirementStatus,
  type BulkReviewRequirementsInput,
  type CreateCommentInput,
  type CreateRequirementInput,
  type PaginatedResponse,
  type RequirementDetailView,
  type RequirementListQuery,
  type RequirementView,
  type ReviewRequirementInput,
  type SourceReference,
  type UpdateRequirementInput,
} from '@analystiq/shared';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { buildCsv } from '../../common/utils/csv.util';
import { nextProjectCode } from '../../common/utils/project-code.util';

const ALLOWED_TRANSITIONS: Record<RequirementStatus, RequirementStatus[]> = {
  DRAFT: [RequirementStatus.UNDER_REVIEW, RequirementStatus.APPROVED, RequirementStatus.REJECTED],
  UNDER_REVIEW: [RequirementStatus.DRAFT, RequirementStatus.APPROVED, RequirementStatus.REJECTED],
  APPROVED: [RequirementStatus.UNDER_REVIEW],
  REJECTED: [RequirementStatus.DRAFT, RequirementStatus.UNDER_REVIEW],
};

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2),
  );
}

export function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

@Injectable()
export class RequirementsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    projectId: string,
    query: RequirementListQuery,
  ): Promise<PaginatedResponse<RequirementView>> {
    const where: Record<string, unknown> = {
      projectId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.requirementType ? { requirementType: query.requirementType } : {}),
      ...(query.groundingType ? { groundingType: query.groundingType } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.documentId ? { sources: { some: { documentId: query.documentId } } } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' } },
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.requirement.count({ where }),
      this.prisma.requirement.findMany({
        where,
        orderBy: [{ code: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          actor: { select: { name: true } },
          process: { select: { name: true } },
          reviewedBy: { select: { fullName: true } },
          sources: {
            include: { document: { select: { title: true } } },
          },
          _count: { select: { comments: true } },
        },
      }),
    ]);

    return {
      data: rows.map((r) => this.mapView(r)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getById(projectId: string, reqId: string): Promise<RequirementDetailView> {
    const row = await this.prisma.requirement.findFirst({
      where: { id: reqId, projectId },
      include: {
        actor: { select: { name: true } },
        process: { select: { name: true } },
        reviewedBy: { select: { fullName: true } },
        sources: { include: { document: { select: { title: true } } } },
        comments: {
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { fullName: true } } },
        },
        revisions: {
          orderBy: { createdAt: 'desc' },
          include: { changedBy: { select: { fullName: true } } },
        },
        _count: { select: { comments: true } },
      },
    });

    if (!row) {
      throw new NotFoundException({ error: 'REQUIREMENT_NOT_FOUND', message: 'Requirement not found.' });
    }

    return {
      ...this.mapView(row),
      actorId: row.actorId,
      processId: row.processId,
      comments: row.comments.map((c) => ({
        id: c.id,
        authorId: c.authorId,
        authorName: c.author.fullName,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
      })),
      revisions: row.revisions.map((rev) => ({
        id: rev.id,
        changeType: rev.changeType,
        changedByName: rev.changedBy?.fullName ?? 'AI Engine',
        note: rev.note,
        previousData: (rev.previousData as Record<string, unknown> | null) ?? null,
        newData: rev.newData as Record<string, unknown>,
        createdAt: rev.createdAt.toISOString(),
      })),
    };
  }

  async create(
    user: AuthenticatedUser,
    projectId: string,
    input: CreateRequirementInput,
  ): Promise<RequirementDetailView> {
    const prefix = input.requirementType === 'BUSINESS' ? 'BR' : 'SR';
    const code = await this.nextProjectCode(projectId, prefix);

    const created = await this.prisma.requirement.create({
      data: {
        projectId,
        code,
        title: input.title,
        description: input.description,
        requirementType: input.requirementType,
        priority: input.priority,
        groundingType: input.groundingType,
        status: RequirementStatus.DRAFT,
        origin: 'MANUAL',
        actorId: input.actorId ?? null,
        processId: input.processId ?? null,
        createdById: user.id,
        revisions: {
          create: {
            changedById: user.id,
            changeType: 'CREATED',
            newData: {
              code,
              title: input.title,
              description: input.description,
              status: RequirementStatus.DRAFT,
            },
            note: 'Manually created by analyst',
          },
        },
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: 'REQUIREMENT_CREATED',
        entityType: 'REQUIREMENT',
        entityId: created.id,
        metadata: { code },
      },
    });

    return this.getById(projectId, created.id);
  }

  async update(
    user: AuthenticatedUser,
    projectId: string,
    reqId: string,
    input: UpdateRequirementInput,
  ): Promise<RequirementDetailView> {
    const existing = await this.prisma.requirement.findFirst({
      where: { id: reqId, projectId },
    });
    if (!existing) {
      throw new NotFoundException({ error: 'REQUIREMENT_NOT_FOUND', message: 'Requirement not found.' });
    }

    if (existing.version !== input.version) {
      throw new ConflictException({
        error: 'VERSION_CONFLICT',
        message: 'This requirement was modified by another user. Refresh and try again.',
      });
    }

    const nextData = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.requirementType !== undefined ? { requirementType: input.requirementType } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.groundingType !== undefined ? { groundingType: input.groundingType } : {}),
      ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
      ...(input.processId !== undefined ? { processId: input.processId } : {}),
    };

    await this.prisma.$transaction([
      this.prisma.requirement.update({
        where: { id: reqId },
        data: { ...nextData, version: { increment: 1 } },
      }),
      this.prisma.requirementRevision.create({
        data: {
          requirementId: reqId,
          changedById: user.id,
          changeType: 'UPDATED',
          previousData: {
            title: existing.title,
            description: existing.description,
            priority: existing.priority,
            requirementType: existing.requirementType,
            groundingType: existing.groundingType,
          },
          newData: nextData as object,
          note: input.note ?? null,
        },
      }),
    ]);

    return this.getById(projectId, reqId);
  }

  async review(
    user: AuthenticatedUser,
    projectId: string,
    reqId: string,
    input: ReviewRequirementInput,
  ): Promise<RequirementDetailView> {
    const existing = await this.prisma.requirement.findFirst({
      where: { id: reqId, projectId },
    });
    if (!existing) {
      throw new NotFoundException({ error: 'REQUIREMENT_NOT_FOUND', message: 'Requirement not found.' });
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status];
    if (!allowed.includes(input.status)) {
      throw new BadRequestException({
        error: 'INVALID_STATUS_TRANSITION',
        message: `Cannot transition requirement from ${existing.status} to ${input.status}.`,
      });
    }

    const changeType =
      input.status === RequirementStatus.APPROVED
        ? 'APPROVED'
        : input.status === RequirementStatus.REJECTED
          ? 'REJECTED'
          : 'STATUS_CHANGED';

    await this.prisma.$transaction([
      this.prisma.requirement.update({
        where: { id: reqId },
        data: {
          status: input.status,
          reviewedById: user.id,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      }),
      this.prisma.requirementRevision.create({
        data: {
          requirementId: reqId,
          changedById: user.id,
          changeType,
          previousData: { status: existing.status },
          newData: { status: input.status },
          note: input.note ?? null,
        },
      }),
      this.prisma.activityLog.create({
        data: {
          projectId,
          actorId: user.id,
          action: `REQUIREMENT_${input.status}`,
          entityType: 'REQUIREMENT',
          entityId: reqId,
          metadata: { code: existing.code, from: existing.status, to: input.status },
        },
      }),
    ]);

    return this.getById(projectId, reqId);
  }

  async addComment(
    user: AuthenticatedUser,
    projectId: string,
    reqId: string,
    input: CreateCommentInput,
  ) {
    const existing = await this.prisma.requirement.findFirst({
      where: { id: reqId, projectId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({ error: 'REQUIREMENT_NOT_FOUND', message: 'Requirement not found.' });
    }

    const comment = await this.prisma.requirementComment.create({
      data: { requirementId: reqId, authorId: user.id, body: input.body },
      include: { author: { select: { fullName: true } } },
    });

    return {
      id: comment.id,
      authorId: comment.authorId,
      authorName: comment.author.fullName,
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
    };
  }

  async getHistory(projectId: string, reqId: string) {
    const detail = await this.getById(projectId, reqId);
    return { data: detail.revisions };
  }

  /**
   * Bulk status transition inside a single transaction with full audit revision trail.
   */
  async bulkReview(
    user: AuthenticatedUser,
    projectId: string,
    input: BulkReviewRequirementsInput,
  ) {
    const existing = await this.prisma.requirement.findMany({
      where: { projectId, id: { in: input.requirementIds } },
      select: { id: true, code: true, status: true },
    });
    if (existing.length === 0) {
      throw new NotFoundException('No matching requirements found in this project.');
    }

    const eligible = existing.filter((r) => ALLOWED_TRANSITIONS[r.status].includes(input.status));
    if (eligible.length === 0) {
      throw new BadRequestException({
        error: 'NO_ELIGIBLE_REQUIREMENTS',
        message: `None of the selected requirements can transition to ${input.status}.`,
      });
    }

    const changeType =
      input.status === RequirementStatus.APPROVED
        ? 'APPROVED'
        : input.status === RequirementStatus.REJECTED
          ? 'REJECTED'
          : 'STATUS_CHANGED';

    await this.prisma.$transaction([
      this.prisma.requirement.updateMany({
        where: { projectId, id: { in: eligible.map((r) => r.id) } },
        data: {
          status: input.status,
          reviewedById: user.id,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      }),
      ...eligible.map((r) =>
        this.prisma.requirementRevision.create({
          data: {
            requirementId: r.id,
            changedById: user.id,
            changeType,
            previousData: { status: r.status },
            newData: { status: input.status },
            note: input.note ?? 'Bulk review action',
          },
        }),
      ),
      this.prisma.activityLog.create({
        data: {
          projectId,
          actorId: user.id,
          action: `REQUIREMENTS_BULK_${input.status}`,
          entityType: 'PROJECT',
          entityId: projectId,
          metadata: { count: eligible.length, codes: eligible.map((r) => r.code) },
        },
      }),
    ]);

    return {
      updatedCount: eligible.length,
      skippedCount: existing.length - eligible.length,
      status: input.status,
    };
  }

  /**
   * Safe delete invariant: only DRAFT or REJECTED requirements may be deleted directly.
   * Approved requirements must be moved back to review/draft first to protect baselines.
   */
  async remove(user: AuthenticatedUser, projectId: string, reqId: string) {
    const existing = await this.prisma.requirement.findFirst({
      where: { id: reqId, projectId },
      select: { id: true, code: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException({ error: 'REQUIREMENT_NOT_FOUND', message: 'Requirement not found.' });
    }
    if (existing.status === RequirementStatus.APPROVED) {
      throw new BadRequestException({
        error: 'CANNOT_DELETE_APPROVED',
        message: 'Approved requirements cannot be deleted directly. Move it back to review first.',
      });
    }

    await this.prisma.$transaction([
      this.prisma.requirement.delete({ where: { id: reqId } }),
      this.prisma.activityLog.create({
        data: {
          projectId,
          actorId: user.id,
          action: 'REQUIREMENT_DELETED',
          entityType: 'REQUIREMENT',
          entityId: reqId,
          metadata: { code: existing.code, previousStatus: existing.status },
        },
      }),
    ]);

    return { message: `Deleted ${existing.code}.` };
  }

  /**
   * Excel-ready UTF-8 BOM CSV export with formula-injection neutralization.
   */
  async exportCsv(projectId: string): Promise<{ filename: string; buffer: Buffer }> {
    const rows = await this.prisma.requirement.findMany({
      where: { projectId },
      orderBy: { code: 'asc' },
      include: {
        actor: { select: { name: true } },
        process: { select: { name: true } },
        sources: { include: { document: { select: { title: true } } }, take: 1 },
      },
    });

    const buffer = buildCsv(
      ['ID', 'Title', 'Description', 'Type', 'Priority', 'Status', 'Grounding', 'Origin', 'Actor', 'Process', 'Source Document', 'Source Ref'],
      rows.map((r) => {
        const src = r.sources[0];
        const ref = src?.sourceRef as unknown as SourceReference | undefined;
        return [
          r.code,
          r.title,
          r.description,
          r.requirementType,
          r.priority,
          r.status,
          r.groundingType,
          r.origin,
          r.actor?.name ?? '',
          r.process?.name ?? '',
          src?.document.title ?? '',
          ref?.label ?? '',
        ];
      }),
    );

    return { filename: 'analystiq-requirements.csv', buffer };
  }

  /**
   * Lexical duplicate scan flagging potential duplicates for human review (never auto-deletes).
   */
  async scanDuplicates(user: AuthenticatedUser, projectId: string) {
    const requirements = await this.prisma.requirement.findMany({
      where: { projectId, status: { not: RequirementStatus.REJECTED } },
      select: { id: true, code: true, title: true, description: true },
      orderBy: { code: 'asc' },
    });

    const existingFindings = await this.prisma.analysisFinding.findMany({
      where: { projectId, findingType: 'DUPLICATE' },
      select: { relatedRequirementIds: true },
    });
    const seenPairs = new Set(
      existingFindings.map((f) => [...f.relatedRequirementIds].sort().join('|')),
    );

    const created: Array<{ id: string; code: string; pair: string[] }> = [];

    for (let i = 0; i < requirements.length; i += 1) {
      for (let j = i + 1; j < requirements.length; j += 1) {
        const a = requirements[i];
        const b = requirements[j];
        const pairKey = [a.id, b.id].sort().join('|');
        if (seenPairs.has(pairKey)) continue;

        const sim = jaccardSimilarity(
          `${a.title} ${a.description}`,
          `${b.title} ${b.description}`,
        );
        if (sim >= 0.72) {
          const code = await this.nextProjectCode(projectId, 'FND');
          const finding = await this.prisma.analysisFinding.create({
            data: {
              projectId,
              code,
              findingType: 'DUPLICATE',
              severity: 'MEDIUM',
              title: `Potential duplicate: ${a.code} & ${b.code}`,
              description: `"${a.title}" and "${b.title}" share ${Math.round(sim * 100)}% lexical overlap. Please review whether they should be merged or clarified.`,
              suggestedClarification: `Confirm whether ${a.code} and ${b.code} represent distinct requirements.`,
              status: 'OPEN',
              relatedRequirementIds: [a.id, b.id],
            },
          });
          seenPairs.add(pairKey);
          created.push({ id: finding.id, code: finding.code, pair: [a.code, b.code] });
        }
      }
    }

    if (created.length > 0) {
      await this.prisma.activityLog.create({
        data: {
          projectId,
          actorId: user.id,
          action: 'DUPLICATE_SCAN_COMPLETED',
          entityType: 'PROJECT',
          entityId: projectId,
          metadata: { found: created.length },
        },
      });
    }

    return { scannedCount: requirements.length, createdCount: created.length, findings: created };
  }

  private nextProjectCode(projectId: string, prefix: string): Promise<string> {
    return nextProjectCode(this.prisma, projectId, prefix);
  }

  private mapView(r: {
    id: string;
    projectId: string;
    code: string;
    title: string;
    description: string;
    requirementType: RequirementView['requirementType'];
    priority: RequirementView['priority'];
    status: RequirementView['status'];
    groundingType: RequirementView['groundingType'];
    origin: RequirementView['origin'];
    version: number;
    confidenceScore: number | null;
    actor: { name: string } | null;
    process: { name: string } | null;
    reviewedBy: { fullName: string } | null;
    reviewedAt: Date | null;
    sources: Array<{
      id: string;
      documentId: string;
      chunkId: string | null;
      sourceRef: unknown;
      quote: string | null;
      document: { title: string };
    }>;
    _count: { comments: number };
    createdAt: Date;
    updatedAt: Date;
  }): RequirementView {
    return {
      id: r.id,
      projectId: r.projectId,
      code: r.code,
      title: r.title,
      description: r.description,
      requirementType: r.requirementType,
      priority: r.priority,
      status: r.status,
      groundingType: r.groundingType,
      origin: r.origin,
      version: r.version,
      confidenceScore: r.confidenceScore,
      actorName: r.actor?.name ?? null,
      processName: r.process?.name ?? null,
      reviewedByName: r.reviewedBy?.fullName ?? null,
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      sources: r.sources.map((s) => ({
        id: s.id,
        documentId: s.documentId,
        documentTitle: s.document.title,
        chunkId: s.chunkId,
        sourceRef: s.sourceRef as SourceReference,
        quote: s.quote,
      })),
      commentCount: r._count.comments,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}
