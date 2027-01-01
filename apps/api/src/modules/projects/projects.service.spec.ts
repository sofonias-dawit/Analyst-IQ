import { BadRequestException } from '@nestjs/common';
import { ProjectRole } from '@analystiq/shared';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { ProjectsService } from './projects.service';

describe('ProjectsService', () => {
  it('prevents removing the last project owner', async () => {
    const prisma = {
      projectMember: {
        findFirst: jest.fn().mockResolvedValue({ id: 'm1', projectId: 'p1', role: ProjectRole.OWNER }),
        count: jest.fn().mockResolvedValue(1),
        delete: jest.fn(),
      },
    } as unknown as PrismaService;

    const service = new ProjectsService(prisma);

    await expect(
      service.removeMember(
        { id: 'u1', email: 'a@b.com', fullName: 'Owner', globalRole: 'BUSINESS_ANALYST' },
        'p1',
        'm1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.projectMember.delete).not.toHaveBeenCalled();
  });
});
