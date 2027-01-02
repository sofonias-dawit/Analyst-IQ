import { ConflictException } from '@nestjs/common';
import { RequirementStatus } from '@analystiq/shared';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { ArtifactsService } from './artifacts.service';

const user = {
  id: 'u1',
  email: 'analyst@analystiq.local',
  fullName: 'Sara BA',
  globalRole: 'BUSINESS_ANALYST' as const,
};

describe('ArtifactsService', () => {
  it('generates all 14 BRS sections strictly from APPROVED requirements & OPEN clarifications', async () => {
    const reqFindMany = jest.fn().mockResolvedValue([
      {
        id: 'r1',
        code: 'BR-001',
        title: 'Finance Director approval',
        description: 'Requisitions > 50,000 ETB require Finance Director approval.',
        priority: 'CRITICAL',
        requirementType: 'BUSINESS',
        groundingType: 'EXPLICIT',
        actor: { name: 'Finance Director' },
        process: { name: 'Purchase Requisition' },
        sources: [
          {
            document: { title: 'Procurement Manual' },
            sourceRef: { label: 'Page 4' },
            quote: 'exceeding 50,000 ETB require Finance Director approval',
          },
        ],
      },
    ]);

    let savedContent: unknown = null;
    const prisma = {
      project: { findUnique: jest.fn().mockResolvedValue({ id: 'p1', name: 'Procurement', targetErp: 'ODOO', description: null }) },
      requirement: { findMany: reqFindMany },
      businessActor: { findMany: jest.fn().mockResolvedValue([]) },
      businessProcess: { findMany: jest.fn().mockResolvedValue([]) },
      businessRule: { findMany: jest.fn().mockResolvedValue([]) },
      analysisFinding: {
        findMany: jest.fn().mockResolvedValue([
          { code: 'Q-001', title: 'Rejection path', description: 'What happens on rejection?', severity: 'HIGH' },
        ]),
      },
      generatedArtifact: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(async ({ data }) => {
          savedContent = data.contentJson;
          return { id: 'a1', ...data };
        }),
        findFirst: jest.fn().mockImplementation(async () => ({
          id: 'a1',
          projectId: 'p1',
          artifactType: 'BRS',
          title: 'Procurement BRS',
          versionNumber: 1,
          status: 'DRAFT',
          version: 1,
          contentJson: savedContent,
          generatedBy: { fullName: 'Sara BA' },
          finalizedBy: null,
          finalizedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      },
      activityLog: { create: jest.fn().mockResolvedValue({}) },
    } as unknown as PrismaService;

    const service = new ArtifactsService(prisma);
    const brs = await service.generateBrs(user, 'p1', { artifactType: 'BRS' });

    // RULE-02 guard: query MUST filter strictly to status: APPROVED
    expect(reqFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId: 'p1', status: RequirementStatus.APPROVED },
      }),
    );
    expect(brs.contentJson.sections).toHaveLength(14);
    expect(brs.contentJson.businessRequirements).toHaveLength(1);
    expect(brs.contentJson.outstandingQuestions).toHaveLength(1);
    expect(brs.status).toBe('DRAFT');
  });

  it('rejects stale version updates with 409 Conflict', async () => {
    const prisma = {
      generatedArtifact: {
        findFirst: jest.fn().mockResolvedValue({ id: 'a1', projectId: 'p1', version: 2 }),
      },
    } as unknown as PrismaService;
    const service = new ArtifactsService(prisma);

    await expect(
      service.update(user, 'p1', 'a1', { version: 1, title: 'Outdated Edit' }),
    ).rejects.toThrow(ConflictException);
  });
});
