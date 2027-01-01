import { FileFormat } from '@analystiq/shared';

export class InvalidDocumentFileError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'InvalidDocumentFileError';
  }
}

export interface ValidatedFileMeta {
  fileFormat: FileFormat;
  mimeType: string;
  extension: string;
}

const ALLOWED_EXTENSIONS = new Map<string, { format: FileFormat; mime: string }>([
  ['.pdf', { format: FileFormat.PDF, mime: 'application/pdf' }],
  [
    '.docx',
    {
      format: FileFormat.DOCX,
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  ],
  ['.txt', { format: FileFormat.TXT, mime: 'text/plain' }],
]);

const PDF_MAGIC = Buffer.from('%PDF-');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

/**
 * Validates extension, file size, magic bytes, and basic ZIP-bomb indicators for DOCX files.
 * Never trusts client-supplied Content-Type alone.
 */
export function validateUploadedFile(
  filename: string,
  buffer: Buffer,
  maxBytes: number,
): ValidatedFileMeta {
  if (buffer.length === 0) {
    throw new InvalidDocumentFileError('EMPTY_FILE', 'Uploaded file is empty.');
  }
  if (buffer.length > maxBytes) {
    throw new InvalidDocumentFileError(
      'FILE_TOO_LARGE',
      `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    );
  }

  const extension = getExtension(filename);
  const spec = ALLOWED_EXTENSIONS.get(extension);
  if (!spec) {
    throw new InvalidDocumentFileError(
      'UNSUPPORTED_FILE_TYPE',
      'Only PDF (.pdf), Word (.docx), and plain text (.txt) files are supported.',
    );
  }

  if (spec.format === FileFormat.PDF) {
    if (buffer.length < 5 || !buffer.subarray(0, 5).equals(PDF_MAGIC)) {
      throw new InvalidDocumentFileError(
        'INVALID_PDF_SIGNATURE',
        'File contents do not match a valid PDF header.',
      );
    }
  } else if (spec.format === FileFormat.DOCX) {
    if (buffer.length < 4 || !buffer.subarray(0, 4).equals(ZIP_MAGIC)) {
      throw new InvalidDocumentFileError(
        'INVALID_DOCX_SIGNATURE',
        'File contents do not match a valid Word (.docx) archive.',
      );
    }
    assertSafeDocxArchive(buffer);
  } else if (spec.format === FileFormat.TXT) {
    // Reject binary content disguised as plain text.
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    if (sample.includes(0x00)) {
      throw new InvalidDocumentFileError(
        'INVALID_TEXT_FILE',
        'Plain text file appears to contain binary data.',
      );
    }
  }

  return {
    fileFormat: spec.format,
    mimeType: spec.mime,
    extension,
  };
}

/**
 * Inspects ZIP local file headers to verify OOXML marker presence and guard against
 * extreme compression ratios (ZIP bombs) without loading huge inflated streams into memory.
 */
function assertSafeDocxArchive(buffer: Buffer): void {
  const MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
  const MAX_COMPRESSION_RATIO = 50;
  let totalUncompressed = 0;
  let hasContentTypes = false;
  let offset = 0;

  while (offset + 30 <= buffer.length) {
    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;

    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);

    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buffer.length) break;

    const entryName = buffer.subarray(nameStart, nameEnd).toString('utf8');
    if (entryName === '[Content_Types].xml') {
      hasContentTypes = true;
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new InvalidDocumentFileError(
        'DOCX_DECOMPRESSION_LIMIT',
        'Word document expands beyond the safe size limit.',
      );
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO) {
      throw new InvalidDocumentFileError(
        'DOCX_SUSPICIOUS_COMPRESSION',
        'Word document rejected due to suspicious compression ratio.',
      );
    }

    offset = nameEnd + extraLen + compressedSize;
  }

  if (!hasContentTypes) {
    throw new InvalidDocumentFileError(
      'INVALID_DOCX_STRUCTURE',
      'Archive does not appear to be a valid OOXML Word (.docx) document.',
    );
  }
}

export function sanitizeDownloadFilename(original: string): string {
  return original
    .replace(/[\\/:*?"<>|\r\n]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180) || 'document';
}
