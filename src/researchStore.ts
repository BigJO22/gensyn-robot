import { db } from './db';
import type {
  FindingT,
  ResearchDetailedResult,
} from './research';

export type ResearchRun = {
  marketId: string;
  marketQuestion: string;
  finding: FindingT;
  status: 'found' | 'no_finding' | 'error';
  verification?: {
    ok: boolean;
    reason: string;
    matchRatio?: number;
  };
};

export type DetailedResearchRun = {
  marketId: string;
  marketQuestion: string;
  research: ResearchDetailedResult;
};

export function saveResearchRun(
  run: ResearchRun | DetailedResearchRun,
): void {
  const isDetailed = 'research' in run;

  const finding = isDetailed
    ? run.research.finding
    : run.finding;

  const status = isDetailed
    ? run.research.status
    : run.status;

  const verification = isDetailed
    ? run.research.verification
    : run.verification ?? null;

  const queries = isDetailed
    ? run.research.queries
    : [];

  const searchResultCount = isDetailed
    ? run.research.searchResultCount
    : 0;

  const reason = isDetailed
    ? run.research.reason
    : verification?.reason ?? '';

  const sources = isDetailed
    ? run.research.sources
    : [];

  const selectedSource = sources.find(source => source.selected);

  const rawData = isDetailed
    ? run.research
    : {
        finding,
        verification: verification ?? null,
      };

  const insertResult = db.prepare(`
    INSERT INTO research_runs (
      market_id,
      market_question,
      status,
      side,
      fact,
      fact_date,
      source_url,
      source_quote,
      new_probability_yes,
      why_not_priced,
      verification_ok,
      verification_reason,
      verification_final_url,
      match_ratio,
      queries_json,
      search_result_count,
      reason,
      raw_json
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    run.marketId,
    run.marketQuestion,
    status,
    finding.side ?? null,
    finding.fact ?? null,
    finding.factDate ?? null,
    finding.sourceUrl ?? null,
    finding.sourceQuote ?? null,
    finding.newProbabilityYes ?? null,
    finding.whyNotPriced ?? null,
    verification ? Number(verification.ok) : null,
    verification?.reason ?? null,
    selectedSource?.finalUrl ?? null,
    verification?.matchRatio ?? null,
    JSON.stringify(queries),
    searchResultCount,
    reason || null,
    JSON.stringify(rawData),
  );

  const researchRunId = Number(insertResult.lastInsertRowid);

  const insertSource = db.prepare(`
    INSERT INTO research_sources (
      research_run_id,
      position,
      title,
      url,
      published_date,
      snippet,
      retrieved,
      final_url,
      http_status,
      content_type,
      text_length,
      read_reason,
      selected
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const source of sources) {
    insertSource.run(
      researchRunId,
      source.position,
      source.title ?? null,
      source.url,
      source.date ?? null,
      source.snippet ?? null,
      Number(source.retrieved),
      source.finalUrl ?? null,
      source.httpStatus ?? null,
      source.contentType ?? null,
      source.textLength ?? 0,
      source.readReason ?? null,
      Number(source.selected),
    );
  }
}

export function getRecentResearch(limit = 50) {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));

  return db.prepare(`
    SELECT *
    FROM research_runs
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);
}