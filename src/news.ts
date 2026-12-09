import Parser from 'rss-parser';
import { z } from 'zod';
import { askJSON } from './llm';
import type { Market } from './markets';
import type { Evidence } from './submit';
import { pageText } from './search';

const parser = new Parser({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 catalyst',
  },
});

const LOC = {
  en: 'hl=en-US&gl=US&ceid=US:en',
  fr: 'hl=fr&gl=FR&ceid=FR:fr',
  de: 'hl=de&gl=DE&ceid=DE:de',
  ko: 'hl=ko&gl=KR&ceid=KR:ko',
  ja: 'hl=ja&gl=JP&ceid=JP:ja',
};

type Lang = keyof typeof LOC;

export type Headline = {
  title: string;
  link: string;
  source: string;
  date: string;
};

type CacheEntry<T> = {
  value: T;
  expires: number;
};

const SEARCH_TTL = 5 * 60 * 1000;
const ARTICLE_TTL = 30 * 60 * 1000;
const VERDICT_TTL = 10 * 60 * 1000;

const searchCache = new Map<string, CacheEntry<Headline[]>>();
const articleCache = new Map<string, CacheEntry<string>>();
const verdictCache = new Map<
  string,
  CacheEntry<z.infer<typeof Verdict>>
>();

function getCached<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
): T | null {
  const entry = cache.get(key);

  if (!entry) return null;

  if (entry.expires <= Date.now()) {
    cache.delete(key);
    return null;
  }

  return entry.value;
}

function setCached<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttl: number,
): void {
  if (cache.size > 500) {
    const now = Date.now();

    for (const [cacheKey, entry] of cache) {
      if (entry.expires <= now) {
        cache.delete(cacheKey);
      }
    }

    if (cache.size > 500) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
  }

  cache.set(key, {
    value,
    expires: Date.now() + ttl,
  });
}

export async function googleNews(
  q: string,
  lang: Lang,
): Promise<Headline[]> {
  const cacheKey = `${lang}:${q}`;
  const cached = getCached(searchCache, cacheKey);

  if (cached) return cached;

  const url =
    `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:7d')}&${LOC[lang]}`;

  const feed = await parser.parseURL(url);

  const headlines = feed.items.map(i => {
    const title = i.title ?? '';
    const cut = title.lastIndexOf(' - ');

    return {
      title: cut > 0 ? title.slice(0, cut) : title,
      source: cut > 0 ? title.slice(cut + 3) : 'unknown',
      link: i.link ?? '',
      date: i.isoDate ?? '',
    };
  });

  setCached(searchCache, cacheKey, headlines, SEARCH_TTL);

  return headlines;
}

export type Spec = {
  name: string;
  since: string;
  queries: [string, Lang][];
  must: RegExp[];
  minSources: number;
  event: string;
  officialLink: string;
  key: string;
};

const Verdict = z.object({
  confirmed: z.boolean(),
  reason: z.string(),
});

async function readArticle(url: string): Promise<string> {
  const cached = getCached(articleCache, url);

  if (cached !== null) return cached;

  const text = await pageText(url);

  if (text.length > 300) {
    setCached(articleCache, url, text, ARTICLE_TTL);
  }

  return text;
}

async function mapLimited<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function worker(): Promise<void> {
    while (true) {
      const current = index++;

      if (current >= items.length) return;

      results[current] = await task(items[current]);
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(limit, items.length) },
      () => worker(),
    ),
  );

  return results;
}

export async function newsEvidence(
  m: Market,
  s: Spec,
): Promise<Evidence | null> {
  if (
    !s.name ||
    !s.key ||
    !s.event ||
    !s.officialLink ||
    !Number.isInteger(s.minSources) ||
    s.minSources < 1 ||
    !Array.isArray(s.queries) ||
    !Array.isArray(s.must)
  ) {
    console.log(`[${s.name}] invalid watcher configuration`);
    return null;
  }

  const since = Date.parse(s.since);

  if (!Number.isFinite(since)) {
    console.log(`[${s.name}] invalid cutoff date`);
    return null;
  }

  // 1. Collect headlines concurrently.
  const queryResults = await Promise.all(
    s.queries.map(async ([query, lang]) => {
      try {
        return await googleNews(query, lang);
      } catch (error) {
        console.log(
          `[${s.name}] search error: ${String(error)}`,
        );

        return [];
      }
    }),
  );

  const all = queryResults.flat();
  console.log(
  `[${s.name}] publisher samples:`,
  all.slice(0, 8).map(h => ({
  title: h.title,
  source: h.source,
  link: h.link,
}))
);

  // 2. Validate publication dates and URLs.
  const fresh = all.filter(headline => {
    const date = Date.parse(headline.date);

    try {
      const url = new URL(headline.link);

      return (
        Number.isFinite(date) &&
        date > since &&
        date <= Date.now() &&
        url.protocol === 'https:' &&
        headline.title.length > 10
      );
    } catch {
      return false;
    }
  });

  // 3. Match relevant headlines.
  const hits = fresh
    .filter(headline =>
      s.must.every(regex => {
        regex.lastIndex = 0;
        return regex.test(headline.title);
      }),
    )
    .sort(
      (a, b) =>
        Date.parse(b.date) - Date.parse(a.date),
    );
    console.log(
  `[${s.name}] keyword-matched headlines:`,
  hits.map(h => ({
    title: h.title,
    source: h.source,
  }))
);

  // 4. Remove duplicate articles and publishers.
  const seenUrls = new Set<string>();
  const seenPublishers = new Set<string>();

  const candidates: Headline[] = [];

  for (const headline of hits) {
    try {
      const url = new URL(headline.link);
      const normalizedUrl = url.href.split('#')[0];

      const publisher = headline.source
  .trim()
  .toLowerCase()
  .replace(/\s+/g, ' ');

      if (
        seenUrls.has(normalizedUrl) ||
        seenPublishers.has(publisher)
      ) {
        continue;
      }

      seenUrls.add(normalizedUrl);
      seenPublishers.add(publisher);

      candidates.push(headline);
    } catch {
      continue;
    }
  }

  console.log(
    `[${s.name}] ${all.length} headlines, ` +
    `${fresh.length} fresh, ` +
    `${candidates.length} unique publishers`,
  );

  if (candidates.length < s.minSources) {
    return null;
  }

  // 5. Download a maximum of five articles,
  // with no more than three simultaneous requests.
  const selected = candidates.slice(0, 5);

  const articles = await mapLimited(
    selected,
    3,
    async headline => {
      try {
        const text = await readArticle(headline.link);

        if (text.length > 300) {
          return { headline, text };
        }
      } catch {
        console.log(
          `[${s.name}] article unavailable: ${headline.source}`,
        );
      }

      return null;
    },
  );

  const readable = articles.filter(
    (
      article,
    ): article is {
      headline: Headline;
      text: string;
    } => article !== null,
  );

  console.log(
    `[${s.name}] successfully read ${readable.length} articles`,
  );

  if (readable.length < s.minSources) {
    console.log(
      `[${s.name}] insufficient readable sources`,
    );

    return null;
  }

  // 6. Prepare AI verification.
  const list = readable.map((article, index) =>
    `[${index + 1}]
Date: ${article.headline.date}
Publisher: ${article.headline.source}
Headline: ${article.headline.title}
Article content:
${article.text}`,
  ).join('\n\n');

  const cacheKey = [
    m.address,
    s.key,
    s.since,
    ...readable.map(
      article =>
        `${article.headline.link}:${article.headline.date}`,
    ),
  ].join('|');

  let verdict = getCached(verdictCache, cacheKey);

  if (!verdict) {
    const prompt = `You are a strict evidence verifier for a prediction market.

Market question:
${m.question}

Resolution criteria:
${m.resolutionCriteria.slice(0, 2000)}

Event that must have ALREADY happened:
${s.event}

The event must have happened after:
${s.since}

Evaluate the actual article contents below.

Rules:
- Do not rely on headlines alone.
- Do not treat planned, expected, threatened, proposed or scheduled events as completed.
- Do not treat a proposal, authorization or announcement as proof that an action occurred.
- Reject articles about a different event or bill.
- Require multiple genuinely distinct publishers.
- If the article content is incomplete or unclear, return confirmed=false.
- Do not invent missing facts.
- Do not assume an official reference confirms the event unless its contents are provided.

Articles:
${list}

Return JSON only:
{"confirmed": true or false, "reason": "one short sentence"}`;

    try {
      verdict = await askJSON(prompt, Verdict);

      setCached(
        verdictCache,
        cacheKey,
        verdict,
        VERDICT_TTL,
      );
    } catch (error) {
      console.log(
        `[${s.name}] AI verification failed: ${String(error)}`,
      );

      return null;
    }
  }

  console.log(
    `[${s.name}] AI: ` +
    `${verdict.confirmed ? 'CONFIRMED' : 'NOT CONFIRMED'} - ` +
    verdict.reason,
  );

  if (!verdict.confirmed) {
    return null;
  }

  // 7. Build conservative evidence.
  const top = readable.slice(0, 5);

  const note =
    `${s.event}.\n\n` +
    `Multiple news articles report this event after ${s.since}.\n\n` +
    `${top.map(article =>
      `- ${article.headline.source} (${article.headline.date}): ` +
      `"${article.headline.title}"`,
    ).join('\n')}\n\n` +
    `AI assessment: ${verdict.reason}\n\n` +
    `Official reference for further verification: ${s.officialLink}\n\n` +
    `The official reference has not been independently verified by this watcher. ` +
    `The evidence must be evaluated against the complete market resolution criteria.`;

  // Note + maximum two links = three evidence items.
  const links = [
    s.officialLink,
    top[0]?.headline.link,
  ].filter((link): link is string => Boolean(link));

  return {
    market: m.address,
    question: m.question,
    side: 'yes',
    key: s.key,
    note,
    links,
  };
}