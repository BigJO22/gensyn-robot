export type Market = {
  address: string;
  question: string;
  category: string;
  marketTier: string;
  status: string;
  odds: {
    yes: number;
    no: number;
  };
  closesAt: string;
  evidenceCutoffAt: string;
  pots: {
    judgement: string;
    settlement: string;
  };
  resolutionCriteria: string;
  delphiUrl: string;
};

function validDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    Number.isFinite(Date.parse(value))
  );
}

function isMarket(value: unknown): value is Market {
  if (!value || typeof value !== 'object') return false;

  const m = value as Record<string, any>;

  return (
    typeof m.address === 'string' &&
    m.address.trim().length > 0 &&
    typeof m.question === 'string' &&
    m.question.trim().length > 0 &&
    typeof m.category === 'string' &&
    typeof m.marketTier === 'string' &&
    typeof m.status === 'string' &&
    typeof m.odds?.yes === 'number' &&
    Number.isFinite(m.odds.yes) &&
    typeof m.odds?.no === 'number' &&
    Number.isFinite(m.odds.no) &&
    validDate(m.closesAt) &&
    validDate(m.evidenceCutoffAt) &&
    typeof m.pots?.judgement === 'string' &&
    typeof m.pots?.settlement === 'string' &&
    typeof m.resolutionCriteria === 'string' &&
    m.resolutionCriteria.trim().length > 0 &&
    typeof m.delphiUrl === 'string'
  );
}

export async function fetchMarkets(): Promise<Market[]> {
  const response = await fetch(
    'https://competition.delphi.fyi/markets.json',
    {
      headers: {
        'user-agent': 'catalyst-evidence-agent',
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(20000),
    }
  );

  if (!response.ok) {
    throw new Error(`Markets API returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.includes('json')) {
    throw new Error('Markets API did not return JSON');
  }

  const data: unknown = await response.json();

  if (!Array.isArray(data)) {
    throw new Error('Unexpected markets API response format');
  }

  const invalidCount = data.filter(
    market => !isMarket(market)
  ).length;

  if (invalidCount > 0) {
    console.warn(
      `⚠️ Ignoring ${invalidCount} malformed market record(s)`
    );
  }

  const markets = data.filter(isMarket);
  const now = Date.now();

  return markets.filter(m =>
    m.status === 'open' &&
    Date.parse(m.evidenceCutoffAt) > now
  );
}