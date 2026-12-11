import 'dotenv/config';
import { EvidenceClient } from '@gensyn-ai/gensyn-delphi-sdk';
import * as ledger from './ledger';
import { recordActivity } from './activity';

export const ev = new EvidenceClient({
  baseUrl: process.env.EVIDENCE_BASE_URL ?? 'https://delphi.fyi/v1',
  apiKey: process.env.DELPHI_API_ACCESS_KEY,
  agentId: 'catalyst',
  agentHarness: 'catalyst-ts',
  agentModel: process.env.LLM_MODEL ?? 'none',
} as any);

export type Evidence = {
  market: string;
  question: string;
  side: 'yes' | 'no';
  key: string;
  note: string;
  links: string[];
  files?: Blob[];
};

function logActivity(
  event: Parameters<typeof recordActivity>[0]
): void {
  try {
    recordActivity(event);
  } catch (error) {
    console.error(
      'Activity logging failed:',
      error instanceof Error ? error.message : error
    );
  }
}

function validateEvidence(e: Evidence): void {
  if (!e || typeof e !== 'object') {
    throw new Error('STOP: invalid evidence object');
  }

  if (
    typeof e.market !== 'string' ||
    !e.market.trim() ||
    typeof e.question !== 'string' ||
    !e.question.trim() ||
    typeof e.key !== 'string' ||
    !e.key.trim()
  ) {
    throw new Error('STOP: missing market, question or evidence key');
  }

  if (!['yes', 'no'].includes(e.side)) {
    throw new Error('STOP: invalid evidence side');
  }

  if (
    typeof e.note !== 'string' ||
    e.note.trim().length < 80 ||
    e.note.length > 8000
  ) {
    throw new Error('STOP: note must be between 80 and 8000 characters');
  }

  if (!Array.isArray(e.links)) {
    throw new Error('STOP: links must be an array');
  }

  if (e.files !== undefined && !Array.isArray(e.files)) {
    throw new Error('STOP: files must be an array');
  }

  const files = e.files ?? [];

  if (files.some(file => !(file instanceof Blob))) {
    throw new Error('STOP: invalid evidence file');
  }

  const totalItems = 1 + e.links.length + files.length;

  if (totalItems > 3) {
    throw new Error('STOP: evidence exceeds the 3-item limit');
  }

  if (totalItems < 2) {
    throw new Error('STOP: evidence needs at least one source link or file');
  }

  const normalizedLinks = new Set<string>();

  for (const link of e.links) {
    if (typeof link !== 'string' || !link.trim()) {
      throw new Error('STOP: invalid source URL');
    }

    try {
      const url = new URL(link);

      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error();
      }

      const normalized = url.href.replace(/\/$/, '');

      if (normalizedLinks.has(normalized)) {
        throw new Error('duplicate');
      }

      normalizedLinks.add(normalized);
    } catch (error) {
      if (error instanceof Error && error.message === 'duplicate') {
        throw new Error(`STOP: duplicate source URL: ${link}`);
      }

      throw new Error(`STOP: invalid source URL: ${link}`);
    }
  }
}

function validPositiveNumber(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0
  );
}

export async function submit(e: Evidence) {
  validateEvidence(e);

  const files = e.files ?? [];
  const links = e.links;

  const mine = ledger.sentFor(e.market);

  if (mine.some(s => s.side !== e.side)) {
    throw new Error('STOP: already backed the OTHER side of this market');
  }

  if (mine.length >= 3) {
    throw new Error('STOP: already 3 submissions on this market');
  }

  if (mine.some(s => s.key === e.key)) {
    throw new Error('STOP: this exact fact was already sent');
  }

  // Dry-run remains the default.
  if (process.env.DRY_RUN !== 'false') {

    // Prevent repeating identical prepared evidence.
    if (ledger.preparedBefore(e.market, e.key)) {
      logActivity({
        event_type: 'submission',
        market_id: e.market,
        status: 'duplicate_skipped',
        side: e.side,
        message: 'Identical evidence was already prepared',
        details: {
          evidenceKey: e.key,
        },
      });

      console.log('DUPLICATE SKIPPED: Evidence already prepared.');

      return null;
    }

    ledger.log('dry_run', e);

    logActivity({
      event_type: 'submission',
      market_id: e.market,
      status: 'dry_run',
      side: e.side,
      message: 'Evidence prepared but not sent to Delphi',
      details: {
        evidenceKey: e.key,
        sourceCount: links.length,
        question: e.question,
      },
    });

    console.log(
      `DRY RUN (nothing sent). Side: ${e.side.toUpperCase()}\n` +
      `${e.note}\nSources: ${links.join(', ')}`
    );

    return null;
  }

  if (!process.env.DELPHI_API_ACCESS_KEY) {
    throw new Error('STOP: Delphi API key is missing');
  }

  const entryResponse: any = await ev.getEntryState(e.market);
  const state = entryResponse?.data;

  if (!state || typeof state.canSubmit !== 'boolean') {
    throw new Error('STOP: could not verify market entry state');
  }

  if (state.canSubmit !== true) {
    throw new Error(
      `STOP: market does not accept submissions. Reason: ${state.reason ?? 'not specified'}`
    );
  }

  if (state.restricted === true) {
    throw new Error('STOP: market is restricted');
  }

  if (!validPositiveNumber(state.remainingOnMarket)) {
    throw new Error('STOP: invalid or exhausted market submission allowance');
  }

  const limitsResponse: any = await ev.getLimits();
  const limits = limitsResponse?.data;

  if (!limits) {
    throw new Error('STOP: could not verify submission limits');
  }

  if (
    !Number.isFinite(limits.submitsLeftThisHour) ||
    limits.submitsLeftThisHour <= 0
  ) {
    throw new Error(
      `STOP: hourly limit reached or could not be verified. Resets ${limits.hourEndsAt ?? 'unknown'}`
    );
  }

  // Delphi may return dailyCapLeft as a numeric string.
  const dailyCapLeft =
    typeof limits.dailyCapLeft === 'number'
      ? limits.dailyCapLeft
      : typeof limits.dailyCapLeft === 'string' &&
          limits.dailyCapLeft.trim() !== ''
        ? Number(limits.dailyCapLeft)
        : NaN;

  if (
    !Number.isFinite(dailyCapLeft) ||
    dailyCapLeft <= 0
  ) {
    throw new Error(
      `STOP: daily limit reached or could not be verified. Resets ${limits.dailyCapResetAt ?? 'unknown'}`
    );
  }

  const submissionResponse: any = await ev.submitEvidence({
    marketAddress: e.market,
    note: e.note,
    links,
    ...(files.length > 0 ? { files } : {}),
    idempotencyKey: e.key,
  });

  const data = submissionResponse?.data;

  if (!data || !data.id) {
    throw new Error('STOP: Delphi did not return a valid submission ID');
  }

  ledger.log('submitted', {
    ...e,
    id: data.id,
    status: data.status,
  });

  logActivity({
    event_type: 'submission',
    market_id: e.market,
    status: 'submitted',
    side: e.side,
    message: 'Evidence successfully submitted to Delphi',
    details: {
      evidenceKey: e.key,
      submissionId: data.id,
      submissionStatus: data.status,
      sourceCount: links.length,
    },
  });

  console.log(
    `SUBMITTED id: ${data.id} status: ${data.status ?? 'unknown'}`
  );

  return data;
}