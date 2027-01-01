import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  GlobalRole,
  paginationQuerySchema,
  updateAdminUserSchema,
  updateProfileSchema,
  type PaginationQuery,
  type UpdateAdminUserInput,
  type UpdateProfileInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import { hashPassword, verifyPassword } from '../../common/crypto/password.util';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';

@ApiTags('users')
@Controller()
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  @Get('users/me')
  async getMe(@CurrentUser() currentUser: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({ where: { id: currentUser.id } });
    if (!user) throw new NotFoundException('User not found.');
    return { user: this.authService.toPublicUser(user) };
  }

  @Patch('users/me')
  async updateMe(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: currentUser.id } });
    if (!user) throw new NotFoundException('User not found.');

    const data: { fullName?: string; passwordHash?: string } = {};
    if (body.fullName) data.fullName = body.fullName;

    if (body.newPassword && body.currentPassword) {
      if (!verifyPassword(body.currentPassword, user.passwordHash)) {
        throw new BadRequestException({
          error: 'INVALID_CURRENT_PASSWORD',
          message: 'Current password is incorrect.',
        });
      }
      data.passwordHash = hashPassword(body.newPassword);
    }

    const updated = await this.prisma.user.update({
      where: { id: currentUser.id },
      data,
    });
    return { user: this.authService.toPublicUser(updated) };
  }

  @Roles(GlobalRole.ADMIN)
  @Get('admin/users')
  async listUsers(@Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQuery) {
    const where = query.search
      ? {
          OR: [
            { email: { contains: query.search, mode: 'insensitive' as const } },
            { fullName: { contains: query.search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      data: users.map((u) => this.authService.toPublicUser(u)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  @Roles(GlobalRole.ADMIN)
  @Patch('admin/users/:id')
  async updateAdminUser(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAdminUserSchema)) body: UpdateAdminUserInput,
  ) {
    if (id === currentUser.id && body.isActive === false) {
      throw new BadRequestException('You cannot deactivate your own account.');
    }
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found.');

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(body.globalRole !== undefined ? { globalRole: body.globalRole } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    return { user: this.authService.toPublicUser(updated) };
  }
}

@Module({
  imports: [AuthModule],
  controllers: [UsersController],
})
export class UsersModule {}
