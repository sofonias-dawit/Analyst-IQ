import { z } from 'zod';
import { GroundingType, Priority, RequirementType } from '@analystiq/shared';

export const extractedActorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  actorType: z.enum(['ROLE', 'DEPARTMENT', 'SYSTEM', 'EXTERNAL']).default('ROLE'),
  responsibilities: z.string().trim().max(1000).optional(),
  groundingType: z.nativeEnum(GroundingType).default(GroundingType.EXPLICIT),
  quote: z.string().trim().max(600).optional(),
});

export const extractedProcessSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  groundingType: z.nativeEnum(GroundingType).default(GroundingType.EXPLICIT),
  quote: z.string().trim().max(600).optional(),
});

export const extractedBusinessRuleSchema = z.object({
  statement: z.string().trim().min(5).max(1000),
  conditionText: z.string().trim().max(600).optional(),
  approvalThreshold: z.string().trim().max(200).optional(),
  processName: z.string().trim().max(160).optional(),
  groundingType: z.nativeEnum(GroundingType).default(GroundingType.EXPLICIT),
  quote: z.string().trim().max(600).optional(),
});

export const extractedRequirementSchema = z.object({
  title: z.string().trim().min(3).max(240),
  description: z.string().trim().min(5).max(2000),
  requirementType: z.nativeEnum(RequirementType).default(RequirementType.BUSINESS),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  groundingType: z.nativeEnum(GroundingType).default(GroundingType.EXPLICIT),
  actorName: z.string().trim().max(120).optional(),
  processName: z.string().trim().max(160).optional(),
  confidence: z.number().min(0).max(1).optional(),
  quote: z.string().trim().max(600).optional(),
});

export const extractedClarificationSchema = z.object({
  title: z.string().trim().min(3).max(200),
  question: z.string().trim().min(5).max(1000),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  quote: z.string().trim().max(600).optional(),
});

export const chunkExtractionOutputSchema = z.object({
  actors: z.array(extractedActorSchema).default([]),
  processes: z.array(extractedProcessSchema).default([]),
  businessRules: z.array(extractedBusinessRuleSchema).default([]),
  requirements: z.array(extractedRequirementSchema).default([]),
  clarifications: z.array(extractedClarificationSchema).default([]),
});

export type ChunkExtractionOutput = z.infer<typeof chunkExtractionOutputSchema>;
export type ExtractedActor = z.infer<typeof extractedActorSchema>;
export type ExtractedProcess = z.infer<typeof extractedProcessSchema>;
export type ExtractedBusinessRule = z.infer<typeof extractedBusinessRuleSchema>;
export type ExtractedRequirement = z.infer<typeof extractedRequirementSchema>;
export type ExtractedClarification = z.infer<typeof extractedClarificationSchema>;

export interface StructuredGenerationRequest<T> {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  jsonSchema: Record<string, unknown>;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface StructuredGenerationResult<T> {
  data: T;
  rawText: string;
  model: string;
  provider: string;
}

export interface AiHealthStatus {
  ok: boolean;
  latencyMs: number;
  details?: string;
}

export interface AiProvider {
  readonly name: string;
  readonly isLocal: boolean;
  healthCheck(): Promise<AiHealthStatus>;
  listModels(): Promise<string[]>;
  generateStructured<T>(
    request: StructuredGenerationRequest<T>,
  ): Promise<StructuredGenerationResult<T>>;
  embed(texts: string[], model?: string): Promise<number[][]>;
}

/**
 * JSON Schema passed to Ollama `format` parameter to enforce token-level grammar constraints.
 */
export const CHUNK_EXTRACTION_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    actors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          actorType: { type: 'string', enum: ['ROLE', 'DEPARTMENT', 'SYSTEM', 'EXTERNAL'] },
          responsibilities: { type: 'string' },
          groundingType: {
            type: 'string',
            enum: ['EXPLICIT', 'INFERRED', 'SUGGESTED', 'MISSING_UNCLEAR'],
          },
          quote: { type: 'string' },
        },
        required: ['name', 'actorType', 'groundingType'],
      },
    },
    processes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          groundingType: {
            type: 'string',
            enum: ['EXPLICIT', 'INFERRED', 'SUGGESTED', 'MISSING_UNCLEAR'],
          },
          quote: { type: 'string' },
        },
        required: ['name', 'groundingType'],
      },
    },
    businessRules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          statement: { type: 'string' },
          conditionText: { type: 'string' },
          approvalThreshold: { type: 'string' },
          processName: { type: 'string' },
          groundingType: {
            type: 'string',
            enum: ['EXPLICIT', 'INFERRED', 'SUGGESTED', 'MISSING_UNCLEAR'],
          },
          quote: { type: 'string' },
        },
        required: ['statement', 'groundingType'],
      },
    },
    requirements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          requirementType: {
            type: 'string',
            enum: [
              'BUSINESS',
              'FUNCTIONAL',
              'NON_FUNCTIONAL',
              'DATA',
              'INTEGRATION',
              'VALIDATION',
            ],
          },
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
          groundingType: {
            type: 'string',
            enum: ['EXPLICIT', 'INFERRED', 'SUGGESTED', 'MISSING_UNCLEAR'],
          },
          actorName: { type: 'string' },
          processName: { type: 'string' },
          confidence: { type: 'number' },
          quote: { type: 'string' },
        },
        required: ['title', 'description', 'requirementType', 'priority', 'groundingType'],
      },
    },
    clarifications: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          question: { type: 'string' },
          severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
          quote: { type: 'string' },
        },
        required: ['title', 'question', 'severity'],
      },
    },
  },
  required: ['actors', 'processes', 'businessRules', 'requirements', 'clarifications'],
};
