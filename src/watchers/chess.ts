import type { Market } from '../markets';
import type { Evidence } from '../submit';

const UA = {
  'user-agent': 'catalyst-evidence-agent',
  accept: 'application/json, text/plain',
};

type Tour = {
  id: string;
  name: string;
  url: string;
};

type Game = {
  white: string;
  black: string;
  result: string;
  date: string;
};

async function fetchWithTimeout(url: string): Promise<Response> {
  return fetch(url, {
    headers: UA,
    signal: AbortSignal.timeout(20000),
  });
}

function validTour(value: unknown): value is Tour {
  if (!value || typeof value !== 'object') return false;

  const item = value as Record<string, unknown>;

  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.url === 'string'
  );
}

async function listTours(): Promise<Tour[]> {
  const tours = new Map<string, Tour>();

  const collect = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;

    const item = value as Record<string, unknown>;
    const tour = item.tour;

    if (tour && typeof tour === 'object') {
      const candidate = tour as Record<string, unknown>;

      if (
        typeof candidate.id === 'string' &&
        typeof candidate.name === 'string'
      ) {
        const id = candidate.id;

        tours.set(id, {
          id,
          name: candidate.name,
          url:
            typeof candidate.url === 'string'
              ? candidate.url
              : `https://lichess.org/broadcast/-/${id}`,
        });
      }
    }

    Object.values(item).forEach(collect);
  };

  const urls = [
    'https://lichess.org/api/broadcast/top',
    'https://lichess.org/api/broadcast/top?page=2',
    ...[
      'Gukesh Sindarov',
      'World Championship Match',
      'FIDE World Championship',
    ].map(
      (query) =>
        `https://lichess.org/api/broadcast/search?q=${encodeURIComponent(query)}`
    ),
  ];

  for (const url of urls) {
    try {
      const response = await fetchWithTimeout(url);

      if (!response.ok) continue;

      collect(await response.json());
    } catch {
      // Continue checking other broadcast sources.
    }
  }

  return [...tours.values()].filter(
    (tour) =>
      !/women|junior|senior|rapid|blitz|candidates|freestyle|total chess/i.test(
        tour.name
      )
  );
}

async function readGames(id: string): Promise<Game[]> {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new Error('Invalid Lichess tournament ID');
  }

  const url = `https://lichess.org/api/broadcast/${id}.pgn`;

  const response = await fetchWithTimeout(url);

  if (!response.ok) {
    throw new Error(`Lichess PGN API returned HTTP ${response.status}`);
  }

  const pgn = await response.text();

  if (!pgn.trim()) return [];

  const blocks = pgn.split(/\n\s*\n(?=\[Event )/);

  const games: Game[] = [];

  for (const block of blocks) {
    const tag = (name: string): string => {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      return (
        block.match(
          new RegExp(`\\[${escaped} "([^"]*)"\\]`)
        )?.[1] ?? ''
      );
    };

    const game: Game = {
      white: tag('White'),
      black: tag('Black'),
      result: tag('Result'),
      date: tag('Date'),
    };

    const players = `${game.white} ${game.black}`;

    if (
      /Sindarov/i.test(players) &&
      /Gukesh/i.test(players) &&
      ['1-0', '0-1', '1/2-1/2'].includes(game.result)
    ) {
      games.push(game);
    }
  }

  return games;
}

async function findMatch(): Promise<{
  tour: Tour;
  games: Game[];
} | null> {
  const configuredId = process.env.CHESS_TOUR_ID?.trim();

  if (configuredId) {
    const games = await readGames(configuredId);

    return {
      tour: {
        id: configuredId,
        name: 'Configured Gukesh–Sindarov tournament',
        url: `https://lichess.org/broadcast/-/${configuredId}`,
      },
      games,
    };
  }

  const tours = await listTours();

  console.log(
    `  [chess] checking ${tours.length} possible broadcasts`
  );

  const matches: {
    tour: Tour;
    games: Game[];
  }[] = [];

  for (const tour of tours) {
    const games = await readGames(tour.id);

    if (games.length > 0) {
      matches.push({ tour, games });
    }
  }

  if (matches.length !== 1) {
    if (matches.length > 1) {
      console.log(
        '⚠️ Chess: multiple matching tournaments found. Set CHESS_TOUR_ID in .env.'
      );
    }

    return null;
  }

  return matches[0];
}

export async function chessEvidence(
  m: Market
): Promise<Evidence | null> {
  const marketText = `${m.question} ${m.resolutionCriteria}`;

  if (!/Sindarov/i.test(marketText) || !/Gukesh/i.test(marketText)) {
    return null;
  }

  // This watcher is specifically designed for an eight-game checkpoint.
  if (!/8\s+games|game\s+8|eighth\s+game/i.test(marketText)) {
    console.log('👀 Chess: market does not clearly specify the eight-game checkpoint');
    return null;
  }

  const found = await findMatch();

  if (!found) {
    console.log('👀 Chess: no uniquely identified tournament found');
    return null;
  }

  const { tour } = found;

  const games = found.games.slice(0, 8);

  console.log(
    `  [chess] using "${tour.name}" (${tour.id}) | ${games.length}/8 completed games`
  );

  if (games.length < 8) {
    console.log('👀 Chess: waiting for eight completed games');
    return null;
  }

  let sindarovScore = 0;
  let gukeshScore = 0;

  const lines: string[] = [];

  for (const [index, game] of games.entries()) {
    const sindarovWhite = /Sindarov/i.test(game.white);
    const gukeshWhite = /Gukesh/i.test(game.white);
    const sindarovBlack = /Sindarov/i.test(game.black);
    const gukeshBlack = /Gukesh/i.test(game.black);

    if (
      (sindarovWhite && gukeshBlack) === false &&
      (gukeshWhite && sindarovBlack) === false
    ) {
      throw new Error(`Unexpected player pairing in game ${index + 1}`);
    }

    let whiteScore = 0.5;
    let blackScore = 0.5;

    if (game.result === '1-0') {
      whiteScore = 1;
      blackScore = 0;
    } else if (game.result === '0-1') {
      whiteScore = 0;
      blackScore = 1;
    }

    sindarovScore += sindarovWhite ? whiteScore : blackScore;
    gukeshScore += gukeshWhite ? whiteScore : blackScore;

    lines.push(
      `Game ${index + 1}: ${game.white} vs ${game.black} — ${game.result}`
    );
  }

  const formatScore = (score: number): string =>
    Number.isInteger(score)
      ? String(score)
      : `${Math.floor(score)}½`;

  console.log(
    `  [chess] after 8 games: Sindarov ${formatScore(sindarovScore)} – Gukesh ${formatScore(gukeshScore)}`
  );

  if (sindarovScore === gukeshScore) {
    console.log('👀 Chess: match is tied after eight games');
    return null;
  }

  const sindarovLeads = sindarovScore > gukeshScore;
  const leader = sindarovLeads ? 'Sindarov' : 'Gukesh';

  const now = new Date().toISOString();

  const pgnUrl = `https://lichess.org/api/broadcast/${tour.id}.pgn`;

  return {
    market: m.address,
    question: m.question,
    side: sindarovLeads ? 'yes' : 'no',
    key: `score:after8:${tour.id}`,

    note:
      `As of ${now} UTC, the Lichess broadcast "${tour.name}" ` +
      `records eight completed games between Sindarov and Gukesh. ` +
      `${lines.join('; ')}. After Game 8, the score is Sindarov ` +
      `${formatScore(sindarovScore)} – Gukesh ${formatScore(gukeshScore)}. ` +
      `${leader} leads at the eight-game checkpoint. ` +
      `This evidence is based on the recorded results of the first eight games.`,

    links: [tour.url, pgnUrl],
  };
}