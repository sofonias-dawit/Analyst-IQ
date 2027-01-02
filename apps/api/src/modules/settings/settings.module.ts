import { Body, Controller, Get, Module, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AiProviderType,
  GlobalRole,
  updateAiSettingsSchema,
  type AiSettingsView,
  type AiTestConnectionResult,
  type UpdateAiSettingsInput,
} from '@analystiq/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getEnv } from '../../config/env';

const AI_SETTINGS_KEY = 'ai_runtime_config';

interface StoredAiSettings {
  provider: AiProviderType;
  allowExternalEgress: boolean;
  ollamaBaseUrl: string;
  chatModel: string;
  embedModel: string;
  requestTimeoutMs: number;
  maxUploadMb: number;
}

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Roles(GlobalRole.ADMIN)
  @Get('ai')
  async getAiSettings(): Promise<AiSettingsView> {
    const config = await this.loadSettings();
    return {
      ...config,
      externalWarningActive:
        config.allowExternalEgress &&
        (config.provider === AiProviderType.OPENAI_COMPATIBLE ||
          config.provider === AiProviderType.GEMINI),
    };
  }

  @Roles(GlobalRole.ADMIN)
  @Patch('ai')
  async updateAiSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAiSettingsSchema)) body: UpdateAiSettingsInput,
  ): Promise<AiSettingsView> {
    const current = await this.loadSettings();
    const next: StoredAiSettings = {
      ...current,
      ...body,
    };

    await this.prisma.systemSetting.upsert({
      where: { key: AI_SETTINGS_KEY },
      update: { valueJson: next as object, updatedById: user.id },
      create: { key: AI_SETTINGS_KEY, valueJson: next as object, updatedById: user.id },
    });

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'AI_SETTINGS_UPDATED',
        entityType: 'SYSTEM_SETTING',
        entityId: AI_SETTINGS_KEY,
        metadata: {
          provider: next.provider,
          allowExternalEgress: next.allowExternalEgress,
          chatModel: next.chatModel,
        },
      },
    });

    return {
      ...next,
      externalWarningActive:
        next.allowExternalEgress &&
        (next.provider === AiProviderType.OPENAI_COMPATIBLE ||
          next.provider === AiProviderType.GEMINI),
    };
  }

  @Roles(GlobalRole.ADMIN)
  @Get('ai/models')
  async listOllamaModels() {
    const config = await this.loadSettings();
    const base = config.ollamaBaseUrl.replace(/\/$/, '');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${base}/api/tags`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        return { ok: false, models: [], message: `Ollama responded HTTP ${res.status}` };
      }
      const body = (await res.json()) as { models?: Array<{ name: string }> };
      return { ok: true, models: (body.models ?? []).map((m) => m.name) };
    } catch {
      return { ok: false, models: [], message: 'Ollama server is unreachable.' };
    }
  }

  @Roles(GlobalRole.ADMIN)
  @Post('ai/test')
  async testAiConnection(): Promise<AiTestConnectionResult> {
    const config = await this.loadSettings();
    const env = getEnv();
    const start = Date.now();

    if (config.provider === AiProviderType.MOCK) {
      return {
        ok: true,
        provider: config.provider,
        latencyMs: Date.now() - start,
        message: 'Deterministic mock AI provider ready (offline mode).',
        models: ['mock-deterministic-v1'],
      };
    }

    if (config.provider === AiProviderType.OLLAMA) {
      const base = config.ollamaBaseUrl.replace(/\/$/, '');
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const res = await fetch(`${base}/api/tags`, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) {
          return {
            ok: false,
            provider: config.provider,
            latencyMs: Date.now() - start,
            message: `Ollama responded HTTP ${res.status}.`,
          };
        }
        const body = (await res.json()) as { models?: Array<{ name: string }> };
        const models = (body.models ?? []).map((m) => m.name);
        return {
          ok: true,
          provider: config.provider,
          latencyMs: Date.now() - start,
          models,
          message: `Connected to Ollama (${models.length} local model(s) installed).`,
        };
      } catch {
        return {
          ok: false,
          provider: config.provider,
          latencyMs: Date.now() - start,
          message: `Cannot reach Ollama at ${base}. Make sure Ollama is running.`,
        };
      }
    }

    if (!config.allowExternalEgress) {
      return {
        ok: false,
        provider: config.provider,
        latencyMs: Date.now() - start,
        message: 'External AI egress is disabled. Check the opt-in box to enable cloud providers.',
      };
    }

    const hasKey =
      config.provider === AiProviderType.OPENAI_COMPATIBLE
        ? Boolean(env.GROQ_API_KEY)
        : Boolean(env.GEMINI_API_KEY);

    return {
      ok: hasKey,
      provider: config.provider,
      latencyMs: Date.now() - start,
      message: hasKey
        ? `${config.provider} API key is configured and external egress is enabled.`
        : `Missing API key in .env for ${config.provider}.`,
    };
  }

  private async loadSettings(): Promise<StoredAiSettings> {
    const env = getEnv();
    const row = await this.prisma.systemSetting.findUnique({
      where: { key: AI_SETTINGS_KEY },
    });
    const stored = (row?.valueJson ?? {}) as Partial<StoredAiSettings>;

    return {
      provider: stored.provider ?? env.AI_PROVIDER,
      allowExternalEgress: stored.allowExternalEgress ?? env.AI_ALLOW_EXTERNAL_EGRESS,
      ollamaBaseUrl: stored.ollamaBaseUrl ?? env.OLLAMA_BASE_URL,
      chatModel: stored.chatModel ?? env.OLLAMA_CHAT_MODEL,
      embedModel: stored.embedModel ?? env.OLLAMA_EMBED_MODEL,
      requestTimeoutMs: stored.requestTimeoutMs ?? env.AI_REQUEST_TIMEOUT_MS,
      maxUploadMb: stored.maxUploadMb ?? env.MAX_UPLOAD_MB,
    };
  }
}

@Module({
  controllers: [SettingsController],
})
export class SettingsModule {}
