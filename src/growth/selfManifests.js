import { listSeoGuides } from './seoGuides.js';
import { listVsPages } from './vsPages.js';

/**
 * Serves CiteGrid's own 100/100 AI discovery manifests (dogfooding).
 */
export function buildSelfRobotsTxt(appUrl) {
  return `# CiteGrid Official AI-Friendly robots.txt
User-agent: OAI-SearchBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: GPTBot
Allow: /

User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${appUrl}/sitemap.xml
`;
}

export function buildSelfLlmsTxt(appUrl) {
  return `# CiteGrid

> CiteGrid is an AI Search & Agent Visibility Engine that audits websites across 6 deterministic technical pillars, generates ready-to-deploy Fix Kits (llms.txt, robots.txt, JSON-LD, agent.json), and monitors score drift.

## Core Product
- [AI Visibility Scanner](${appUrl}/): Run instant 6-pillar audits via Live URL, Paste HTML, Multi-Page Site Crawl, or Benchmark Demo
- [Benchmark Leaderboard](${appUrl}/index): Public AI visibility scores and industry benchmarks
- [Agency & Team Console](${appUrl}/dashboard): Continuous monitors, white-label reports, bulk CSV audits, and API keys

## Free Micro-Tools & Comparisons
- [llms.txt Generator](${appUrl}/tools/llms-txt-generator): Build spec-compliant /llms.txt files for free
- [AI robots.txt Builder](${appUrl}/tools/ai-robots-builder): Allow OAI-SearchBot, Claude-SearchBot, and PerplexityBot while controlling training crawlers
- [JSON-LD Entity Graph Builder](${appUrl}/tools/jsonld-entity-graph): Create @id-linked Organization, WebSite, and FAQPage schemas
- [CiteGrid vs Ahrefs](${appUrl}/vs/ahrefs): Detailed AI readiness comparison
- [CiteGrid vs Screaming Frog](${appUrl}/vs/screaming-frog): Automated cloud auditing comparison

## Pricing & Machine Endpoints
- [Pricing & Unit Tiers](${appUrl}/#pricing): Free ($0), Fix-Pack ($29 one-time), Pro ($49/mo), Agency ($199/mo), Scale ($799/mo)
- [Technical Guides](${appUrl}/guides): 18 engineering playbooks for Next.js, Shopify, Cloudflare WAF, and Schema.org
- [OpenAPI 3.1 Spec](${appUrl}/openapi.json): Machine-readable API specification
- [Agent Discovery Manifest](${appUrl}/.well-known/agent.json): Structured capability index
`;
}

export function buildSelfLlmsFullTxt(appUrl) {
  const guides = listSeoGuides()
    .map((g) => `- [${g.title}](${appUrl}/guides/${g.slug}): ${g.summary}`)
    .join('\n');

  return `# CiteGrid — Complete Technical & Commercial Specification

> CiteGrid measures and fixes how AI search engines (ChatGPT Search, Perplexity, Claude Search, Gemini) crawl, parse, verify, and cite websites.

Origin: ${appUrl}

## Scoring Architecture (6 Weighted Pillars)
1. AI Crawler Governance (20%): Evaluates RFC 9309 robots.txt rules across OAI-SearchBot, Claude-SearchBot, PerplexityBot, Google-Extended, GPTBot, ClaudeBot, Applebot-Extended, and CCBot, plus HTTP X-Robots-Tag headers.
2. AI Discovery Manifests (20%): Validates /llms.txt, /llms-full.txt, token budget, and /.well-known/agent.json.
3. Entity & Offer Knowledge Graph (20%): Inspects JSON-LD syntax, @id cross-linking, Organization, WebSite, Offer, and FAQPage.
4. Zero-JS / SSR Machine Readability (15%): Detects empty SPA shells and measures server-rendered word density, semantic landmarks, and X-Ray token count.
5. Citation & Answer Extractability (15%): Evaluates heading hierarchy, HTML tables, lists, FAQ signals, and numeric fact density.
6. Trust, Freshness & Provenance (10%): Verifies legal links, contact info, transparent pricing, dates, sitemap lastmod, and OpenGraph tags.

## Plans & Transparent Pricing
- Free Diagnostic: $0 (5 daily audits, full score & findings, free micro-tools, SVG badge)
- Fix-Pack: $29 one-time (complete 6-file downloadable .zip Fix Kit for 1 domain)
- Pro: $49/mo ($39/mo yearly) — unlimited Fix Kits, 10 continuous monitors, competitor benchmarks, 1,000 API req/mo
- Agency: $199/mo ($159/mo yearly) — 100 monitors, white-label reports, bulk CSV scanner, embeddable lead widget, CSV export, 10,000 API req/mo
- Scale: $799/mo — 1,000 monitors, 50,000 API req/mo, CI/CD team gates

## Technical Guides Index
${guides}
`;
}

export function buildSelfAgentJson(appUrl) {
  return JSON.stringify(
    {
      schema_version: '1.0',
      name: 'CiteGrid',
      url: appUrl,
      description:
        'AI Search & Agent Visibility Engine: 6-pillar diagnostics, multi-page crawl, Fix Kit generator, competitor benchmarks, and continuous drift monitoring.',
      documentation_url: `${appUrl}/llms.txt`,
      full_context_url: `${appUrl}/llms-full.txt`,
      openapi_url: `${appUrl}/openapi.json`,
      sitemap_url: `${appUrl}/sitemap.xml`,
      capabilities: ['ai_visibility_audit', 'multi_page_crawl', 'fix_kit_generation', 'drift_monitoring', 'competitor_benchmark'],
      updated_at: '2026-12-02',
    },
    null,
    2
  );
}

export function buildSitemapXml(appUrl, publicAudits = []) {
  const urls = [
    `${appUrl}/`,
    `${appUrl}/index`,
    `${appUrl}/guides`,
    `${appUrl}/tools/llms-txt-generator`,
    `${appUrl}/tools/ai-robots-builder`,
    `${appUrl}/tools/jsonld-entity-graph`,
  ];
  for (const v of listVsPages()) {
    urls.push(`${appUrl}/vs/${v.slug}`);
  }
  for (const g of listSeoGuides()) {
    urls.push(`${appUrl}/guides/${g.slug}`);
  }
  for (const a of publicAudits.slice(0, 50)) {
    urls.push(`${appUrl}/report/${a.slug}`);
  }

  const items = urls
    .map((u) => `  <url><loc>${u}</loc><changefreq>weekly</changefreq></url>`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${items}
</urlset>`;
}
