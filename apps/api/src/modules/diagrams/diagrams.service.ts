import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  RequirementStatus,
  type DiagramEdge,
  type DiagramNode,
  type GenerateDiagramInput,
  type ProcessDiagramDetail,
  type ProcessDiagramSummary,
  type UpdateDiagramInput,
} from '@analystiq/shared';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface ProcessGraphInput {
  requirements: Array<{ code: string; title: string; actorName: string | null }>;
  rules: Array<{ code: string; statement: string; approvalThreshold: string | null }>;
}

/**
 * Builds an editable React Flow-compatible workflow graph from extracted requirements & rules.
 * Note: Intentionally documented as a structured business workflow (not full BPMN 2.0 compliance).
 */
export function buildProcessGraph(input: ProcessGraphInput): {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
} {
  const nodes: DiagramNode[] = [
    {
      id: 'start',
      type: 'start',
      position: { x: 250, y: 20 },
      data: { label: 'Process Start' },
    },
  ];
  const edges: DiagramEdge[] = [];

  let y = 120;
  let prevId = 'start';

  // Activity nodes from requirements
  input.requirements.slice(0, 8).forEach((req, idx) => {
    const id = `act-${idx + 1}`;
    nodes.push({
      id,
      type: 'activity',
      position: { x: 180, y },
      data: {
        label: `${req.code}: ${req.title}`,
        actor: req.actorName ?? undefined,
        sourceRef: req.code,
      },
    });
    edges.push({ id: `e-${prevId}-${id}`, source: prevId, target: id });
    prevId = id;
    y += 110;
  });

  // Decision / Approval branches from business rules with thresholds
  const thresholdRules = input.rules.filter((r) => r.approvalThreshold);
  if (thresholdRules.length > 0) {
    const rule = thresholdRules[0];
    const decId = 'dec-1';
    const appId = 'app-1';
    const excId = 'exc-1';

    nodes.push({
      id: decId,
      type: 'decision',
      position: { x: 180, y },
      data: {
        label: `Exceeds ${rule.approvalThreshold}?`,
        condition: rule.statement.slice(0, 180),
        sourceRef: rule.code,
      },
    });
    edges.push({ id: `e-${prevId}-${decId}`, source: prevId, target: decId });

    y += 120;
    nodes.push({
      id: appId,
      type: 'approval',
      position: { x: 40, y },
      data: {
        label: 'Senior / Director Approval',
        condition: `Required when > ${rule.approvalThreshold}`,
        sourceRef: rule.code,
      },
    });
    nodes.push({
      id: excId,
      type: 'exception',
      position: { x: 360, y },
      data: {
        label: 'Rejected / Clarification Path',
        condition: 'Return to requester for update',
      },
    });

    edges.push({ id: `e-${decId}-${appId}`, source: decId, target: appId, label: 'Yes' });
    edges.push({ id: `e-${appId}-${excId}`, source: appId, target: excId, label: 'If Rejected' });

    y += 120;
    nodes.push({
      id: 'end',
      type: 'end',
      position: { x: 240, y },
      data: { label: 'Process End / Proceed to ERP' },
    });
    edges.push({ id: `e-${decId}-end`, source: decId, target: 'end', label: 'No' });
    edges.push({ id: `e-${appId}-end`, source: appId, target: 'end', label: 'Approved' });
  } else {
    nodes.push({
      id: 'end',
      type: 'end',
      position: { x: 250, y },
      data: { label: 'Process End' },
    });
    edges.push({ id: `e-${prevId}-end`, source: prevId, target: 'end' });
  }

  return { nodes, edges };
}

@Injectable()
export class DiagramsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(projectId: string): Promise<{ data: ProcessDiagramSummary[] }> {
    const rows = await this.prisma.processDiagram.findMany({
      where: { projectId },
      orderBy: { updatedAt: 'desc' },
    });
    return { data: rows.map((r) => this.mapSummary(r)) };
  }

  async getById(projectId: string, diagramId: string): Promise<ProcessDiagramDetail> {
    const row = await this.prisma.processDiagram.findFirst({
      where: { id: diagramId, projectId },
    });
    if (!row) throw new NotFoundException('Process diagram not found.');
    return {
      ...this.mapSummary(row),
      nodes: row.nodesJson as unknown as DiagramNode[],
      edges: row.edgesJson as unknown as DiagramEdge[],
    };
  }

  async generate(
    user: AuthenticatedUser,
    projectId: string,
    input: GenerateDiagramInput,
  ): Promise<ProcessDiagramDetail> {
    const [reqs, rules] = await Promise.all([
      this.prisma.requirement.findMany({
        where: {
          projectId,
          status: { in: [RequirementStatus.APPROVED, RequirementStatus.DRAFT, RequirementStatus.UNDER_REVIEW] },
          ...(input.processId ? { processId: input.processId } : {}),
        },
        orderBy: { code: 'asc' },
        take: 10,
        include: { actor: { select: { name: true } } },
      }),
      this.prisma.businessRule.findMany({
        where: { projectId, ...(input.processId ? { processId: input.processId } : {}) },
        orderBy: { code: 'asc' },
        take: 10,
      }),
    ]);

    const graph = buildProcessGraph({
      requirements: reqs.map((r) => ({
        code: r.code,
        title: r.title,
        actorName: r.actor?.name ?? null,
      })),
      rules: rules.map((r) => ({
        code: r.code,
        statement: r.statement,
        approvalThreshold: r.approvalThreshold,
      })),
    });

    const created = await this.prisma.processDiagram.create({
      data: {
        projectId,
        processId: input.processId ?? null,
        title: input.title ?? 'Business Process Workflow',
        nodesJson: graph.nodes as object,
        edgesJson: graph.edges as object,
        createdById: user.id,
      },
    });

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: 'DIAGRAM_GENERATED',
        entityType: 'DIAGRAM',
        entityId: created.id,
        metadata: { nodes: graph.nodes.length, edges: graph.edges.length },
      },
    });

    return this.getById(projectId, created.id);
  }

  async update(
    projectId: string,
    diagramId: string,
    input: UpdateDiagramInput,
  ): Promise<ProcessDiagramDetail> {
    const existing = await this.prisma.processDiagram.findFirst({
      where: { id: diagramId, projectId },
    });
    if (!existing) throw new NotFoundException('Process diagram not found.');
    if (existing.version !== input.version) {
      throw new ConflictException({
        error: 'VERSION_CONFLICT',
        message: 'Diagram was modified by another user. Refresh and try again.',
      });
    }

    await this.prisma.processDiagram.update({
      where: { id: diagramId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.nodes !== undefined ? { nodesJson: input.nodes as object } : {}),
        ...(input.edges !== undefined ? { edgesJson: input.edges as object } : {}),
        version: { increment: 1 },
      },
    });

    return this.getById(projectId, diagramId);
  }

  async remove(projectId: string, diagramId: string) {
    const existing = await this.prisma.processDiagram.findFirst({
      where: { id: diagramId, projectId },
    });
    if (!existing) throw new NotFoundException('Process diagram not found.');
    await this.prisma.processDiagram.delete({ where: { id: diagramId } });
    return { message: 'Diagram deleted.' };
  }

  private mapSummary(r: {
    id: string;
    projectId: string;
    processId: string | null;
    title: string;
    version: number;
    nodesJson: unknown;
    edgesJson: unknown;
    createdAt: Date;
    updatedAt: Date;
  }): ProcessDiagramSummary {
    const nodes = Array.isArray(r.nodesJson) ? r.nodesJson : [];
    const edges = Array.isArray(r.edgesJson) ? r.edgesJson : [];
    return {
      id: r.id,
      projectId: r.projectId,
      processId: r.processId,
      title: r.title,
      version: r.version,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}
