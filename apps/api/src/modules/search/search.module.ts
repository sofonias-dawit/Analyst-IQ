import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GlobalRole, type GlobalSearchResult } from '@analystiq/shared';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Project-authorization-scoped global quick jump (powers Ctrl+K Command Palette).
   */
  @Get()
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') rawQuery = '',
  ): Promise<GlobalSearchResult> {
    const q = rawQuery.trim();
    if (q.length < 2) {
      return { projects: [], documents: [], requirements: [] };
    }

    const projectWhere =
      user.globalRole === GlobalRole.ADMIN
        ? {}
        : { members: { some: { userId: user.id } } };

    const accessible = await this.prisma.project.findMany({
      where: projectWhere,
      select: { id: true },
    });
    const projectIds = accessible.map((p) => p.id);

    if (projectIds.length === 0) {
      return { projects: [], documents: [], requirements: [] };
    }

    const [projects, documents, requirements] = await Promise.all([
      this.prisma.project.findMany({
        where: {
          id: { in: projectIds },
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        },
        take: 5,
        select: { id: true, name: true, targetErp: true },
      }),
      this.prisma.document.findMany({
        where: {
          projectId: { in: projectIds },
          title: { contains: q, mode: 'insensitive' },
        },
        take: 6,
        select: { id: true, projectId: true, title: true, status: true },
      }),
      this.prisma.requirement.findMany({
        where: {
          projectId: { in: projectIds },
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { title: { contains: q, mode: 'insensitive' } },
          ],
        },
        take: 8,
        select: { id: true, projectId: true, code: true, title: true, status: true },
      }),
    ]);

    return { projects, documents, requirements };
  }
}

@Module({ controllers: [SearchController] })
export class SearchModule {}
