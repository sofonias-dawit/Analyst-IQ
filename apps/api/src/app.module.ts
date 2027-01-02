import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { CsrfGuard } from './common/guards/csrf.guard';
import { GlobalRoleGuard } from './common/guards/global-role.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PrismaModule } from './common/prisma/prisma.service';
import { StorageModule } from './common/storage/storage.adapter';
import { ArtifactsModule } from './modules/artifacts/artifacts.module';
import { AssistantModule } from './modules/assistant/assistant.module';
import { AuthModule } from './modules/auth/auth.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { DiagramsModule } from './modules/diagrams/diagrams.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { ExtensionsModule } from './modules/extensions/extensions.module';
import { ExtractionModule } from './modules/extraction/extraction.module';
import { HealthModule } from './modules/health/health.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { RequirementsModule } from './modules/requirements/requirements.module';
import { SearchModule } from './modules/search/search.module';
import { SettingsModule } from './modules/settings/settings.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    StorageModule,
    ExtensionsModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ProjectsModule,
    DashboardModule,
    SettingsModule,
    JobsModule,
    DocumentsModule,
    ExtractionModule,
    RequirementsModule,
    ArtifactsModule,
    DiagramsModule,
    AssistantModule,
    SearchModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: GlobalRoleGuard },
  ],
})
export class AppModule {}
