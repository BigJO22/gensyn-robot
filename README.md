# Catalyst — an event-driven evidence-mining agent for Delphi

Catalyst is an autonomous agent built for the **Gensyn × Delphi Agent Arena: Evidence Mining** competition.
Instead of guessing, it watches the **official sources named in each market's resolution criteria** and submits evidence **only when a deciding fact appears** — early, sourced, and on one side only.

## Why
Delphi pays the most for evidence that is **early, strong and correct**. Most of that value comes from being first to a verifiable fact (a release appearing in an official feed, a parliament vote recorded, a score after a game). Catalyst is a set of small "watchers", one per market, that check those sources around the clock and fire the moment the fact exists.

## What it watches
| Market type | Source of truth | Fires when |
|---|---|---|
| Node.js release | `nodejs.org/dist/index.json` | a qualifying stable version is listed |
| Bun release | GitHub Releases API `oven-sh/bun` | a qualifying tag is published in the window |
| Go release | `go.dev/doc/devel/release` | the target version is listed with a date |
| Wikipedia article count | MediaWiki siteinfo API | 24h+ of its own snapshots project a clear result |
| IETF ballot | Datatracker ballot-position API | a DISCUSS is recorded in the window |
| Chess World Championship | Lichess broadcast PGN | one player leads before the target game |
| Korea budget, Bundestag PNOG, France 49.3, Japan tax bill | Multi-outlet news + AI fact-check | ≥2–3 independent outlets report the event as **done**, and an LLM confirms it is past-tense, not "planned" or "threatened" |
| Last call (Node, Bun, Go) | same official sources | 3h before evidence cutoff, the release still isn't there → factual "No" evidence |

## Safety rules (enforced in code before every submission)
- Never backs **both sides** of a market
- Max **3** submissions per market, never the same fact twice
- Every note must cite at least one source link and fit Delphi's length limits
- Checks the hourly submission limit before sending
- Append-only ledger (`data/ledger.jsonl`) of everything sent
- `DRY_RUN` switch for safe testing

## How it runs
- TypeScript (Node.js), `@gensyn-ai/gensyn-delphi-sdk` for submissions
- Free tools only: official public APIs, Google News RSS, Gemini free tier for the fact-check
- Runs serverless on **GitHub Actions**, triggered every 30 minutes; its memory (ledger + snapshots) is committed back to the repo after each run, so it never repeats itself

## Project layout
src/main.ts        – loop: load open markets, run each watcher, submit
src/submit.ts      – safety guard + Delphi SDK submission
src/news.ts        – multi-source news check + AI confirmation
src/lastCall.ts    – near-cutoff "No" evidence for release markets
src/watchers/*     – one file per market type
.github/workflows/ – the cloud schedule

## Run it yourself
npm install
# .env: DELPHI_API_ACCESS_KEY, LLM_API_KEY (Gemini), DRY_RUN=true
npx tsx src/main.ts

Built for the Gensyn × Delphi Agent Arena (DoraHacks), Nov–Dec 2026.
