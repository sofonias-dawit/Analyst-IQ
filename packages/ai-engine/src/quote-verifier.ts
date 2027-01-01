import { GroundingType } from '@analystiq/shared';

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface QuoteVerificationResult {
  verified: boolean;
  overlapRatio: number;
}

/**
 * Verifies that an LLM-supplied supporting quote genuinely appears in the source chunk.
 * Exact normalized substring match passes immediately; otherwise checks token overlap >= 0.85.
 */
export function verifyQuoteInChunk(
  quote: string | undefined,
  chunkContent: string,
): QuoteVerificationResult {
  if (!quote || quote.trim().length < 5) {
    return { verified: false, overlapRatio: 0 };
  }

  const normQuote = normalize(quote);
  const normChunk = normalize(chunkContent);

  if (!normQuote || !normChunk) {
    return { verified: false, overlapRatio: 0 };
  }

  if (normChunk.includes(normQuote)) {
    return { verified: true, overlapRatio: 1 };
  }

  const quoteTokens = normQuote.split(' ').filter((t) => t.length > 2);
  if (quoteTokens.length === 0) {
    return { verified: false, overlapRatio: 0 };
  }

  const chunkTokenSet = new Set(normChunk.split(' '));
  let matched = 0;
  for (const token of quoteTokens) {
    if (chunkTokenSet.has(token)) {
      matched += 1;
    }
  }
  const overlapRatio = matched / quoteTokens.length;
  return {
    verified: overlapRatio >= 0.85,
    overlapRatio,
  };
}

/**
 * Anti-hallucination invariant: never allow an item tagged EXPLICIT to stand unverified.
 * Downgrades unverified EXPLICIT findings to INFERRED for explicit analyst scrutiny.
 */
export function enforceGroundingHonesty(
  groundingType: GroundingType,
  quote: string | undefined,
  chunkContent: string,
): { groundingType: GroundingType; quoteVerified: boolean } {
  const { verified } = verifyQuoteInChunk(quote, chunkContent);
  if (groundingType === GroundingType.EXPLICIT && !verified) {
    return { groundingType: GroundingType.INFERRED, quoteVerified: false };
  }
  return { groundingType, quoteVerified: verified };
}
