import { assertEgressAllowed, isLocalUrl } from '../egress-guard';
import type {
  AiHealthStatus,
  AiProvider,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from '../types';

export interface OpenAiCompatibleOptions {
  baseUrl: string;
  apiKey?: string;
  defaultModel: string;
  timeoutMs?: number;
  allowExternalEgress: boolean;
}

/**
 * Supports Groq (free tier, no training by default), OpenRouter `:free`, vLLM, and LM Studio.
 * Enforces AI_ALLOW_EXTERNAL_EGRESS strictly for non-local URLs.
 */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly name = 'openai_compatible';
  readonly isLocal: boolean;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: OpenAiCompatibleOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.isLocal = isLocalUrl(this.baseUrl);
    assertEgressAllowed(this.baseUrl, options.allowExternalEgress);
  }

  async healthCheck(): Promise<AiHealthStatus> {
    const start = Date.now();
    return {
      ok: Boolean(this.options.apiKey || this.isLocal),
      latencyMs: Date.now() - start,
      details:
        this.options.apiKey || this.isLocal
          ? 'OpenAI-compatible provider configured'
          : 'API key missing',
    };
  }

  async listModels(): Promise<string[]> {
    return [this.options.defaultModel];
  }

  async generateStructured<T>(
    request: StructuredGenerationRequest<T>,
  ): Promise<StructuredGenerationResult<T>> {
    const model = request.model ?? this.options.defaultModel;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.options.apiKey) {
      headers.Authorization = `Bearer ${this.options.apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: request.temperature ?? 0,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `${request.systemPrompt}\n\nRespond strictly with a valid JSON object matching this schema:\n${JSON.stringify(request.jsonSchema)}`,
            },
            { role: 'user', content: request.userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`OpenAI-compatible provider error (HTTP ${res.status}): ${body.slice(0, 300)}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawText = data.choices?.[0]?.message?.content;
      if (!rawText) {
        throw new Error('OpenAI-compatible provider returned empty content.');
      }
      const validated = request.schema.parse(JSON.parse(rawText));
      return { data: validated, rawText, model, provider: this.name };
    } finally {
      clearTimeout(timer);
    }
  }

  async embed(): Promise<number[][]> {
    // Embeddings stay local via Ollama to keep pgvector dimensions consistent.
    return [];
  }
}
