import { AiProviderType } from '@analystiq/shared';
import { GeminiProvider } from './providers/gemini.provider';
import { MockAiProvider } from './providers/mock.provider';
import { OllamaProvider } from './providers/ollama.provider';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider';
import type { AiProvider } from './types';

export interface AiFactoryConfig {
  provider: AiProviderType;
  allowExternalEgress: boolean;
  ollamaBaseUrl: string;
  chatModel: string;
  embedModel: string;
  timeoutMs: number;
  groqApiKey?: string;
  groqBaseUrl?: string;
  groqModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}

export function createAiProvider(config: AiFactoryConfig): AiProvider {
  switch (config.provider) {
    case AiProviderType.OLLAMA:
      return new OllamaProvider({
        baseUrl: config.ollamaBaseUrl,
        defaultChatModel: config.chatModel,
        defaultEmbedModel: config.embedModel,
        timeoutMs: config.timeoutMs,
        allowExternalEgress: config.allowExternalEgress,
      });

    case AiProviderType.OPENAI_COMPATIBLE:
      return new OpenAiCompatibleProvider({
        baseUrl: config.groqBaseUrl ?? 'https://api.groq.com/openai/v1',
        apiKey: config.groqApiKey,
        defaultModel: config.groqModel ?? config.chatModel,
        timeoutMs: config.timeoutMs,
        allowExternalEgress: config.allowExternalEgress,
      });

    case AiProviderType.GEMINI:
      return new GeminiProvider({
        apiKey: config.geminiApiKey ?? '',
        defaultModel: config.geminiModel ?? config.chatModel,
        timeoutMs: config.timeoutMs,
        allowExternalEgress: config.allowExternalEgress,
      });

    case AiProviderType.MOCK:
      return new MockAiProvider();

    default:
      throw new Error(`Unsupported AI provider: ${String(config.provider)}`);
  }
}
