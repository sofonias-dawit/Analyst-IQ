import { assertEgressAllowed } from '../egress-guard';
import type {
  AiHealthStatus,
  AiProvider,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from '../types';

export interface GeminiProviderOptions {
  apiKey: string;
  defaultModel: string;
  timeoutMs?: number;
  allowExternalEgress: boolean;
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Optional Google Gemini Flash adapter (free tier suitable ONLY for synthetic/demo docs
 * because Google's free tier may use inputs to improve products).
 */
export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  readonly isLocal = false;
  private readonly timeoutMs: number;

  constructor(private readonly options: GeminiProviderOptions) {
    assertEgressAllowed(GEMINI_API_BASE, options.allowExternalEgress);
    if (!options.apiKey) {
      throw new Error('GEMINI_API_KEY is required when AI_PROVIDER=gemini.');
    }
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  async healthCheck(): Promise<AiHealthStatus> {
    return {
      ok: Boolean(this.options.apiKey),
      latencyMs: 0,
      details: 'Gemini free-tier adapter configured (synthetic docs only)',
    };
  }

  async listModels(): Promise<string[]> {
    return [this.options.defaultModel];
  }

  async generateStructured<T>(
    request: StructuredGenerationRequest<T>,
  ): Promise<StructuredGenerationResult<T>> {
    const model = request.model ?? this.options.defaultModel;
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.options.apiKey)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: `${request.systemPrompt}\n\nReturn strictly valid JSON matching this schema:\n${JSON.stringify(request.jsonSchema)}`,
              },
            ],
          },
          contents: [{ role: 'user', parts: [{ text: request.userPrompt }] }],
          generationConfig: {
            temperature: request.temperature ?? 0,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Gemini API error (HTTP ${res.status}): ${body.slice(0, 300)}`);
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        throw new Error('Gemini returned empty content.');
      }
      const validated = request.schema.parse(JSON.parse(rawText));
      return { data: validated, rawText, model, provider: this.name };
    } finally {
      clearTimeout(timer);
    }
  }

  async embed(): Promise<number[][]> {
    return [];
  }
}
