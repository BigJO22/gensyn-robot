import type { Market } from '../markets';
import type { Evidence } from '../submit';

const UA = { 'user-agent': 'catalyst-evidence-agent' };
type Tour = { id: string; name: string; url: string };
type Game = { white: string; black: string; result: string; date: string };

// Collect tournaments from Lichess: live broadcasts first, then search
async function listTours(): Promise<Tour[]> {
  const tours = new Map<string, Tour>();
  const collect = (o: any) => {
    if (!o || typeof o !== 'object') return;
    if (o.tour && typeof o.tour.id === 'string') {
      tours.set(o.tour.id, { id: o.tour.id, name: o.tour.name ?? '', url: o.tour.url ?? `https://lichess.org/broadcast/-/${o.tour.id}` });
    }
    Object.values(o).forEach(collect);
  };
  const urls = [
    'https://lichess.org/api/broadcast/top',
    'https://lichess.org/api/broadcast/top?page=2',
    ...['Gukesh', 'Sindarov', 'World Championship Match', 'FIDE World Championship']
      .map(q => 'https://lichess.org/api/broadcast/search?q=' + encodeURIComponent(q)),
  ];
  for (const u of urls) {
    try {
      const res = await fetch(u, { headers: UA });
      if (res.ok) collect(await res.json());
    } catch {}
  }
  return [...tours.values()].filter(t => !/women|junior|senior|rapid|blitz|candidates|freestyle|total chess/i.test(t.name));
}

async function readGames(id: string): Promise<Game[]> {
  const res = await fetch(`https://lichess.org/api/broadcast/${id}.pgn`, { headers: UA });
  if (!res.ok) return [];
  const pgn = await res.text();
  return pgn.split(/\n\s*\n(?=\[Event )/).map(g => {
    const tag = (k: string) => (g.match(new RegExp(`\\[${k} "([^"]*)"\\]`)) ?? [])[1] ?? '';
    return { white: tag('White'), black: tag('Black'), result: tag('Result'), date: tag('Date') };
  }).filter(g => /Sindarov/i.test(g.white + g.black) && /Gukesh/i.test(g.white + g.black));
}

async function findMatch(): Promise<{ tour: Tour; games: Game[] } | null> {
  if (process.env.CHESS_TOUR_ID) {
    const id = process.env.CHESS_TOUR_ID.trim();
    return { tour: { id, name: 'FIDE World Championship 2026', url: `https://lichess.org/broadcast/-/${id}` }, games: await readGames(id) };
  }
  const tours = await listTours();
  console.log(`  [chess] checking ${tours.length} broadcasts: ${tours.map(t => t.name).join(' | ').slice(0, 400)}`);
  for (const t of tours.sort((a, b) => Number(/championship/i.test(b.name)) - Number(/championship/i.test(a.name)))) {
    const games = await readGames(t.id);
    if (games.length) return { tour: t, games };
  }
  return null;
}

export async function chessEvidence(m: Market): Promise<Evidence | null> {
  const found = await findMatch();
  if (!found) throw new Error('Gukesh–Sindarov broadcast not found on Lichess (set CHESS_TOUR_ID in .env)');
  const { tour } = found;
  const games = found.games.filter(g => g.result && g.result !== '*');
  console.log(`  [chess] using "${tour.name}" (${tour.id}) | ${games.length} finished games`);
  if (!games.length) return null;

  let s = 0, gk = 0;
  const lines: string[] = [];
  games.forEach((g, i) => {
    const sinWhite = /Sindarov/i.test(g.white);
    let a = 0.5, b = 0.5;
    if (g.result === '1-0') { a = sinWhite ? 1 : 0; b = 1 - a; }
    if (g.result === '0-1') { a = sinWhite ? 0 : 1; b = 1 - a; }
    s += a; gk += b;
        lines.push(`Game ${i + 1}: ${g.white} vs ${g.black} ${g.result}`);
  });

  const n = games.length;
  console.log(`  [chess] after ${n} games: Sindarov ${s} – Gukesh ${gk}`);
  lines.forEach(l => console.log('   ', l));

  if (s === gk || n >= 8) return null;
  const leader = s > gk ? 'Sindarov' : 'Gukesh';
  const fmt = (x: number) => (x % 1 ? `${Math.floor(x)}½` : `${x}`).replace(/^0½/, '½');
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');

  return {
    market: m.address, question: m.question, side: s > gk ? 'yes' : 'no', key: `score:after${n}`,
    note: `As of ${now} UTC, the Lichess broadcast "${tour.name}" (${tour.url}) shows ${n} completed games: ` +
      `${lines.join('; ')}. After Game ${n}, the match score is Sindarov ${fmt(s)} – Gukesh ${fmt(gk)}, so ${leader} leads by ` +
      `${fmt(Math.abs(s - gk))}. ${8 - n} game(s) remain before the market's Game 8 checkpoint on Dec 3, 2026.`,
    links: [tour.url],
  };
}