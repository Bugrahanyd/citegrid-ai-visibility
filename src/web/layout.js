import { escHtml } from '../routes/security.js';
import { DICT } from './i18n.js';

/**
 * Shared SSR HTML shell including semantic landmarks and verified Schema.org @graph JSON-LD.
 */
export function renderLayout({
  title = 'CiteGrid — AI Search & Agent Visibility Engine',
  description = 'Audit and fix how ChatGPT Search, Perplexity, and Claude Search crawl, parse, and cite your website.',
  canonicalPath = '/',
  appUrl = 'http://127.0.0.1:3847',
  lang = 'en',
  user = null,
  workspace = null,
  whiteLabel = null,
  extraJsonLd = null,
  content = '',
}) {
  const t = DICT[lang] || DICT.en;
  const canonical = `${appUrl}${canonicalPath}`;
  const isWl = Boolean(whiteLabel && whiteLabel.brandName);
  const displayBrand = isWl ? whiteLabel.brandName : 'CiteGrid';
  const accentColor = isWl && whiteLabel.brandColor ? whiteLabel.brandColor : '#10b981';

  const baseGraph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${appUrl}/#organization`,
        name: displayBrand,
        url: appUrl,
        sameAs: ['https://github.com/citegrid', 'https://x.com/citegrid'],
      },
      {
        '@type': 'WebSite',
        '@id': `${appUrl}/#website`,
        url: appUrl,
        name: displayBrand,
        description,
        publisher: { '@id': `${appUrl}/#organization` },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${appUrl}/#software`,
        name: displayBrand,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, CLI',
        publisher: { '@id': `${appUrl}/#organization` },
        offers: {
          '@type': 'AggregateOffer',
          lowPrice: '0',
          highPrice: '799',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${appUrl}/#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: 'How is CiteGrid different from Ahrefs or Screaming Frog?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Ahrefs and Screaming Frog audit traditional search links and crawls, while CiteGrid scores OAI-SearchBot vs GPTBot separation, /llms.txt specs, @id-linked JSON-LD graphs, Zero-JS SSR visibility, and ships a 6-file Fix Kit.',
            },
          },
          {
            '@type': 'Question',
            name: 'What does the $29 Fix-Pack include?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'A one-time $29 Fix-Pack unlocks the complete tailored 6-file production .zip (llms.txt, llms-full.txt, robots.txt, schema-graph.jsonld, agent.json, and developer handoff guide) for one domain with no subscription.',
            },
          },
        ],
      },
    ],
  };

  if (extraJsonLd) {
    baseGraph['@graph'].push(extraJsonLd);
  }

  const headerHtml = isWl
    ? `<header class="site-header" style="border-bottom-color:${escHtml(accentColor)}">
        <div class="container header-inner">
          <div class="brand">
            <span class="brand-mark" style="background:${escHtml(accentColor)}">${escHtml(displayBrand.slice(0, 2).toUpperCase())}</span>
            <span>${escHtml(displayBrand)}</span>
          </div>
          <div class="muted" style="font-size:0.85rem;">Executive AI Search Visibility Report</div>
        </div>
      </header>`
    : `<header class="site-header">
        <div class="container header-inner">
          <a href="/" class="brand">
            <span class="brand-mark">CG</span>
            <span>CiteGrid</span>
          </a>
          <nav class="nav-links" aria-label="Primary">
            <a href="/">${escHtml(t.navScanner)}</a>
            <a href="/tools/llms-txt-generator">${escHtml(t.navTools)}</a>
            <a href="/guides">${escHtml(t.navGuides)}</a>
            <a href="/index">${escHtml(t.navIndex)}</a>
            <a href="/dashboard">${escHtml(t.navDashboard)}</a>
            <a href="/growth">${escHtml(t.navGrowth)}</a>
          </nav>
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="btn btn-sm" id="langToggleBtn" data-next="${lang === 'en' ? 'tr' : 'en'}">${lang === 'en' ? 'TR' : 'EN'}</button>
            ${
              user
                ? `<a href="/dashboard" class="btn btn-sm btn-primary">${escHtml((workspace?.plan || 'free').toUpperCase())} · ${escHtml(user.name)}</a>`
                : `<a href="/dashboard" class="btn btn-sm">Sign In / License</a>`
            }
          </div>
        </div>
      </header>`;

  const footerHtml = isWl
    ? `<footer class="site-footer"><div class="container">Prepared by ${escHtml(displayBrand)} · AI Search &amp; Agent Readiness Audit</div></footer>`
    : `<footer class="site-footer">
        <div class="container" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:14px;">
          <div>
            <strong>CiteGrid</strong> — ${escHtml(t.brandTag)} · 2026<br>
            <span>Manifests: <a href="/robots.txt">/robots.txt</a> · <a href="/llms.txt">/llms.txt</a> · <a href="/.well-known/agent.json">agent.json</a> · <a href="/sitemap.xml">sitemap.xml</a></span>
          </div>
          <div>
            <a href="/guides">Engineering Guides</a> ·
            <a href="/tools/ai-robots-builder">robots.txt Builder</a> ·
            <a href="/tools/jsonld-entity-graph">JSON-LD Builder</a> ·
            <a href="/#pricing">Pricing &amp; Refund Terms</a> ·
            <span>Support: support@citegrid.dev</span>
          </div>
        </div>
      </footer>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escHtml(title)}</title>
  <meta name="description" content="${escHtml(description)}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="${escHtml(canonical)}">
  <meta property="og:title" content="${escHtml(title)}">
  <meta property="og:description" content="${escHtml(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${escHtml(canonical)}">
  <meta property="article:modified_time" content="2026-12-02T00:00:00Z">
  <link rel="stylesheet" href="/assets/styles.css">
  <script type="application/ld+json">${JSON.stringify(baseGraph)}</script>
</head>
<body>
  ${headerHtml}
  <main class="container">${content}</main>
  ${footerHtml}
  <script src="/assets/app.js" defer></script>
</body>
</html>`;
}
