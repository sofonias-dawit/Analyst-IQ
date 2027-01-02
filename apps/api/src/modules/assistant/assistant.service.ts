import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  AskAssistantInput,
  AssistantAnswerResponse,
  AssistantCitation,
  AssistantMessageView,
  AssistantThreadSummary,
  SourceReference,
} from '@analystiq/shared';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'with', 'that', 'this', 'from', 'what', 'who', 'when',
  'where', 'which', 'how', 'does', 'have', 'has', 'about', 'into', 'your', 'our',
]);

function queryKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

export function scoreTextMatch(keywords: string[], candidateText: string): number {
  if (keywords.length === 0) return 0;
  const lower = candidateText.toLowerCase();
  let hits = 0;
  for (const kw of keywords) {
    if (lower.includes(kw)) hits += 1;
  }
  return hits / keywords.length;
}

export interface SearchableProjectItem {
  citation: AssistantCitation;
  text: string;
}

/**
 * Pure lexical retrieval & refusal gate (ready to fuse with pgvector cosine rank
 * once Ollama embeddings are live). Refuses strictly when no evidence matches.
 */
export function selectGroundedContext(
  question: string,
  items: SearchableProjectItem[],
  maxResults = 6,
): AssistantCitation[] {
  const keywords = queryKeywords(question);
  if (keywords.length === 0) return [];

  const scored = items
    .map((item) => ({ citation: item.citation, score: scoreTextMatch(keywords, item.text) }))
    .filter((entry) => entry.score >= 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);

  return scored.map((s) => s.citation);
}

@Injectable()
export class AssistantService {
  constructor(private readonly prisma: PrismaService) {}

  async listThreads(
    user: AuthenticatedUser,
    projectId: string,
  ): Promise<{ data: AssistantThreadSummary[] }> {
    const threads = await this.prisma.assistantThread.findMany({
      where: { projectId, userId: user.id },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { messages: true } } },
    });
    return {
      data: threads.map((t) => ({
        id: t.id,
        title: t.title,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        messageCount: t._count.messages,
      })),
    };
  }

  async getThreadMessages(
    user: AuthenticatedUser,
    projectId: string,
    threadId: string,
  ): Promise<{ data: AssistantMessageView[] }> {
    const thread = await this.prisma.assistantThread.findFirst({
      where: { id: threadId, projectId, userId: user.id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!thread) throw new NotFoundException('Assistant thread not found.');

    return {
      data: thread.messages.map((m) => ({
        id: m.id,
        role: m.role as 'USER' | 'ASSISTANT',
        content: m.content,
        citations: m.citations as unknown as AssistantCitation[],
        insufficientData: m.insufficientData,
        modelName: m.modelName,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Answers strictly using authorized project records with source citations.
   * Refuses cleanly if insufficient evidence exists (never invents company policies).
   */
  async ask(
    user: AuthenticatedUser,
    projectId: string,
    input: AskAssistantInput,
  ): Promise<AssistantAnswerResponse> {
    let threadId = input.threadId;
    if (threadId) {
      const existing = await this.prisma.assistantThread.findFirst({
        where: { id: threadId, projectId, userId: user.id },
      });
      if (!existing) throw new NotFoundException('Assistant thread not found.');
    } else {
      const created = await this.prisma.assistantThread.create({
        data: {
          projectId,
          userId: user.id,
          title: input.question.slice(0, 80),
        },
      });
      threadId = created.id;
    }

    const userMessage = await this.prisma.assistantMessage.create({
      data: {
        threadId,
        role: 'USER',
        content: input.question,
        citations: [],
        insufficientData: false,
      },
    });

    // Strict project-scoped data retrieval (SQL WHERE projectId = $1).
    const [requirements, rules, actors, findings, chunks] = await Promise.all([
      this.prisma.requirement.findMany({
        where: { projectId },
        include: { sources: { include: { document: { select: { title: true } } }, take: 1 } },
      }),
      this.prisma.businessRule.findMany({ where: { projectId } }),
      this.prisma.businessActor.findMany({ where: { projectId } }),
      this.prisma.analysisFinding.findMany({ where: { projectId } }),
      this.prisma.documentChunk.findMany({
        where: { projectId },
        take: 100,
        include: { documentVersion: { include: { document: { select: { id: true, title: true } } } } },
      }),
    ]);

    const pool: SearchableProjectItem[] = [
      ...rules.map((r) => {
        const ref = r.sourceRef as unknown as SourceReference | null;
        return {
          text: `${r.code} ${r.statement} ${r.conditionText ?? ''} ${r.approvalThreshold ?? ''}`,
          citation: {
            type: 'BUSINESS_RULE' as const,
            code: r.code,
            title: `Business Rule ${r.code}`,
            sourceLabel: ref?.label ?? 'Document',
            excerpt: r.statement,
          },
        };
      }),
      ...requirements.map((r) => {
        const src = r.sources[0];
        const ref = src?.sourceRef as unknown as SourceReference | undefined;
        return {
          text: `${r.code} ${r.title} ${r.description} ${r.status} ${r.groundingType}`,
          citation: {
            type: 'REQUIREMENT' as const,
            code: r.code,
            title: `${r.code}: ${r.title} (${r.status})`,
            sourceLabel: src ? `${src.document.title} · ${ref?.label ?? ''}` : r.origin,
            excerpt: r.description,
            documentId: src?.documentId,
            chunkId: src?.chunkId ?? undefined,
          },
        };
      }),
      ...actors.map((a) => ({
        text: `${a.code} ${a.name} ${a.actorType} ${a.responsibilities ?? ''}`,
        citation: {
          type: 'ACTOR' as const,
          code: a.code,
          title: `${a.name} (${a.actorType})`,
          sourceLabel: 'Project Actors',
          excerpt: a.responsibilities ?? `${a.name} is a documented project actor.`,
        },
      })),
      ...findings.map((f) => ({
        text: `${f.code} ${f.findingType} ${f.title} ${f.description} ${f.status}`,
        citation: {
          type: 'FINDING' as const,
          code: f.code,
          title: `${f.code}: ${f.title}`,
          sourceLabel: `${f.findingType} · ${f.status}`,
          excerpt: f.description,
        },
      })),
      ...chunks.map((c) => {
        const ref = c.sourceRef as unknown as SourceReference;
        return {
          text: c.content,
          citation: {
            type: 'DOCUMENT_CHUNK' as const,
            title: c.documentVersion.document.title,
            sourceLabel: ref.label,
            excerpt: c.content.slice(0, 260),
            documentId: c.documentVersion.document.id,
            chunkId: c.id,
          },
        };
      }),
    ];

    const citations = selectGroundedContext(input.question, pool, 6);
    const insufficientData = citations.length === 0;

    const replyText = insufficientData
      ? 'Insufficient information found in the authorized project documents to answer this question. Please upload the relevant policy/manual or clarify the question.'
      : [
          'Based strictly on authorized records in this project:',
          ...citations.map(
            (c, i) => `${i + 1}. **${c.title}** (${c.sourceLabel}): ${c.excerpt}`,
          ),
          '',
          '_All statements above cite authorized project records directly. Items not confirmed in the source remain open for analyst review._',
        ].join('\n');

    const assistantMessage = await this.prisma.assistantMessage.create({
      data: {
        threadId,
        role: 'ASSISTANT',
        content: replyText,
        citations: citations as object,
        insufficientData,
        modelName: 'grounded-retrieval-v1',
      },
    });

    await this.prisma.assistantThread.update({
      where: { id: threadId },
      data: { updatedAt: new Date() },
    });

    return {
      threadId,
      userMessage: {
        id: userMessage.id,
        role: 'USER',
        content: userMessage.content,
        citations: [],
        insufficientData: false,
        modelName: null,
        createdAt: userMessage.createdAt.toISOString(),
      },
      assistantMessage: {
        id: assistantMessage.id,
        role: 'ASSISTANT',
        content: assistantMessage.content,
        citations,
        insufficientData,
        modelName: assistantMessage.modelName,
        createdAt: assistantMessage.createdAt.toISOString(),
      },
    };
  }
}
