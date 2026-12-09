import { z } from 'zod';
import { askJSON } from './llm';
import type { Market } from './markets';
import {
  bingNews,
  bingWeb,
  ddg,
  readPage,
  type Hit,
  type PageReadResult,
} from './search';
import { verifySource, type VerificationResult } from './verify';

export const Finding = z.object({
  found: z.boolean(),
  side: z.enum(['yes', 'no']).optional(),
  fact: z.string().optional(),
  factDate: z.string().optional(),
  sourceIndex: z.number().int().nonnegative().optional(),
  sourceUrl: z.string().optional(),
  sourceQuote: z.string().optional(),
  newProbabilityYes: z.number().min(0).max(1).optional(),
  whyNotPriced: z.string().optional(),
});

export type FindingT = z.infer<typeof Finding>;

const Queries = z.object({
  queries: z.array(z.string()).min(1).max(4),
});

export type ResearchSource = {
  position: number;
  title: string;
  url: string;
  date?: string;
  snippet?: string;
  retrieved: boolean;
  finalUrl: string;
  httpStatus: number | null;
  contentType: string;
  textLength: number;
  readReason: string;
  selected: boolean;
};

export type ResearchDetailedResult = {
  finding: FindingT;
  queries: string[];
  searchResultCount: number;
  sources: ResearchSource[];
  verification: VerificationResult | null;
  status: 'found' | 'no_finding' | 'error';
  reason: string;
};

function emptyResult(
  queries: string[],
  searchResultCount: number,
  sources: ResearchSource[],
  reason: string,
): ResearchDetailedResult {
  return {
    finding: { found: false },
    queries,
    searchResultCount,
    sources,
    verification: null,
    status: 'no_finding',
    reason,
  };
}

export async function researchDetailed(
  m: Market,
  avoid: string[] = [],
): Promise<ResearchDetailedResult> {
  let queries: string[] = [];
  let searchResultCount = 0;
  const sourceRecords: ResearchSource[] = [];

  try {
    // Step 1: Generate search queries.
    const generated = await askJSON(
`Write 3 short web search queries (max 8 words each) to find the LATEST news or official data
that would help decide this prediction market. Use names, places and dates from the question.
Market: ${m.question}
Rules: ${m.resolutionCriteria.slice(0, 1500)}
Return JSON: {"queries": ["...", "...", "..."]}`,
      Queries,
    );

    queries = generated.queries;

    console.log('  search queries:', queries);

    // Step 2: Search for evidence.
    const hits: Hit[] = [];

    for (const q of queries) {
      const results = await Promise.all([
        bingNews(q),
        bingWeb(q),
        ddg(q),
      ]);

      hits.push(...results.flat());
    }

    searchResultCount = hits.length;

    const seen = new Set<string>();

    const unique = hits
      .filter(h => {
        if (!h.url.startsWith('http') || seen.has(h.url)) {
          return false;
        }

        seen.add(h.url);
        return true;
      })
      .slice(0, 14);

    console.log(
      `  ${unique.length} unique search results, reading pages...`,
    );

    // Step 3: Read source pages and preserve retrieval results.
    const readableSources: {
      hit: Hit;
      page: PageReadResult;
      position: number;
    }[] = [];

    for (const [index, hit] of unique.entries()) {
      const page = await readPage(hit.url);

      const record: ResearchSource = {
        position: index,
        title: hit.title,
        url: hit.url,
        date: hit.date,
        snippet: hit.snippet,
        retrieved: page.ok,
        finalUrl: page.finalUrl,
        httpStatus: page.status,
        contentType: page.contentType,
        textLength: page.textLength,
        readReason: page.reason,
        selected: false,
      };

      sourceRecords.push(record);

      if (page.ok && page.text.length > 300) {
        readableSources.push({
          hit,
          page,
          position: index,
        });
      }

      if (readableSources.length >= 6) break;
    }

    console.log(
      `  read ${readableSources.length} pages successfully`,
    );

    if (!readableSources.length) {
      return emptyResult(
        queries,
        searchResultCount,
        sourceRecords,
        'No search result pages could be retrieved successfully.',
      );
    }

    // Step 4: Ask AI to identify a verifiable fact.
    const list = readableSources.map((s, i) =>
      `[${i}] ${s.hit.title}
URL: ${s.page.finalUrl}
Date: ${s.hit.date ?? 'unknown'}
TEXT: ${s.page.text}`,
    ).join('\n\n');

    const finding = await askJSON(
`You are an evidence researcher for a prediction market.
Today (UTC): ${new Date().toISOString()}
Market: ${m.question}
Rules: ${m.resolutionCriteria.slice(0, 1500)}
Current probability of YES: ${(m.odds.yes * 100).toFixed(1)}%

Using ONLY the SOURCES below, find ONE dated, verifiable FACT (not opinion, not a prediction)
that changes how likely YES is and that the market has probably NOT priced in yet.

${avoid.length
  ? 'Do NOT reuse these facts:\n- ' + avoid.join('\n- ')
  : ''}

Return JSON:
{"found": true or false,
 "side": "yes" or "no",
 "fact": "one sentence stating the fact",
 "factDate": "YYYY-MM-DD",
 "sourceIndex": number of the source used,
 "sourceQuote": "words copied EXACTLY from that source's TEXT (max 30 words)",
 "newProbabilityYes": 0 to 1,
 "whyNotPriced": "one sentence"}

If no source has a solid, new, relevant fact, return {"found": false}.

SOURCES:
${list}`,
      Finding,
    );

    if (!finding.found) {
      return emptyResult(
        queries,
        searchResultCount,
        sourceRecords,
        'Research completed, but no qualifying fact was identified.',
      );
    }

    // Step 5: Validate the selected source.
    if (
      finding.sourceIndex === undefined ||
      !Number.isInteger(finding.sourceIndex) ||
      !readableSources[finding.sourceIndex]
    ) {
      return emptyResult(
        queries,
        searchResultCount,
        sourceRecords,
        'The model returned an invalid source index.',
      );
    }

    if (!finding.sourceQuote?.trim()) {
      return emptyResult(
        queries,
        searchResultCount,
        sourceRecords,
        'The model did not provide a source quotation.',
      );
    }

    const selected = readableSources[finding.sourceIndex];

    const selectedRecord = sourceRecords.find(
      source => source.position === selected.position,
    );

    if (selectedRecord) {
      selectedRecord.selected = true;
    }

    // Step 6: Verify the quotation against the source.
    console.log(`  verifying source: ${selected.hit.url}`);

    const verification = await verifySource(
      selected.page.finalUrl,
      finding.sourceQuote,
    );

    if (!verification.ok) {
      return {
        finding: { found: false },
        queries,
        searchResultCount,
        sources: sourceRecords,
        verification,
        status: 'no_finding',
        reason: `Source verification failed: ${verification.reason}`,
      };
    }

    console.log(
      `  SOURCE VERIFIED: ${Math.round(
        (verification.matchRatio ?? 0) * 100,
      )}% quote match`,
    );

    finding.sourceUrl = verification.finalUrl;

    return {
      finding,
      queries,
      searchResultCount,
      sources: sourceRecords,
      verification,
      status: 'found',
      reason: 'A finding was identified and its source quotation passed verification.',
    };

  } catch (error) {
    const reason = error instanceof Error
      ? error.message
      : String(error);

    console.error('  RESEARCH ERROR:', reason);

    return {
      finding: { found: false },
      queries,
      searchResultCount,
      sources: sourceRecords,
      verification: null,
      status: 'error',
      reason,
    };
  }
}

// Backwards-compatible interface for existing callers.
export async function research(
  m: Market,
  avoid: string[] = [],
): Promise<FindingT> {
  const result = await researchDetailed(m, avoid);
  return result.finding;
}