/**
 * Resilient zero-dependency HTML parser for AI-readability, stack fingerprinting, X-Ray, and citation analysis.
 */
const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
};

export function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full)
    .replace(/\s+/g, ' ')
    .trim();
}

function getAttr(tag, attrName) {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  return m ? decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '') : '';
}

export function detectTechStack(html = '', headers = {}) {
  const raw = String(html || '');
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), String(v || '')]));
  const xPowered = h['x-powered-by'] || '';

  if (/id\s*=\s*["']__NEXT_DATA__["']|\/_next\/static\//i.test(raw) || /next\.js/i.test(xPowered)) {
    return 'Next.js';
  }
  if (/window\.Shopify|cdn\.shopify\.com|shopify-section/i.test(raw)) {
    return 'Shopify';
  }
  if (/wp-content\/|wp-includes\/|name=["']generator["'][^>]*WordPress/i.test(raw)) {
    return 'WordPress';
  }
  if (/data-wf-domain=|website-files\.com|Webflow/i.test(raw)) {
    return 'Webflow';
  }
  if (/data-astro-|astro-island/i.test(raw)) {
    return 'Astro';
  }
  if (/__NUXT__|\/_nuxt\//i.test(raw)) {
    return 'Nuxt';
  }
  if (/id\s*=\s*["'](root|app)["'][^>]*><\/div>/i.test(raw)) {
    return 'React / Vite SPA';
  }
  if (/cloudflare/i.test(h.server || '')) {
    return 'Cloudflare Edge';
  }
  if (/vercel/i.test(h.server || '') || h['x-vercel-id']) {
    return 'Vercel';
  }
  return 'Custom HTML / SSR';
}

export function parseHtmlDocument(html = '', baseUrl = 'https://example.com', headers = {}) {
  const raw = String(html || '');
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';

  const metaTags = raw.match(/<meta\b[^>]*>/gi) || [];
  let description = '';
  let metaRobots = '';
  const openGraph = {};
  const twitterTags = {};
  let author = '';
  let publishedTime = '';
  let modifiedTime = '';

  for (const tag of metaTags) {
    const name = getAttr(tag, 'name').toLowerCase();
    const prop = getAttr(tag, 'property').toLowerCase();
    const content = getAttr(tag, 'content');
    if (!content) continue;
    if (name === 'description' && !description) description = content;
    if (name === 'robots') metaRobots = content.toLowerCase();
    if (name === 'author') author = content;
    if (prop.startsWith('og:')) openGraph[prop] = content;
    if (name.startsWith('twitter:') || prop.startsWith('twitter:')) twitterTags[name || prop] = content;
    if (prop === 'article:published_time' || name === 'date') publishedTime = content;
    if (prop === 'article:modified_time' || name === 'last-modified') modifiedTime = content;
  }

  let canonical = '';
  const hreflangLinks = [];
  const linkTags = raw.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    const rel = getAttr(tag, 'rel').toLowerCase().split(/\s+/);
    const href = getAttr(tag, 'href');
    if (rel.includes('canonical') && !canonical && href) {
      canonical = href;
    }
    if (rel.includes('alternate')) {
      const hreflang = getAttr(tag, 'hreflang');
      if (hreflang && href) {
        hreflangLinks.push({ hreflang, href });
      }
    }
  }

  // Extract JSON-LD raw blocks
  const jsonLdBlocks = [];
  const jsonLdRe = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let jm;
  while ((jm = jsonLdRe.exec(raw)) !== null) {
    if (jm[1] && jm[1].trim()) jsonLdBlocks.push(jm[1].trim());
  }

  // Headings h1-h6
  const headings = [];
  const headingCounts = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0 };
  const hRe = /<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let hm;
  while ((hm = hRe.exec(raw)) !== null) {
    const level = hm[1].toLowerCase();
    const text = decodeHtmlEntities(hm[2].replace(/<[^>]+>/g, ' '));
    headingCounts[level] = (headingCounts[level] || 0) + 1;
    if (text) headings.push({ level, text: text.slice(0, 140) });
  }

  // Landmarks
  const landmarks = {
    main: /<main\b/i.test(raw),
    article: /<article\b/i.test(raw),
    header: /<header\b/i.test(raw),
    nav: /<nav\b/i.test(raw),
    footer: /<footer\b/i.test(raw),
  };

  const tableCount = (raw.match(/<table\b/gi) || []).length;
  const listCount = (raw.match(/<(ul|ol|dl)\b/gi) || []).length;
  const faqSignals =
    (raw.match(/<details\b/gi) || []).length +
    (raw.match(/\b(faq|frequently asked questions|common questions)\b/gi) || []).length;

  let originHost = '';
  try {
    originHost = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    originHost = '';
  }

  // Extract header/nav HTML slice to detect primary nav links
  const navRegionMatches = raw.match(/<(header|nav)\b[\s\S]*?<\/\1>/gi) || [];
  const navUrls = new Set();
  for (const region of navRegionMatches) {
    const naRe = /<a\b([^>]*)>/gi;
    let nam;
    while ((nam = naRe.exec(region)) !== null) {
      const href = getAttr(`<a ${nam[1]}>`, 'href');
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
      try {
        const resUrl = new URL(href, baseUrl);
        navUrls.add(`${resUrl.origin}${resUrl.pathname}`);
      } catch {
        // ignore
      }
    }
  }

  // Internal links prioritizing nav & clean short labels
  const rawLinks = [];
  const seenHref = new Set();
  const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let am;
  while ((am = aRe.exec(raw)) !== null && rawLinks.length < 80) {
    const attrs = am[1];
    const href = getAttr(`<a ${attrs}>`, 'href');
    const label = decodeHtmlEntities(am[2].replace(/<[^>]+>/g, ' '));
    if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    try {
      const resolved = new URL(href, baseUrl);
      if (!originHost || resolved.hostname.toLowerCase() === originHost || resolved.hostname.toLowerCase().endsWith(`.${originHost}`)) {
        const cleanUrl = `${resolved.origin}${resolved.pathname}`;
        if (!seenHref.has(cleanUrl) && label.length >= 2) {
          seenHref.add(cleanUrl);
          const inNav = navUrls.has(cleanUrl);
          const pathDepth = resolved.pathname.split('/').filter(Boolean).length;
          rawLinks.push({
            url: cleanUrl,
            path: resolved.pathname,
            label: label.slice(0, 80),
            inNav,
            isCleanHub: label.length <= 42 && pathDepth <= 3 && !/\$\d|\d{2}%/.test(label),
            pathDepth,
          });
        }
      }
    } catch {
      // Ignore malformed href
    }
  }

  rawLinks.sort((a, b) => {
    const scoreA = (a.inNav ? 10 : 0) + (a.isCleanHub ? 5 : 0) - a.pathDepth;
    const scoreB = (b.inNav ? 10 : 0) + (b.isCleanHub ? 5 : 0) - b.pathDepth;
    return scoreB - scoreA;
  });
  const internalLinks = rawLinks.slice(0, 30);

  // Visible text extraction
  const stripped = raw
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  const visibleText = decodeHtmlEntities(stripped);
  const words = visibleText ? visibleText.split(/\s+/).filter((w) => w.length > 0) : [];
  const wordCount = words.length;
  const htmlBytes = Buffer.byteLength(raw, 'utf8');
  const textBytes = Buffer.byteLength(visibleText, 'utf8');
  const textToHtmlRatio = htmlBytes > 0 ? Number((textBytes / htmlBytes).toFixed(3)) : 0;

  // SPA shell detection
  const hasSpaMount = /id\s*=\s*["'](__next|root|app|svelte|nuxt)["']/i.test(raw);
  const hasEnableJsWarning = /enable javascript|you need to enable javascript|requires javascript/i.test(visibleText);
  const isEmptySpaShell = (hasSpaMount || hasEnableJsWarning) && wordCount < 85;

  // Answer extractability & trust signals
  const numericFactsCount = (visibleText.match(/(\$|€|£|%|x\b|\d{2,}\+?)/g) || []).length;
  const hasPricingSignal = /\b(pricing|plans|per month|\/mo|free tier|enterprise|usd|\$\d+|free)\b/i.test(visibleText);
  const hasPrivacyOrLegal =
    /\b(privacy policy|privacy|terms of service|terms|security|gdpr|soc\s*2|refund)\b/i.test(visibleText) ||
    internalLinks.some((l) => /privacy|terms|legal|security/i.test(l.path));
  const hasContactSignal = /\b(contact|support|hello@|mailto:)\b/i.test(raw);
  const hasExplicitYear = /\b(202[4-9]|203\d)\b/.test(visibleText);
  const noindexFlag = /\bnoindex\b/i.test(metaRobots);

  const detectedStack = detectTechStack(raw, headers);
  const rawHtmlKb = Number((htmlBytes / 1024).toFixed(1));
  const estimatedTokens = Math.ceil(visibleText.length / 4);
  const textToHtmlPct = Number((textToHtmlRatio * 100).toFixed(1));
  const truncationRisk =
    rawHtmlKb > 250 || textToHtmlPct < 2 ? 'high' : rawHtmlKb > 120 || textToHtmlPct < 8 ? 'medium' : 'low';

  const xray = {
    rawHtmlKb,
    extractedWords: wordCount,
    estimatedTokens,
    textToHtmlPct,
    truncationRisk,
    excerpt200Words: words.slice(0, 200).join(' '),
  };

  return {
    title,
    description,
    metaRobots,
    noindexFlag,
    canonical,
    hreflangLinks,
    openGraph,
    twitterTags,
    author,
    publishedTime,
    modifiedTime,
    jsonLdBlocks,
    headings,
    headingCounts,
    landmarks,
    tableCount,
    listCount,
    faqSignals,
    internalLinks,
    visibleTextSample: visibleText.slice(0, 1200),
    wordCount,
    htmlBytes,
    textBytes,
    textToHtmlRatio,
    hasSpaMount,
    isEmptySpaShell,
    numericFactsCount,
    hasPricingSignal,
    hasPrivacyOrLegal,
    hasContactSignal,
    hasExplicitYear,
    detectedStack,
    xray,
  };
}
