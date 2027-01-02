import { BadRequestException, ConflictException } from '@nestjs/common';
import { GroundingType, Priority, RequirementStatus, RequirementType } from '@analystiq/shared';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { jaccardSimilarity, RequirementsService } from './requirements.service';

const actor = {
  id: 'u1',
  email: 'analyst@analystiq.local',
  fullName: 'Sara BA',
  globalRole: 'BUSINESS_ANALYST' as const,
};

describe('RequirementsService', () => {
  it('detects stale optimistic-locking version conflicts on update', async () => {
    const prisma = {
      requirement: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'r1',
          projectId: 'p1',
          version: 3,
          title: 'Old Title',
        }),
      },
    } as unknown as PrismaService;

    const service = new RequirementsService(prisma);

    await expect(
      service.update(actor, 'p1', 'r1', { version: 2, title: 'Updated Title' }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid self-transition APPROVED -> APPROVED', async () => {
    const prisma = {
      requirement: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'r1',
          projectId: 'p1',
          code: 'BR-001',
          status: RequirementStatus.APPROVED,
        }),
      },
    } as unknown as PrismaService;

    const service = new RequirementsService(prisma);

    await expect(
      service.review(actor, 'p1', 'r1', { status: RequirementStatus.APPROVED }),
    ).rejects.toThrow(BadRequestException);
  });

  it('transitions DRAFT -> APPROVED and writes revision + activity log', async () => {
    const tx = jest.fn().mockResolvedValue([]);
    const prisma = {
      requirement: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'r1',
            projectId: 'p1',
            code: 'BR-001',
            status: RequirementStatus.DRAFT,
          })
          .mockResolvedValueOnce({
            id: 'r1',
            projectId: 'p1',
            code: 'BR-001',
            title: 'Submit PR',
            description: 'Submit purchase requisitions',
            requirementType: RequirementType.BUSINESS,
            priority: Priority.HIGH,
            status: RequirementStatus.APPROVED,
            groundingType: GroundingType.EXPLICIT,
            origin: 'AI_EXTRACTED',
            version: 2,
            confidenceScore: 0.9,
            actorId: null,
            processId: null,
            actor: null,
            process: null,
            reviewedBy: { fullName: 'Sara BA' },
            reviewedAt: new Date(),
            sources: [],
            comments: [],
            revisions: [],
            _count: { comments: 0 },
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        update: jest.fn(),
      },
      requirementRevision: { create: jest.fn() },
      activityLog: { create: jest.fn() },
      $transaction: tx,
    } as unknown as PrismaService;

    const service = new RequirementsService(prisma);
    const updated = await service.review(actor, 'p1', 'r1', {
      status: RequirementStatus.APPROVED,
      note: 'Verified against SOP p.4',
    });

    expect(tx).toHaveBeenCalledTimes(1);
    expect(updated.status).toBe(RequirementStatus.APPROVED);
  });

  it('computes Jaccard lexical similarity accurately for duplicate scanning', () => {
    const high = jaccardSimilarity(
      'Finance Director approves purchase requisitions exceeding 50000 ETB',
      'Purchase requisitions exceeding 50000 ETB require Finance Director approval',
    );
    const low = jaccardSimilarity(
      'Warehouse staff count inventory quarterly',
      'Finance Director approves vendor invoices',
    );
    expect(high).toBeGreaterThan(0.6);
    expect(low).toBeLessThan(0.2);
  });

  it('blocks deleting an APPROVED requirement directly', async () => {
    const prisma = {
      requirement: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'r1',
          code: 'BR-001',
          status: RequirementStatus.APPROVED,
        }),
        delete: jest.fn(),
      },
    } as unknown as PrismaService;
    const service = new RequirementsService(prisma);

    await expect(service.remove(actor, 'p1', 'r1')).rejects.toThrow(BadRequestException);
    expect(prisma.requirement.delete).not.toHaveBeenCalled();
  });

  it('bulk reviews eligible requirements inside a single transaction', async () => {
    const tx = jest.fn().mockResolvedValue([]);
    const prisma = {
      requirement: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'r1', code: 'BR-001', status: RequirementStatus.DRAFT },
          { id: 'r2', code: 'BR-002', status: RequirementStatus.APPROVED },
        ]),
        updateMany: jest.fn(),
      },
      requirementRevision: { create: jest.fn() },
      activityLog: { create: jest.fn() },
      $transaction: tx,
    } as unknown as PrismaService;
    const service = new RequirementsService(prisma);

    const res = await service.bulkReview(actor, 'p1', {
      requirementIds: ['r1', 'r2'],
      status: RequirementStatus.APPROVED,
    });

    expect(tx).toHaveBeenCalledTimes(1);
    expect(res.updatedCount).toBe(1);
    expect(res.skippedCount).toBe(1);
  });
});
