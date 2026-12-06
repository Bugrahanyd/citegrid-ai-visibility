import { validatePublicUrl } from './ssrf.js';

const USER_AGENT = 'CiteGridBot/1.0 (+https://citegrid.dev/bot)';
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB cap
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 5;

/**
 * Fetches a single URL with redirect SSRF re-validation, size limit, TTFB timing, and timeout.
 */
async function safeFetchText(targetUrl, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const allowLocal = Boolean(options.allowLocalTestTargets);
  let currentUrl = targetUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const t0 = Date.now();
    let res;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/json,text/plain,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err?.name === 'AbortError';
      return {
        ok: false,
        status: 0,
        url: currentUrl,
        body: '',
        headers: {},
        ttfbMs: Date.now() - t0,
        error: isTimeout ? 'Request timed out after 8 seconds' : err?.message || 'Network error',
        wafBlocked: false,
      };
    }

    const ttfbMs = Date.now() - t0;

    if (res.status >= 300 && res.status < 400) {
      clearTimeout(timer);
      const location = res.headers.get('location');
      if (!location) {
        return { ok: false, status: res.status, url: currentUrl, body: '', headers: {}, ttfbMs, error: 'Redirect without Location header', wafBlocked: false };
      }
      const nextUrl = new URL(location, currentUrl).toString();
      await validatePublicUrl(nextUrl, { allowLocalTestTargets: allowLocal });
      currentUrl = nextUrl;
      continue;
    }

    try {
      const reader = res.body?.getReader();
      const chunks = [];
      let total = 0;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_BYTES) {
            chunks.push(value.subarray(0, Math.max(0, MAX_BYTES - (total - value.byteLength))));
            await reader.cancel();
            break;
          }
          chunks.push(value);
        }
      }
      clearTimeout(timer);
      const body = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
      const headers = Object.fromEntries(res.headers.entries());
      const wafSignals =
        res.status === 403 ||
        res.status === 429 ||
        /cf-browser-verification|attention required! \| cloudflare|just a moment\.\.\./i.test(body);

      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        url: currentUrl,
        body,
        headers,
        ttfbMs,
        error: res.ok ? null : `HTTP ${res.status}`,
        wafBlocked: wafSignals && body.length < 25000,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        status: res.status || 0,
        url: currentUrl,
        body: '',
        headers: {},
        ttfbMs,
        error: err?.message || 'Failed reading response stream',
        wafBlocked: false,
      };
    }
  }

  return {
    ok: false,
    status: 0,
    url: currentUrl,
    body: '',
    headers: {},
    ttfbMs: 0,
    error: 'Too many redirects',
    wafBlocked: false,
  };
}

export function parseSitemapXml(sitemapResult) {
  if (!sitemapResult?.ok || !sitemapResult.body) {
    return { exists: false, urlCount: 0, latestLastmod: null };
  }
  const body = sitemapResult.body;
  const locMatches = body.match(/<loc\b[^>]*>[\s\S]*?<\/loc>/gi) || [];
  const lastmodMatches = [...body.matchAll(/<lastmod\b[^>]*>([^<]+)<\/lastmod>/gi)].map((m) => m[1].trim());
  lastmodMatches.sort();
  return {
    exists: locMatches.length > 0,
    urlCount: locMatches.length,
    latestLastmod: lastmodMatches.length > 0 ? lastmodMatches[lastmodMatches.length - 1] : null,
  };
}

/**
 * Concurrently fetches target HTML plus all AI discovery manifests from the target origin.
 */
export async function fetchSiteBundle(rawUrl, options = {}) {
  const { normalizedUrl, origin, hostname } = await validatePublicUrl(rawUrl, options);
  const startMs = Date.now();

  const targets = {
    html: normalizedUrl,
    robotsTxt: `${origin}/robots.txt`,
    llmsTxt: `${origin}/llms.txt`,
    llmsFullTxt: `${origin}/llms-full.txt`,
    agentJson: `${origin}/.well-known/agent.json`,
    sitemapXml: `${origin}/sitemap.xml`,
  };

  const entries = await Promise.allSettled(
    Object.entries(targets).map(async ([key, url]) => [key, await safeFetchText(url, options)])
  );

  const bundle = {
    targetUrl: normalizedUrl,
    origin,
    domain: hostname,
    fetchDurationMs: Date.now() - startMs,
  };

  for (const item of entries) {
    if (item.status === 'fulfilled') {
      const [key, res] = item.value;
      bundle[key] = res;
    }
  }

  const htmlHeaders = bundle.html?.headers || {};
  bundle.xRobotsTag = htmlHeaders['x-robots-tag'] || '';
  bundle.sitemap = parseSitemapXml(bundle.sitemapXml);

  return bundle;
}
