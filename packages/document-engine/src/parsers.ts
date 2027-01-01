import { FileFormat } from '@analystiq/shared';

export class DocumentParseError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DocumentParseError';
  }
}

export interface ParsedSegment {
  text: string;
  pageNumber?: number;
  headingPath?: string[];
  paragraphIndex?: number;
}

export interface ParsedDocument {
  fileFormat: FileFormat;
  pageCount: number | null;
  segments: ParsedSegment[];
}

export async function parseDocumentBuffer(
  fileFormat: FileFormat,
  buffer: Buffer,
): Promise<ParsedDocument> {
  switch (fileFormat) {
    case FileFormat.PDF:
      return parsePdf(buffer);
    case FileFormat.DOCX:
      return parseDocx(buffer);
    case FileFormat.TXT:
      return parseTxt(buffer);
    default:
      throw new DocumentParseError('UNSUPPORTED_FORMAT', `Unsupported format: ${String(fileFormat)}`);
  }
}

async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  // Dynamic import keeps CommonJS runtime compatible with ESM-only unpdf package.
  const unpdf = await import('unpdf');
  const pdf = await unpdf.getDocumentProxy(new Uint8Array(buffer));
  const { totalPages, text: pageTexts } = await unpdf.extractText(pdf, { mergePages: false });

  const segments: ParsedSegment[] = [];
  let totalChars = 0;

  for (let i = 0; i < pageTexts.length; i += 1) {
    const cleaned = pageTexts[i].replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
    if (cleaned.length > 0) {
      totalChars += cleaned.length;
      segments.push({ text: cleaned, pageNumber: i + 1 });
    }
  }

  // Detect scanned image-only PDFs early rather than sending blank noise to the LLM.
  if (totalPages > 0 && totalChars / totalPages < 25) {
    throw new DocumentParseError(
      'SCANNED_PDF_UNSUPPORTED',
      'This PDF appears to be scanned/image-only with insufficient selectable text. OCR support is planned for a future release.',
    );
  }

  return { fileFormat: FileFormat.PDF, pageCount: totalPages, segments };
}

async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  const mammoth = await import('mammoth');
  const htmlResult = await mammoth.convertToHtml({ buffer });
  const segments = parseMammothHtmlIntoSegments(htmlResult.value);

  if (segments.length === 0) {
    throw new DocumentParseError('EMPTY_DOCUMENT', 'No readable text could be extracted from this Word document.');
  }

  return { fileFormat: FileFormat.DOCX, pageCount: null, segments };
}

/**
 * Walks simple HTML emitted by mammoth (h1–h6, p, li) to retain headingPath & paragraphIndex
 * because DOCX files do not store fixed page numbers reliably across viewers.
 */
export function parseMammothHtmlIntoSegments(html: string): ParsedSegment[] {
  const blockRegex = /<(h[1-6]|p|li|td|th)[^>]*>([\s\S]*?)<\/\1>/gi;
  const headingStack: string[] = [];
  const segments: ParsedSegment[] = [];
  let paragraphIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    const text = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    if (tag.startsWith('h')) {
      const level = Number(tag.slice(1));
      headingStack.length = Math.max(0, level - 1);
      headingStack[level - 1] = text;
      segments.push({
        text,
        headingPath: headingStack.filter(Boolean),
        paragraphIndex: ++paragraphIndex,
      });
    } else {
      segments.push({
        text,
        headingPath: headingStack.filter(Boolean),
        paragraphIndex: ++paragraphIndex,
      });
    }
  }

  return segments;
}

export function parseTxt(buffer: Buffer): ParsedDocument {
  const content = buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
  if (!content) {
    throw new DocumentParseError('EMPTY_DOCUMENT', 'Text file contains no readable content.');
  }

  const paragraphs = content
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  return {
    fileFormat: FileFormat.TXT,
    pageCount: null,
    segments: paragraphs.map((text, idx) => ({ text, paragraphIndex: idx + 1 })),
  };
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}
