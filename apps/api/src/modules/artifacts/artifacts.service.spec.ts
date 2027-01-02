import { ConflictException } from '@nestjs/common';
import {
  RequirementStatus,
  type BrsDocumentContent,
  type SrsDocumentContent,
  type TestCasesDocumentContent,
  type UserStoriesDocumentContent,
} from '@analystiq/shared';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { ArtifactsService } from './artifacts.service';

const user = {
  id: 'u1',
  email: 'analyst@analystiq.local',
  fullName: 'Sara BA',
  globalRole: 'BUSINESS_ANALYST' as const,
};

function makeApprovedMockPrisma() {
  const reqFindMany = jest.fn().mockResolvedValue([
    {
      id: 'r1',
      code: 'BR-001',
      title: 'Finance Director approval threshold',
      description: 'Purchase requisitions exceeding 50,000 ETB require Finance Director approval.',
      priority: 'CRITICAL',
      requirementType: 'BUSINESS',
      status: 'APPROVED',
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
  let savedType = 'BRS';
  const prisma = {
    project: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'p1',
        name: 'Procurement',
        targetErp: 'ODOO',
        description: null,
      }),
    },
    requirement: { findMany: reqFindMany },
    businessActor: { findMany: jest.fn().mockResolvedValue([]) },
    businessProcess: { findMany: jest.fn().mockResolvedValue([]) },
    businessRule: { findMany: jest.fn().mockResolvedValue([]) },
    analysisFinding: {
      findMany: jest.fn().mockResolvedValue([
        {
          code: 'Q-001',
          title: 'Rejection path',
          description: 'What happens on rejection?',
          severity: 'HIGH',
        },
      ]),
    },
    generatedArtifact: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(async ({ data }) => {
        savedContent = data.contentJson;
        savedType = data.artifactType;
        return { id: 'a1', ...data };
      }),
      findFirst: jest.fn().mockImplementation(async () => ({
        id: 'a1',
        projectId: 'p1',
        artifactType: savedType,
        title: `Procurement ${savedType}`,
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

  return { prisma, reqFindMany };
}

describe('ArtifactsService', () => {
  it('generates all 14 BRS sections strictly from APPROVED requirements & OPEN clarifications', async () => {
    const { prisma, reqFindMany } = makeApprovedMockPrisma();
    const service = new ArtifactsService(prisma);
    const brs = await service.generate(user, 'p1', { artifactType: 'BRS' });
    const content = brs.contentJson as unknown as BrsDocumentContent;

    expect(reqFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId: 'p1', status: RequirementStatus.APPROVED },
      }),
    );
    expect(content.sections).toHaveLength(14);
    expect(content.businessRequirements).toHaveLength(1);
    expect(content.outstandingQuestions).toHaveLength(1);
  });

  it('generates 12-section SRS with parent BR traceability', async () => {
    const { prisma } = makeApprovedMockPrisma();
    const service = new ArtifactsService(prisma);
    const srs = await service.generate(user, 'p1', { artifactType: 'SRS' });
    const content = srs.contentJson as unknown as SrsDocumentContent;

    expect(content.sections).toHaveLength(12);
    expect(content.systemRequirements[0].parentBrCode).toBe('BR-001');
  });

  it('generates User Stories with testable Acceptance Criteria', async () => {
    const { prisma } = makeApprovedMockPrisma();
    const service = new ArtifactsService(prisma);
    const doc = await service.generate(user, 'p1', { artifactType: 'USER_STORIES' });
    const content = doc.contentJson as unknown as UserStoriesDocumentContent;

    expect(content.stories).toHaveLength(1);
    expect(content.stories[0].relatedRequirementCode).toBe('BR-001');
    expect(content.stories[0].acceptanceCriteria.length).toBeGreaterThanOrEqual(3);
  });

  it('generates POSITIVE, NEGATIVE, and 50,000 BOUNDARY test cases', async () => {
    const { prisma } = makeApprovedMockPrisma();
    const service = new ArtifactsService(prisma);
    const doc = await service.generate(user, 'p1', { artifactType: 'TEST_CASES' });
    const content = doc.contentJson as unknown as TestCasesDocumentContent;

    expect(content.testCases.map((t) => t.scenarioType)).toEqual(
      expect.arrayContaining(['POSITIVE', 'NEGATIVE', 'BOUNDARY']),
    );
    expect(content.testCases.find((t) => t.scenarioType === 'BOUNDARY')?.testData).toContain(
      '50,000',
    );
  });

  it('computes RTM coverage percentages accurately', async () => {
    const { prisma } = makeApprovedMockPrisma();
    prisma.generatedArtifact.findFirst = jest
      .fn()
      .mockResolvedValueOnce({
        contentJson: { systemRequirements: [{ code: 'SR-001', parentBrCode: 'BR-001' }] },
      })
      .mockResolvedValueOnce({
        contentJson: { stories: [{ code: 'US-001', relatedRequirementCode: 'BR-001' }] },
      })
      .mockResolvedValueOnce({ contentJson: { testCases: [] } });

    const service = new ArtifactsService(prisma);
    const rtm = await service.getRtm('p1');

    expect(rtm.srsCoveragePercent).toBe(100);
    expect(rtm.storyCoveragePercent).toBe(100);
    expect(rtm.testCoveragePercent).toBe(0);
    expect(rtm.rows[0].fullyCovered).toBe(false);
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
