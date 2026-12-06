import { fetchSiteBundle } from './fetcher.js';
import { parseHtmlDocument } from './htmlParser.js';
import { analyzeRobotsTxt } from './robotsAnalyzer.js';
import { analyzeLlmsManifests } from './llmsAnalyzer.js';
import { analyzeSchemaGraph } from './schemaAnalyzer.js';
import {
  computeVisibilityScore,
  computeProjectedScoreAfterFixKit,
  estimateRevenueAtRisk,
  compareAudits,
} from './scoringEngine.js';
import { generateFixKit } from './fixGenerator.js';
import { PRESET_BUNDLES } from './presets.js';
import { runSiteCrawlAudit } from './siteCrawler.js';

export { buildZipBuffer } from './zipBuilder.js';
export { estimateRevenueAtRisk, compareAudits, PRESET_BUNDLES, runSiteCrawlAudit };

/**
 * Runs a complete AI Search & Agent Visibility audit for url, html, or preset mode.
 */
export async function runAudit({
  mode = 'url',
  url = '',
  html = '',
  domain = '',
  preset = '',
  allowLocalTestTargets = false,
}) {
  const normalizedMode = ['url', 'html', 'preset'].includes(mode) ? mode : 'url';

  let targetUrl = '';
  let resolvedDomain = '';
  let htmlBody = '';
  let htmlHeaders = {};
  let xRobotsTag = '';
  let sitemap = { exists: false, urlCount: 0, latestLastmod: null };
  let robotsFetch = { ok: false, status: 0, body: '' };
  let llmsFetch = { ok: false, status: 0, body: '' };
  let llmsFullFetch = { ok: false, status: 0, body: '' };
  let agentFetch = { ok: false, status: 0, body: '' };
  let wafBlocked = false;
  let fetchDurationMs = 0;
  let fetchError = null;
  let isBenchmarkDemo = false;

  if (normalizedMode === 'preset') {
    const p = PRESET_BUNDLES[preset];
    if (!p) {
      throw new Error(`Unknown benchmark preset "${preset}".`);
    }
    targetUrl = p.targetUrl;
    resolvedDomain = p.domain;
    htmlBody = p.html;
    robotsFetch = { ok: Boolean(p.robotsTxt), status: p.robotsTxt ? 200 : 404, body: p.robotsTxt || '' };
    llmsFetch = { ok: Boolean(p.llmsTxt), status: p.llmsTxt ? 200 : 404, body: p.llmsTxt || '' };
    llmsFullFetch = { ok: Boolean(p.llmsFullTxt), status: p.llmsFullTxt ? 200 : 404, body: p.llmsFullTxt || '' };
    agentFetch = { ok: Boolean(p.agentJson), status: p.agentJson ? 200 : 404, body: p.agentJson || '' };
    isBenchmarkDemo = true;
  } else if (normalizedMode === 'html') {
    const cleanHtml = String(html || '').trim();
    if (cleanHtml.length < 20) {
      throw new Error('Please paste at least 20 characters of HTML markup to audit.');
    }
    if (cleanHtml.length > 2 * 1024 * 1024) {
      throw new Error('Pasted HTML exceeds the 2 MB limit.');
    }
    const cleanDom = String(domain || 'pasted-site.com')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/[^a-z0-9.-]/g, '') || 'pasted-site.com';
    resolvedDomain = cleanDom;
    targetUrl = `https://${cleanDom}/`;
    htmlBody = cleanHtml;
  } else {
    const bundle = await fetchSiteBundle(url, { allowLocalTestTargets });
    targetUrl = bundle.targetUrl;
    resolvedDomain = bundle.domain;
    fetchDurationMs = bundle.fetchDurationMs;
    htmlHeaders = bundle.html?.headers || {};
    xRobotsTag = bundle.xRobotsTag || '';
    sitemap = bundle.sitemap || sitemap;
    robotsFetch = bundle.robotsTxt || robotsFetch;
    llmsFetch = bundle.llmsTxt || llmsFetch;
    llmsFullFetch = bundle.llmsFullTxt || llmsFullFetch;
    agentFetch = bundle.agentJson || agentFetch;

    if (bundle.html?.wafBlocked) {
      wafBlocked = true;
      htmlBody = bundle.html.body || '';
      fetchError = 'Edge WAF / Cloudflare bot challenge intercepted the crawler.';
    } else if (!bundle.html?.ok && !bundle.html?.body) {
      throw new Error(
        `Unable to fetch ${targetUrl} (${bundle.html?.error || 'no response'}). Use Paste HTML mode if the site sits behind a private firewall.`
      );
    } else {
      htmlBody = bundle.html.body || '';
    }
  }

  const htmlDoc = parseHtmlDocument(htmlBody, targetUrl, htmlHeaders);
  const robots = analyzeRobotsTxt(robotsFetch);
  const llms = analyzeLlmsManifests(llmsFetch, llmsFullFetch, agentFetch);
  const schema = analyzeSchemaGraph(htmlDoc.jsonLdBlocks);

  const scored = computeVisibilityScore({
    htmlDoc,
    robots,
    llms,
    schema,
    sitemap,
    xRobotsTag,
    wafBlocked,
    inputMode: normalizedMode,
  });

  const fixKit = generateFixKit({
    domain: resolvedDomain,
    targetUrl,
    htmlDoc,
    robots,
    schema,
  });

  const projectedImpact = computeProjectedScoreAfterFixKit({
    currentScore: scored.overallScore,
    htmlDoc,
    fixKit,
    sitemap,
  });

  const revenueImpact = estimateRevenueAtRisk({
    monthlyTraffic: 25000,
    conversionRate: 2.2,
    avgValue: 99,
    score: scored.overallScore,
    scenario: 'base',
  });

  return {
    domain: resolvedDomain,
    targetUrl,
    inputMode: normalizedMode,
    overallScore: scored.overallScore,
    grade: scored.grade,
    pillars: scored.pillars,
    findings: scored.findings,
    botsMatrix: robots.matrix,
    fixKit,
    isBenchmarkDemo,
    meta: {
      title: htmlDoc.title,
      description: htmlDoc.description,
      wordCount: htmlDoc.wordCount,
      textToHtmlRatio: htmlDoc.textToHtmlRatio,
      isEmptySpaShell: htmlDoc.isEmptySpaShell,
      detectedStack: htmlDoc.detectedStack,
      xray: htmlDoc.xray,
      hreflangLinks: htmlDoc.hreflangLinks,
      navLinks: htmlDoc.internalLinks.filter((l) => l.inNav || l.isCleanHub).slice(0, 8),
      xRobotsTag,
      sitemap,
      projectedImpact,
      wafBlocked,
      wafRecoveryHint: wafBlocked
        ? 'Your WAF/Cloudflare returned HTTP 403/challenge. Switch to Paste HTML mode to inspect markup immediately, and add a WAF Skip rule for OAI-SearchBot, Claude-SearchBot, and PerplexityBot (see /guides/cloudflare-waf-ai-bots).'
        : null,
      fetchError,
      fetchDurationMs,
      llmsSpecScore: llms.llmsSpecScore,
      llmsLintErrors: llms.lintErrors,
      llmsTokenEstimate: llms.tokenEstimate,
      detectedSchemaTypes: schema.detectedTypes,
      schemaParseErrors: schema.parseErrors,
      sitemaps: robots.sitemaps,
      revenueImpact,
    },
  };
}
