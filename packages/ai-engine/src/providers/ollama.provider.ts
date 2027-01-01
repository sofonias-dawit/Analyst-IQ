import { assertEgressAllowed } from '../egress-guard';
import type {
  AiHealthStatus,
  AiProvider,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from '../types';

export interface OllamaProviderOptions {
  baseUrl: string;
  defaultChatModel: string;
  defaultEmbedModel: string;
  timeoutMs?: number;
  allowExternalEgress?: boolean;
}

function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export class OllamaProvider implements AiProvider {
  readonly name = 'ollama';
  readonly isLocal = true;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly allowExternalEgress: boolean;

  constructor(private readonly options: OllamaProviderOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.allowExternalEgress = options.allowExternalEgress ?? false;
    assertEgressAllowed(this.baseUrl, this.allowExternalEgress);
  }

  async healthCheck(): Promise<AiHealthStatus> {
    const start = Date.now();
    try {
      const res = await this.fetchWithTimeout(`${this.baseUrl}/api/tags`, { method: 'GET' }, 3000);
      return {
        ok: res.ok,
        latencyMs: Date.now() - start,
        details: res.ok ? 'Ollama reachable' : `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        details: err instanceof Error ? err.message : 'Ollama unreachable',
      };
    }
  }

  async listModels(): Promise<string[]> {
    const res = await this.fetchWithTimeout(`${this.baseUrl}/api/tags`, { method: 'GET' }, 5000);
    if (!res.ok) {
      throw new Error(`Failed to list Ollama models (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as { models?: Array<{ name: string }> };
    return (body.models ?? []).map((m) => m.name);
  }

  async generateStructured<T>(
    request: StructuredGenerationRequest<T>,
  ): Promise<StructuredGenerationResult<T>> {
    const model = request.model ?? this.options.defaultChatModel;
    const rawText = await this.callChatJson(model, request);
    const cleaned = stripThinkBlocks(rawText);
    const parsedJson = JSON.parse(cleaned) as unknown;
    const validated = request.schema.parse(parsedJson);
    return { data: validated, rawText: cleaned, model, provider: this.name };
  }

  async embed(texts: string[], model?: string): Promise<number[][]> {
    if (texts.length === 0) return [];
    const targetModel = model ?? this.options.defaultEmbedModel;
    const res = await this.fetchWithTimeout(
      `${this.baseUrl}/api/embed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: targetModel, input: texts }),
      },
      this.timeoutMs,
    );
    if (!res.ok) {
      throw new Error(`Ollama embedding failed (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as { embeddings?: number[][] };
    return body.embeddings ?? [];
  }

  private async callChatJson<T>(
    model: string,
    request: StructuredGenerationRequest<T>,
  ): Promise<string> {
    const res = await this.fetchWithTimeout(
      `${this.baseUrl}/api/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          think: false,
          format: request.jsonSchema,
          options: { temperature: request.temperature ?? 0 },
          messages: [
            { role: 'system', content: request.systemPrompt },
            { role: 'user', content: request.userPrompt },
          ],
        }),
      },
      this.timeoutMs,
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Ollama chat error (HTTP ${res.status}): ${errBody.slice(0, 300)}`);
    }

    const body = (await res.json()) as { message?: { content?: string } };
    const content = body.message?.content;
    if (!content) {
      throw new Error('Ollama returned an empty response body.');
    }
    return content;
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }
}
