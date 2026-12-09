import Parser from 'rss-parser';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

const parser = new Parser({
  timeout: 15000,
  headers: { 'user-agent': UA },
});

export type Hit = {
  title: string;
  url: string;
  date?: string;
  snippet?: string;
};

export type PageReadResult = {
  ok: boolean;
  requestedUrl: string;
  finalUrl: string;
  status: number | null;
  contentType: string;
  text: string;
  textLength: number;
  reason: string;
};

const fixBingLink = (url: string) => {
  const m = url.match(/[?&]url=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : url;
};

// Bing News
export async function bingNews(q: string): Promise<Hit[]> {
  try {
    const feed = await parser.parseURL(
      `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&count=20`,
    );

    return feed.items.slice(0, 10).map(i => ({
      title: i.title ?? '',
      url: fixBingLink(i.link ?? ''),
      date: i.isoDate ?? i.pubDate,
      snippet: i.contentSnippet,
    }));
  } catch {
    return [];
  }
}

// Bing Web
export async function bingWeb(q: string): Promise<Hit[]> {
  try {
    const feed = await parser.parseURL(
      `https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss&count=20`,
    );

    return feed.items.slice(0, 10).map(i => ({
      title: i.title ?? '',
      url: fixBingLink(i.link ?? ''),
      date: i.isoDate ?? i.pubDate,
      snippet: i.contentSnippet,
    }));
  } catch {
    return [];
  }
}

// DuckDuckGo backup
export async function ddg(q: string): Promise<Hit[]> {
  try {
    const res = await fetch(
      `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`,
      {
        headers: { 'user-agent': UA },
        signal: AbortSignal.timeout(15000),
      },
    );

    const html = await res.text();
    const urls = new Set<string>();

    for (const m of html.matchAll(/uddg=([^&"']+)/g)) {
      urls.add(decodeURIComponent(m[1]));
    }

    for (const m of html.matchAll(
      /class=['"]result-link['"][^>]*href=['"]([^'"]+)['"]/g,
    )) {
      urls.add(m[1]);
    }

    for (const m of html.matchAll(
      /href=['"]([^'"]+)['"][^>]*class=['"]result-link['"]/g,
    )) {
      urls.add(m[1]);
    }

    return [...urls]
      .filter(u => u.startsWith('http'))
      .slice(0, 10)
      .map(url => ({ title: '', url }));
  } catch {
    return [];
  }
}

// Read a web page and preserve retrieval diagnostics.
export async function readPage(
  url: string,
  max = 3500,
): Promise<PageReadResult> {
  const result: PageReadResult = {
    ok: false,
    requestedUrl: url,
    finalUrl: url,
    status: null,
    contentType: '',
    text: '',
    textLength: 0,
    reason: '',
  };

  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': UA },
      signal: AbortSignal.timeout(15000),
    });

    result.finalUrl = response.url || url;
    result.status = response.status;
    result.contentType = response.headers.get('content-type') ?? '';

    if (!response.ok) {
      result.reason = `HTTP ${response.status}`;
      return result;
    }

    if (!result.contentType.includes('html')) {
      result.reason = `Unsupported content type: ${result.contentType || 'unknown'}`;
      return result;
    }

    const html = await response.text();

    const text = html
      .replace(
        /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi,
        ' ',
      )
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();

    result.textLength = text.length;
    result.text = text.slice(0, max);

    if (text.length <= 300) {
      result.reason = 'Page returned too little readable text';
      return result;
    }

    result.ok = true;
    result.reason = 'Page retrieved successfully';

    return result;
  } catch (error) {
    result.reason =
      error instanceof Error ? error.message : String(error);

    return result;
  }
}

// Backwards-compatible page reader.
export async function pageText(
  url: string,
  max = 3500,
): Promise<string> {
  const result = await readPage(url, max);
  return result.ok ? result.text : '';
}

// GDELT
export async function gdelt(q: string): Promise<Hit[]> {
  try {
    const url =
      `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}` +
      '&mode=artlist&format=json&maxrecords=15&sort=datedesc&timespan=21d';

    const res = await fetch(url, {
      headers: { 'user-agent': UA },
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) return [];

    const data: any = JSON.parse(await res.text());

    return (data.articles ?? []).map((a: any) => ({
      title: a.title ?? '',
      url: a.url,
      date: (a.seendate ?? '').replace(
        /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
        '$1-$2-$3T$4:$5:$6Z',
      ),
    }));
  } catch {
    return [];
  }
}