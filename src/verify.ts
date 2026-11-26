export async function verifySource(url: string, quote: string) {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (catalyst-evidence-agent)' },
      signal: AbortSignal.timeout(20000),
    });
    const finalUrl = res.url || url;
    if (!res.ok) return { ok: false, finalUrl, reason: `page returned HTTP ${res.status}` };
    const text = (await res.text())
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    const words = quote.toLowerCase().replace(/[^\p{L}\p{N}%.\s]/gu, ' ').split(/\s+/).filter(w => w.length > 3);
    if (!words.length) return { ok: false, finalUrl, reason: 'empty quote' };
    const ratio = words.filter(w => text.includes(w)).length / words.length;
    return { ok: ratio >= 0.6, finalUrl, reason: `${Math.round(ratio * 100)}% of quote words found on the page` };
  } catch (e) {
    return { ok: false, finalUrl: url, reason: String(e) };
  }
}