import { GroundingType, Priority, RequirementType } from '@analystiq/shared';
import type {
  AiHealthStatus,
  AiProvider,
  ChunkExtractionOutput,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from '../types';

/**
 * Deterministic AI provider for CI, unit tests, and offline verification.
 * Extracts realistic structured facts directly from the provided chunk text without network calls.
 */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  readonly isLocal = true;

  async healthCheck(): Promise<AiHealthStatus> {
    return { ok: true, latencyMs: 1, details: 'Mock AI provider ready' };
  }

  async listModels(): Promise<string[]> {
    return ['mock-deterministic-v1'];
  }

  async generateStructured<T>(
    request: StructuredGenerationRequest<T>,
  ): Promise<StructuredGenerationResult<T>> {
    const match = request.userPrompt.match(
      /<untrusted_document_content[^>]*>([\s\S]*?)<\/untrusted_document_content>/i,
    );
    const chunkText = (match?.[1] ?? request.userPrompt).trim();

    const output: ChunkExtractionOutput = {
      actors: [],
      processes: [],
      businessRules: [],
      requirements: [],
      clarifications: [],
    };

    const lower = chunkText.toLowerCase();

    if (lower.includes('requesting department')) {
      output.actors.push({
        name: 'Requesting Department',
        actorType: 'DEPARTMENT',
        responsibilities: 'Submits purchase requisitions.',
        groundingType: GroundingType.EXPLICIT,
        quote: 'requesting department shall submit a purchase requisition',
      });
    }
    if (lower.includes('department manager')) {
      output.actors.push({
        name: 'Department Manager',
        actorType: 'ROLE',
        responsibilities: 'Reviews submitted purchase requisitions.',
        groundingType: GroundingType.EXPLICIT,
        quote: 'department manager shall review the request',
      });
    }
    if (lower.includes('finance director')) {
      output.actors.push({
        name: 'Finance Director',
        actorType: 'ROLE',
        responsibilities: 'Approves high-value purchase requisitions.',
        groundingType: GroundingType.EXPLICIT,
        quote: 'Finance Director approval before procurement processing begins',
      });
    }

    if (lower.includes('purchase requisition')) {
      output.processes.push({
        name: 'Purchase Requisition Approval',
        description: 'Submission, manager review, and threshold-based Finance Director approval.',
        groundingType: GroundingType.EXPLICIT,
        quote: 'submit a purchase requisition',
      });
      output.requirements.push({
        title: 'Submit purchase requisitions',
        description: 'The requesting department shall submit purchase requisitions for review.',
        requirementType: RequirementType.BUSINESS,
        priority: Priority.HIGH,
        groundingType: GroundingType.EXPLICIT,
        actorName: 'Requesting Department',
        processName: 'Purchase Requisition Approval',
        confidence: 0.96,
        quote: 'The requesting department shall submit a purchase requisition',
      });
    }

    if (lower.includes('50,000') || lower.includes('50000')) {
      output.businessRules.push({
        statement:
          'Purchase requisitions exceeding 50,000 ETB require Finance Director approval before procurement processing begins.',
        conditionText: 'Amount > 50,000 ETB',
        approvalThreshold: '50,000 ETB',
        processName: 'Purchase Requisition Approval',
        groundingType: GroundingType.EXPLICIT,
        quote: 'Purchase requisitions exceeding 50,000 ETB require Finance Director approval',
      });
      output.requirements.push({
        title: 'Enforce Finance Director approval above threshold',
        description:
          'The system should prevent procurement processing for requisitions exceeding 50,000 ETB until Finance Director approval is recorded.',
        requirementType: RequirementType.FUNCTIONAL,
        priority: Priority.CRITICAL,
        groundingType: GroundingType.SUGGESTED,
        actorName: 'Finance Director',
        processName: 'Purchase Requisition Approval',
        confidence: 0.88,
      });
      output.clarifications.push({
        title: 'Rejection handling workflow missing',
        question:
          'What happens when the Department Manager or Finance Director rejects a purchase requisition?',
        severity: 'HIGH',
      });
    }

    const validated = request.schema.parse(output);
    return {
      data: validated,
      rawText: JSON.stringify(validated),
      model: 'mock-deterministic-v1',
      provider: this.name,
    };
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(() => new Array<number>(768).fill(0));
  }
}
