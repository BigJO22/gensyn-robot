import type { Market } from '../markets';
import type { Evidence } from '../submit';

type BallotEvent = {
  id: number;
  pos: string;
  time: string;
  balloter: string;
};

function parseTimestamp(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;

  const normalized = /Z|[+-]\d{2}:?\d{2}$/.test(value)
    ? value
    : `${value}Z`;

  const timestamp = Date.parse(normalized);

  return Number.isFinite(timestamp) ? timestamp : null;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: {
      'user-agent': 'catalyst-evidence-agent',
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    throw new Error(`IETF Datatracker returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.includes('json')) {
    throw new Error('IETF Datatracker returned a non-JSON response');
  }

  return response.json();
}

export async function ietfEvidence(
  m: Market
): Promise<Evidence | null> {
  const documentMatch = m.question.match(/\b(draft-[a-z0-9-]+)\b/i);

  if (!documentMatch) return null;

  const doc = documentMatch[1].toLowerCase();

  const afterMatch = m.resolutionCriteria.match(
    /strictly after (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/i
  );

  const after = afterMatch?.[1];

  const cutoff = after ? Date.parse(after) : null;

  if (after && !Number.isFinite(cutoff)) {
    throw new Error('Invalid IETF ballot cutoff timestamp');
  }

  const apiUrl = new URL(
    'https://datatracker.ietf.org/api/v1/doc/ballotpositiondocevent/'
  );

  apiUrl.searchParams.set('doc__name', doc);
  apiUrl.searchParams.set('limit', '100');
  apiUrl.searchParams.set('format', 'json');

  const response = await fetchJson(apiUrl.toString());

  if (!response || typeof response !== 'object') {
    throw new Error('Unexpected IETF ballot API response');
  }

  const objects = (response as { objects?: unknown }).objects;

  if (!Array.isArray(objects)) {
    throw new Error('IETF ballot API response has no valid objects list');
  }

  const events = (objects as BallotEvent[])
    .filter((event) =>
      event &&
      Number.isSafeInteger(event.id) &&
      typeof event.pos === 'string' &&
      typeof event.time === 'string' &&
      typeof event.balloter === 'string'
    )
    .map((event) => ({
      ...event,
      timestamp: parseTimestamp(event.time),
    }))
    .filter((event) => event.timestamp !== null)
    .filter((event) =>
      event.pos.toLowerCase().includes('/discuss/')
    )
    .filter((event) =>
      cutoff === null || event.timestamp! > cutoff
    )
    .sort((a, b) => a.timestamp! - b.timestamp!);

  const discuss = events[0];

  if (!discuss) {
    console.log(`👀 IETF: no qualifying DISCUSS ballot found for ${doc}`);
    return null;
  }

  let who = 'an IESG member';

  try {
    const personUrl = new URL(
      discuss.balloter,
      'https://datatracker.ietf.org'
    );

    if (personUrl.hostname !== 'datatracker.ietf.org') {
      throw new Error('Unexpected ballot person URL');
    }

    personUrl.searchParams.set('format', 'json');

    const personResponse = await fetchJson(personUrl.toString());

    if (
      personResponse &&
      typeof personResponse === 'object' &&
      typeof (personResponse as { name?: unknown }).name === 'string'
    ) {
      who = (personResponse as { name: string }).name;
    }
  } catch {
    console.log('ℹ️ IETF: ballot found, but member name could not be retrieved');
  }

  const ballotPage =
    `https://datatracker.ietf.org/doc/${doc}/ballot/`;

  const now = new Date().toISOString();

  return {
    market: m.address,
    question: m.question,
    side: 'yes',
    key: `discuss:${discuss.id}`,

    note:
      `As of ${now} UTC, the IETF Datatracker API records a DISCUSS ` +
      `ballot position on ${doc}. The recorded ballot event is dated ` +
      `${discuss.time}. The associated member is identified as ${who}. ` +
      `The market asks whether an IESG member records a DISCUSS position ` +
      `on this draft. The recorded event meets the extracted ballot ` +
      `and date conditions.`,

    links: [ballotPage],
  };
}