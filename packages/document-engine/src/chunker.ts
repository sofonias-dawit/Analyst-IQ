import type { SourceReference } from '@analystiq/shared';
import type { ParsedSegment } from './parsers';

export interface DocumentChunkDraft {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageStart: number | null;
  pageEnd: number | null;
  headingPath: string[];
  paragraphIndex: number | null;
  sourceRef: SourceReference;
}

export interface ChunkOptions {
  targetTokens?: number;
  overlapTokens?: number;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function formatSourceLabel(
  pageStart: number | null,
  pageEnd: number | null,
  headingPath: string[],
  paragraphIndex: number | null,
): string {
  if (pageStart !== null) {
    return pageEnd !== null && pageEnd !== pageStart
      ? `Pages ${pageStart}–${pageEnd}`
      : `Page ${pageStart}`;
  }
  if (headingPath.length > 0) {
    const tail = headingPath[headingPath.length - 1];
    return paragraphIndex !== null ? `${tail} · ¶${paragraphIndex}` : tail;
  }
  if (paragraphIndex !== null) {
    return `Paragraph ${paragraphIndex}`;
  }
  return 'Document';
}

/**
 * Structure-aware chunker preserving exact PDF page ranges and DOCX heading/paragraph anchors.
 */
export function chunkSegments(
  segments: ParsedSegment[],
  options: ChunkOptions = {},
): DocumentChunkDraft[] {
  const targetTokens = options.targetTokens ?? 700;
  const chunks: DocumentChunkDraft[] = [];

  let bufferTexts: string[] = [];
  let bufferTokens = 0;
  let pageStart: number | null = null;
  let pageEnd: number | null = null;
  let headingPath: string[] = [];
  let firstParagraph: number | null = null;

  const flush = () => {
    if (bufferTexts.length === 0) return;
    const content = bufferTexts.join('\n\n').trim();
    if (!content) return;

    const label = formatSourceLabel(pageStart, pageEnd, headingPath, firstParagraph);
    chunks.push({
      chunkIndex: chunks.length,
      content,
      tokenCount: estimateTokens(content),
      pageStart,
      pageEnd,
      headingPath: [...headingPath],
      paragraphIndex: firstParagraph,
      sourceRef: {
        label,
        excerpt: content.slice(0, 220),
        ...(pageStart !== null ? { pageStart } : {}),
        ...(pageEnd !== null ? { pageEnd } : {}),
        ...(headingPath.length > 0 ? { headingPath: [...headingPath] } : {}),
        ...(firstParagraph !== null ? { paragraphIndex: firstParagraph } : {}),
      },
    });

    bufferTexts = [];
    bufferTokens = 0;
    pageStart = null;
    pageEnd = null;
    headingPath = [];
    firstParagraph = null;
  };

  for (const seg of segments) {
    const segTokens = estimateTokens(seg.text);

    // Flush before crossing into a significantly larger chunk so anchors remain tight.
    if (bufferTexts.length > 0 && bufferTokens + segTokens > targetTokens) {
      flush();
    }

    if (seg.pageNumber !== undefined) {
      if (pageStart === null) pageStart = seg.pageNumber;
      pageEnd = seg.pageNumber;
    }
    if (seg.headingPath && seg.headingPath.length > 0 && headingPath.length === 0) {
      headingPath = [...seg.headingPath];
    }
    if (seg.paragraphIndex !== undefined && firstParagraph === null) {
      firstParagraph = seg.paragraphIndex;
    }

    bufferTexts.push(seg.text);
    bufferTokens += segTokens;
  }

  flush();
  return chunks;
}
