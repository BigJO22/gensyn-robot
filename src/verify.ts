export type VerificationResult = {
  ok: boolean;
  finalUrl: string;
  reason: string;
  matchRatio?: number;
};

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKC')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^\p{L}\p{N}%.\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function verifySource(
  sourceUrl: string,
  quote: string,
): Promise<VerificationResult> {
  let url: URL;

  // Validate URL
  try {
    url = new URL(sourceUrl);

    if (!['http:', 'https:'].includes(url.protocol)) {
      return {
        ok: false,
        finalUrl: sourceUrl,
        reason: 'unsupported URL protocol',
      };
    }
  } catch {
    return {
      ok: false,
      finalUrl: sourceUrl,
      reason: 'invalid source URL',
    };
  }

  // Validate quote
  const normalizedQuote = normalizeText(quote);
  const words = normalizedQuote
    .split(' ')
    .filter(word => word.length > 3);

  if (words.length < 5) {
    return {
      ok: false,
      finalUrl: sourceUrl,
      reason: 'quote is too short to verify reliably',
    };
  }

  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Catalyst Evidence Agent)',
        Accept: 'text/html,application/xhtml+xml,text/plain',
      },
      signal: AbortSignal.timeout(20000),
    });

    const finalUrl = response.url || sourceUrl;

    if (!response.ok) {
      return {
        ok: false,
        finalUrl,
        reason: `page returned HTTP ${response.status}`,
      };
    }

    const contentType = response.headers.get('content-type') ?? '';

    if (
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml+xml') &&
      !contentType.includes('text/plain')
    ) {
      return {
        ok: false,
        finalUrl,
        reason: `unsupported page content type: ${contentType}`,
      };
    }

    const html = await response.text();

    if (!html.trim()) {
      return {
        ok: false,
        finalUrl,
        reason: 'source page is empty',
      };
    }

    const pageText = normalizeText(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' '),
    );

    const matchedWords = words.filter(word =>
      pageText.includes(word),
    ).length;

    const ratio = matchedWords / words.length;

    const ok = ratio >= 0.8;

    return {
      ok,
      finalUrl,
      matchRatio: ratio,
      reason: `${Math.round(ratio * 100)}% of quote words found on the source page`,
    };

  } catch (error) {
    return {
      ok: false,
      finalUrl: sourceUrl,
      reason: error instanceof Error
        ? error.message
        : String(error),
    };
  }
}