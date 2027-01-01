import { FileFormat } from '@analystiq/shared';
import { chunkSegments } from './chunker';
import {
  InvalidDocumentFileError,
  sanitizeDownloadFilename,
  validateUploadedFile,
} from './file-validator';
import { parseMammothHtmlIntoSegments, parseTxt } from './parsers';

describe('@analystiq/document-engine', () => {
  describe('file-validator', () => {
    it('accepts valid PDF magic bytes and rejects spoofed executables', () => {
      const validPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj');
      const meta = validateUploadedFile('manual.pdf', validPdf, 1024 * 1024);
      expect(meta.fileFormat).toBe(FileFormat.PDF);

      const spoofed = Buffer.from('MZ\x90\x00ThisIsAnExe');
      expect(() => validateUploadedFile('manual.pdf', spoofed, 1024 * 1024)).toThrow(
        InvalidDocumentFileError,
      );
    });

    it('rejects unsupported extensions and oversized files', () => {
      expect(() =>
        validateUploadedFile('script.sh', Buffer.from('#!/bin/sh'), 1024),
      ).toThrow(/supported/i);

      expect(() =>
        validateUploadedFile('big.txt', Buffer.alloc(2048, 'a'), 1024),
      ).toThrow(/size/i);
    });

    it('rejects binary content disguised as .txt', () => {
      expect(() =>
        validateUploadedFile('fake.txt', Buffer.from([0x41, 0x00, 0x42]), 1024),
      ).toThrow(/binary/i);
    });

    it('sanitizes download filenames against path traversal and CRLF', () => {
      expect(sanitizeDownloadFilename('../../evil\r\n"file".pdf')).not.toMatch(/[\\/"\r\n]/);
    });
  });

  describe('parsers & chunker', () => {
    it('preserves headingPath and paragraphIndex from DOCX HTML output', () => {
      const html =
        '<h1>Procurement Manual</h1><h2>2.1 Approvals</h2><p>Requisitions above 50,000 ETB require Finance Director approval.</p>';
      const segments = parseMammothHtmlIntoSegments(html);
      expect(segments).toHaveLength(3);
      expect(segments[2].headingPath).toEqual(['Procurement Manual', '2.1 Approvals']);
      expect(segments[2].paragraphIndex).toBe(3);

      const chunks = chunkSegments(segments, { targetTokens: 200 });
      expect(chunks[0].sourceRef.label).toContain('Procurement Manual');
    });

    it('parses TXT paragraphs and chunks with PDF page labels', () => {
      const parsed = parseTxt(Buffer.from('First paragraph.\n\nSecond paragraph.'));
      expect(parsed.segments).toHaveLength(2);

      const pdfChunks = chunkSegments(
        [
          { text: 'Page 1 content.', pageNumber: 1 },
          { text: 'Page 2 content.', pageNumber: 2 },
        ],
        { targetTokens: 500 },
      );
      expect(pdfChunks[0].pageStart).toBe(1);
      expect(pdfChunks[0].pageEnd).toBe(2);
      expect(pdfChunks[0].sourceRef.label).toBe('Pages 1–2');
    });
  });
});
