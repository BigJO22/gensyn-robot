import 'dotenv/config';
import './server';

import { fetchMarkets, type Market } from './markets';
import type { Evidence } from './submit';
import { recordActivity } from './activity';
import { saveMarkets } from './marketStore';

import {
  saveEvidenceCandidate,
  updateEvidenceGate,
} from './evidenceQueue';

import { nodejsEvidence } from './watchers/nodejs';
import { bunEvidence } from './watchers/bun';
import { goEvidence } from './watchers/go';
import { wikiEvidence } from './watchers/wikipedia';
import { ietfEvidence } from './watchers/ietf';
import { chessEvidence } from './watchers/chess';
import { koreaEvidence } from './watchers/korea';
import { bundestagEvidence } from './watchers/bundestag';
import { franceEvidence } from './watchers/france493';
import { japanEvidence } from './watchers/japan';

import {
  withLastCall,
  latestNode,
  latestBun,
  latestGo,
} from './lastCall';

type VerificationClass =
  | 'official-record'
  | 'news-research'
  | 'projection'
  | 'sports-result';

type Watcher = {
  name: string;
  verification: VerificationClass;
  match: (m: Market) => boolean;
  run: (m: Market) => Promise<Evidence | null>;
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

const nodeYes = async (m: Market) => {
  const evidence = await nodejsEvidence(m);

  return evidence && evidence.key.startsWith('listed:')
    ? evidence
    : null;
};

const watchers: Watcher[] = [
  {
    name: 'Node.js',
    verification: 'official-record',
    match: m => m.question.includes('nodejs.org/dist/index.json'),
    run: withLastCall(
      nodeYes,
      latestNode,
      'https://nodejs.org/dist/index.json'
    ),
  },
  {
    name: 'Bun',
    verification: 'official-record',
    match: m => m.question.includes('oven-sh/bun'),
    run: withLastCall(
      bunEvidence,
      latestBun,
      'https://github.com/oven-sh/bun/releases'
    ),
  },
  {
    name: 'Go',
    verification: 'official-record',
    match: m => m.question.includes('go.dev/doc/devel/release'),
    run: withLastCall(
      goEvidence,
      latestGo,
      'https://go.dev/doc/devel/release'
    ),
  },
  {
    name: 'Wikipedia',
    verification: 'projection',
    match: m => m.question.includes('Wikipedia siteinfo'),
    run: wikiEvidence,
  },
  {
    name: 'IETF',
    verification: 'official-record',
    match: m => m.question.includes('IESG'),
    run: ietfEvidence,
  },
  {
    name: 'Chess',
    verification: 'sports-result',
    match: m => m.question.includes('Sindarov'),
    run: chessEvidence,
  },
  {
    name: 'Korea budget',
    verification: 'news-research',
    match: m => m.question.includes('Korean National Assembly'),
    run: koreaEvidence,
  },
  {
    name: 'Bundestag PNOG',
    verification: 'news-research',
    match: m => m.question.includes('Pflegeneuordnungsgesetz'),
    run: bundestagEvidence,
  },
  {
    name: 'France 49.3',
    verification: 'news-research',
    match: m => m.question.includes('49.3'),
    run: franceEvidence,
  },
  {
    name: 'Japan tax bill',
    verification: 'news-research',
    match: m => m.question.includes('House of Councillors'),
    run: japanEvidence,
  },
];

function verifyEvidence(
  evidence: Evidence,
  market: Market,
  watcher: Watcher
): boolean {
  if (!evidence) {
    console.log('⛔ Evidence object is missing');
    return false;
  }

  if (evidence.market !== market.address) {
    console.log('⛔ Evidence market address does not match');
    return false;
  }

  if (evidence.question !== market.question) {
    console.log('⛔ Evidence question does not match the market');
    return false;
  }

  if (!['yes', 'no'].includes(evidence.side)) {
    console.log('⛔ Invalid evidence side');
    return false;
  }

  if (
    typeof evidence.note !== 'string' ||
    evidence.note.trim().length < 80
  ) {
    console.log('⛔ Evidence note is missing or too short');
    return false;
  }

  if (!Array.isArray(evidence.links) || evidence.links.length === 0) {
    console.log('⛔ Evidence has no source links');
    return false;
  }

  for (const link of evidence.links) {
    try {
      const url = new URL(link);

      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error();
      }
    } catch {
      console.log(`⛔ Invalid evidence source: ${link}`);
      return false;
    }
  }

  if (watcher.verification !== 'official-record') {
    console.log(
      `⛔ ${watcher.name} blocked: ${watcher.verification} evidence ` +
      'has not passed the required verification process.'
    );

    return false;
  }

  return true;
}

const configuredMinutes = Number(process.env.CHECK_MINUTES ?? 5);

const MIN =
  Number.isFinite(configuredMinutes) && configuredMinutes >= 1
    ? configuredMinutes
    : 5;

let running = false;

async function cycle(): Promise<void> {
  if (running) {
    console.log('⏳ Previous cycle is still running. Skipping this cycle.');
    return;
  }

  running = true;

  try {
    console.log(`\n⏰ ${new Date().toISOString()} checking...`);

    let markets: Market[];

    try {
      markets = await fetchMarkets();

      logActivity({
        event_type: 'market_scan',
        status: 'completed',
        message: `Retrieved ${markets.length} open markets`,
        details: {
          marketCount: markets.length,
        },
      });

    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);

      console.log('⚠️ Could not load markets:', message);

      logActivity({
        event_type: 'market_scan',
        status: 'failed',
        message,
      });

      return;
    }

    try {
      saveMarkets(markets);

      console.log(`💾 Saved ${markets.length} markets to SQLite`);

      logActivity({
        event_type: 'market_storage',
        status: 'completed',
        message: `Saved ${markets.length} markets to SQLite`,
        details: {
          marketCount: markets.length,
        },
      });

    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);

      console.error('⚠️ Market storage failed:', message);

      logActivity({
        event_type: 'market_storage',
        status: 'failed',
        message,
      });
    }

    for (const watcher of watchers) {
      const market = markets.find(watcher.match);

      if (!market) {
        console.log(
          `➖ ${watcher.name}: market not open for evidence`
        );

        logActivity({
          event_type: 'watcher_run',
          watcher: watcher.name,
          status: 'no_market',
          message: 'No matching open market found',
        });

        continue;
      }

      try {
        const evidence = await watcher.run(market);

        if (!evidence) {
          console.log(
            `👀 ${watcher.name}: nothing decisive yet`
          );

          logActivity({
            event_type: 'watcher_run',
            market_id: market.address,
            watcher: watcher.name,
            status: 'no_finding',
            message: 'No decisive evidence found',
          });

          continue;
        }

        console.log(
          `🔎 ${watcher.name}: evaluating ${evidence.side.toUpperCase()} evidence`
        );

        // Save every candidate before applying the automated gate.
        const queueId = saveEvidenceCandidate(
          evidence,
          watcher.name,
          watcher.verification
        );

        console.log(
          `📥 Evidence candidate saved to review queue. ID: ${queueId}`
        );

        // Preserve the existing automated verification gate.
        const passed = verifyEvidence(evidence, market, watcher);

        if (!passed) {
          updateEvidenceGate(
            queueId,
            false,
            `Central validation gate blocked this candidate. Verification class: ${watcher.verification}`
          );

          logActivity({
            event_type: 'watcher_run',
            market_id: market.address,
            watcher: watcher.name,
            status: 'evidence_rejected',
            side: evidence.side,
            message: 'Candidate saved; evidence failed the central validation gate',
            details: {
              queueId,
              verificationClass: watcher.verification,
            },
          });

          continue;
        }

        updateEvidenceGate(
          queueId,
          true,
          'Passed automated preliminary validation'
        );

        logActivity({
          event_type: 'watcher_run',
          market_id: market.address,
          watcher: watcher.name,
          status: 'evidence_accepted',
          side: evidence.side,
          message: 'Evidence passed preliminary validation and awaits human review',
          details: {
            queueId,
            evidenceKey: evidence.key,
            sourceCount: evidence.links.length,
          },
        });

        console.log(
          `✅ CATALYST QUEUED: ${watcher.name} → ${evidence.side.toUpperCase()}`
        );

        // No automatic Delphi submission.
        // Human approval will be required.

      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);

        console.log(`⚠️ ${watcher.name}:`, message);

        logActivity({
          event_type: 'watcher_run',
          market_id: market.address,
          watcher: watcher.name,
          status: 'error',
          message,
        });
      }
    }

  } finally {
    running = false;
  }
}

console.log(
  `🚀 Catalyst running. DRY_RUN=${process.env.DRY_RUN}. ` +
  `Checking every ${MIN} minutes. Ctrl+C to stop.`
);

await cycle();

if (process.env.RUN_ONCE === 'true') {
  process.exit(0);
}

setInterval(() => {
  void cycle();
}, MIN * 60_000);