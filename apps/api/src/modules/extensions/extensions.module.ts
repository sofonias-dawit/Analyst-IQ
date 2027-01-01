import { Controller, Get, Global, Injectable, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ExtensionRegistry, type AnalystIqExtension } from '@analystiq/core';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/auth.decorators';

@Injectable()
export class ExtensionsService {
  private readonly registry = new ExtensionRegistry();

  register(extension: AnalystIqExtension): void {
    this.registry.register(extension);
  }

  listNavItems(user: AuthenticatedUser) {
    return this.registry.getNavItems(user.globalRole);
  }
}

@ApiTags('extensions')
@Controller('extensions')
export class ExtensionsController {
  constructor(private readonly extensionsService: ExtensionsService) {}

  @Get('nav')
  getNav(@CurrentUser() user: AuthenticatedUser) {
    return {
      edition: 'community',
      items: this.extensionsService.listNavItems(user),
    };
  }
}

@Global()
@Module({
  controllers: [ExtensionsController],
  providers: [ExtensionsService],
  exports: [ExtensionsService],
})
export class ExtensionsModule {}
