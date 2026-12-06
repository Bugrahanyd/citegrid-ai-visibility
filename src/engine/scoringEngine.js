import { parseRobotsTxt, analyzeRobotsTxt } from './robotsAnalyzer.js';
import { analyzeLlmsManifests } from './llmsAnalyzer.js';
import { analyzeSchemaGraph } from './schemaAnalyzer.js';

/**
 * Deterministic 6-pillar AI Search & Agent Visibility scoring engine + revenue + Fix-Kit projection.
 */

export function scoreToGrade(score) {
  if (score >= 95) return 'A+';
  if (score >= 88) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 45) return 'D';
  return 'F';
}

export function estimateRevenueAtRisk({
  monthlyTraffic = 25000,
  conversionRate = 2.2,
  avgValue = 99,
  score = 50,
  scenario = 'base',
}) {
  const traffic = Math.max(0, Number(monthlyTraffic) || 0);
  const cvr = Math.max(0, Math.min(100, Number(conversionRate) || 0)) / 100;
  const acv = Math.max(0, Number(avgValue) || 0);
  const visibilityGap = Math.max(0, (100 - Math.min(100, Math.max(0, Number(score) || 0))) / 100);

  const aiShareByScenario = {
    conservative: 0.12,
    base: 0.22,
    upside: 0.35,
  };
  const aiDiscoveryShare = aiShareByScenario[scenario] ?? aiShareByScenario.base;
  const baselineMonthlyRevenue = Math.round(traffic * cvr * acv);
  const monthlyAtRisk = Math.round(baselineMonthlyRevenue * aiDiscoveryShare * visibilityGap);
  const annualAtRisk = monthlyAtRisk * 12;

  return {
    scenario: scenario in aiShareByScenario ? scenario : 'base',
    aiDiscoverySharePct: Math.round(aiDiscoveryShare * 100),
    visibilityGapPct: Math.round(visibilityGap * 100),
    baselineMonthlyRevenue,
    monthlyAtRisk,
    annualAtRisk,
    formula: `${traffic.toLocaleString('en-US')} visits × ${(cvr * 100).toFixed(1)}% CVR × $${acv} ACV × ${Math.round(aiDiscoveryShare * 100)}% AI-Search Share × ${Math.round(visibilityGap * 100)}% Visibility Gap`,
  };
}

export function computeVisibilityScore({
  htmlDoc,
  robots,
  llms,
  schema,
  sitemap = { exists: false, urlCount: 0, latestLastmod: null },
  xRobotsTag = '',
  wafBlocked = false,
  inputMode = 'url',
}) {
  const findings = [];
  const xRobLower = String(xRobotsTag || '').toLowerCase();
  const xRobotsBlocked = /\b(noindex|noai|noimageai)\b/.test(xRobLower);

  // --- Pillar 1: AI Crawler Governance (Weight 20%) ---
  let p1 = 0;
  const p1Checks = [];
  if (inputMode === 'html') {
    p1 = htmlDoc.noindexFlag ? 20 : 65;
    p1Checks.push({ label: 'HTML meta robots indexable', passed: !htmlDoc.noindexFlag, points: htmlDoc.noindexFlag ? 0 : 65, maxPoints: 65 });
    p1Checks.push({ label: 'Live /robots.txt verified (requires URL scan)', passed: false, points: 0, maxPoints: 35 });
    findings.push({
      severity: htmlDoc.noindexFlag ? 'critical' : 'medium',
      pillar: 'crawler_governance',
      code: htmlDoc.noindexFlag ? 'META_NOINDEX' : 'ROBOTS_UNVERIFIED_HTML_MODE',
      title: htmlDoc.noindexFlag
        ? 'Page has <meta name="robots" content="noindex">'
        : 'Live /robots.txt could not be checked in Paste HTML mode',
      impactPoints: htmlDoc.noindexFlag ? 16 : 7,
      technicalDetail: htmlDoc.noindexFlag
        ? `Detected meta robots="${htmlDoc.metaRobots}" which suppresses search and AI grounding indexing.`
        : 'Paste HTML mode analyzes markup directly. Run a Live URL scan or deploy the generated robots.txt.',
      plainEnglishDetail: htmlDoc.noindexFlag
        ? 'Your page explicitly tells search and AI engines not to list it.'
        : 'Because only raw HTML was pasted, we generated a clean robots.txt for your developer to verify.',
      fixAction: htmlDoc.noindexFlag
        ? 'Remove noindex from public marketing, pricing, and documentation pages.'
        : 'Verify /robots.txt allows OAI-SearchBot, Claude-SearchBot, and PerplexityBot.',
    });
  } else if (wafBlocked) {
    p1 = 25;
    p1Checks.push({ label: 'Origin reachable without WAF bot challenge', passed: false, points: 25, maxPoints: 100 });
    findings.push({
      severity: 'critical',
      pillar: 'crawler_governance',
      code: 'WAF_CHALLENGE_BLOCKING_BOTS',
      title: 'Edge WAF / Cloudflare Challenge Blocking Automated AI Fetchers',
      impactPoints: 15,
      technicalDetail: 'Origin returned HTTP 403/429 or an interstitial bot-challenge page to CiteGridBot.',
      plainEnglishDetail:
        'Your security firewall is stopping automated AI search bots before they can even read your site.',
      fixAction:
        'Allow verified AI search user-agents (OAI-SearchBot, Claude-SearchBot, PerplexityBot) in Cloudflare/WAF rules, or paste your rendered HTML in Paste HTML mode.',
    });
  } else {
    const blockedSearchCount = robots.blockedSearchBots.length;
    const searchAllowedPts = blockedSearchCount === 0 ? 55 : Math.max(0, 40 - blockedSearchCount * 15);
    const robotsFilePts = robots.exists ? 20 : 0;
    const explicitAllowPts = robots.hasExplicitAiSearchAllow ? 15 : 0;
    const sitemapPts = robots.sitemaps.length > 0 || sitemap.exists ? 10 : 0;

    p1Checks.push({ label: 'OAI-SearchBot, Claude-SearchBot, PerplexityBot allowed', passed: blockedSearchCount === 0, points: searchAllowedPts, maxPoints: 55 });
    p1Checks.push({ label: '/robots.txt present', passed: robots.exists, points: robotsFilePts, maxPoints: 20 });
    p1Checks.push({ label: 'Explicit AI search bot Allow directives', passed: robots.hasExplicitAiSearchAllow, points: explicitAllowPts, maxPoints: 15 });
    p1Checks.push({ label: 'XML Sitemap declared or reachable', passed: sitemapPts > 0, points: sitemapPts, maxPoints: 10 });

    if (blockedSearchCount > 0) {
      p1 = searchAllowedPts;
      findings.push({
        severity: 'critical',
        pillar: 'crawler_governance',
        code: 'AI_SEARCH_BOTS_BLOCKED',
        title: `${blockedSearchCount} AI Search Bot(s) Blocked in robots.txt`,
        impactPoints: 18,
        technicalDetail: `Blocked critical citation bots: ${robots.blockedSearchBots.map((b) => `${b.bot} (${b.matchedRule})`).join(', ')}.`,
        plainEnglishDetail:
          'Your site is accidentally telling ChatGPT Search, Perplexity, or Claude Search to stay out. You are invisible in live AI answers.',
        fixAction: 'Add explicit Allow: / directives for OAI-SearchBot, Claude-SearchBot, and PerplexityBot.',
      });
    } else {
      p1 = searchAllowedPts + robotsFilePts + explicitAllowPts + sitemapPts;
      if (!robots.exists) {
        findings.push({
          severity: 'medium',
          pillar: 'crawler_governance',
          code: 'ROBOTS_TXT_MISSING',
          title: 'Missing /robots.txt and Explicit AI Crawler Policy',
          impactPoints: 8,
          technicalDetail: 'Origin returned no /robots.txt. Implicit allow applies, but you lack sitemap hints and training-vs-search separation.',
          plainEnglishDetail: 'You do not have a /robots.txt traffic-control file yet.',
          fixAction: 'Deploy our generated robots.txt to explicitly welcome AI search bots and declare your sitemap.',
        });
      } else {
        findings.push({
          severity: 'pass',
          pillar: 'crawler_governance',
          code: 'AI_SEARCH_BOTS_ALLOWED',
          title: 'All Major AI Search & Citation Bots Allowed',
          impactPoints: 0,
          technicalDetail: 'OAI-SearchBot, Claude-SearchBot, and PerplexityBot are permitted to crawl /.',
          plainEnglishDetail: 'AI search engines are allowed to read your website.',
          fixAction: 'Keep monitoring robots.txt across deploys to avoid accidental Disallow: / regressions.',
        });
      }
    }

    if (htmlDoc.noindexFlag) {
      p1 = Math.max(0, p1 - 50);
      findings.push({
        severity: 'critical',
        pillar: 'crawler_governance',
        code: 'META_NOINDEX',
        title: 'Page Contains meta robots="noindex"',
        impactPoints: 12,
        technicalDetail: `meta robots="${htmlDoc.metaRobots}" overrides crawl allowance for indexing.`,
        plainEnglishDetail: 'A hidden tag on the page asks search engines not to show it in results.',
        fixAction: 'Change meta robots to "index, follow" on public pages.',
      });
    }

    if (xRobotsBlocked) {
      p1 = Math.max(0, p1 - 55);
      p1Checks.push({ label: 'HTTP X-Robots-Tag permits indexing & AI grounding', passed: false, points: 0, maxPoints: 0 });
      findings.push({
        severity: 'critical',
        pillar: 'crawler_governance',
        code: 'X_ROBOTS_TAG_NOINDEX',
        title: `HTTP Header X-Robots-Tag Blocks Indexing (${xRobotsTag})`,
        impactPoints: 14,
        technicalDetail: `Server sent HTTP header "X-Robots-Tag: ${xRobotsTag}", which silently blocks search/AI indexing even when robots.txt allows /`,
        plainEnglishDetail: 'Your web server is sending a hidden response header telling search and AI crawlers not to index this page.',
        fixAction: 'Remove noindex/noai from HTTP X-Robots-Tag headers on production routes.',
      });
    }
  }

  // --- Pillar 2: AI Discovery Manifests (/llms.txt & agent.json) (Weight 20%) ---
  let p2 = 0;
  const p2Checks = [];
  if (inputMode === 'html') {
    p2 = 20;
    p2Checks.push({ label: 'Root /llms.txt & agent.json verification (requires URL scan)', passed: false, points: 20, maxPoints: 100 });
    findings.push({
      severity: 'high',
      pillar: 'discovery_manifests',
      code: 'LLMS_TXT_NOT_DEPLOYED_IN_HTML',
      title: 'Deploy /llms.txt & /.well-known/agent.json at Domain Root',
      impactPoints: 16,
      technicalDetail: 'HTML-only scans cannot verify root manifests. Your tailored llms.txt and agent.json are ready in the Fix Kit.',
      plainEnglishDetail: 'AI tools look for a clean cheat-sheet file called /llms.txt on your domain.',
      fixAction: 'Upload the generated llms.txt and .well-known/agent.json files to your site root.',
    });
  } else {
    const llmsPts = llms.llmsExists ? Math.round(llms.llmsSpecScore * 0.65) : 0;
    const llmsFullPts = llms.llmsExists && llms.llmsFullExists ? 15 : 0;
    const agentPts = llms.agentJsonValid ? 20 : 0;
    p2 = llmsPts + llmsFullPts + agentPts;

    p2Checks.push({ label: 'Valid /llms.txt matching llmstxt.org spec', passed: llms.llmsExists && llms.llmsSpecScore >= 75, points: llmsPts, maxPoints: 65 });
    p2Checks.push({ label: 'Expanded /llms-full.txt available', passed: llmsFullPts > 0, points: llmsFullPts, maxPoints: 15 });
    p2Checks.push({ label: 'Valid /.well-known/agent.json manifest', passed: llms.agentJsonValid, points: agentPts, maxPoints: 20 });

    if (llms.llmsExists) {
      if (llms.bloatWarning) {
        findings.push({
          severity: 'medium',
          pillar: 'discovery_manifests',
          code: 'LLMS_TXT_BLOATED',
          title: `/llms.txt Exceeds Recommended Token Budget (${llms.tokenEstimate} est. tokens)`,
          impactPoints: 6,
          technicalDetail: 'llms.txt exceeds 4,000 tokens. Move verbose reference copy into /llms-full.txt and keep /llms.txt curated.',
          plainEnglishDetail: 'Your AI cheat-sheet file is too long and may be truncated by AI readers.',
          fixAction: 'Trim /llms.txt under 2,500 tokens and offload details to /llms-full.txt.',
        });
      } else if (llms.llmsSpecScore < 75) {
        findings.push({
          severity: 'medium',
          pillar: 'discovery_manifests',
          code: 'LLMS_TXT_PARTIAL_SPEC',
          title: `/llms.txt Exists But Missing Spec Elements (Spec Score ${llms.llmsSpecScore}/100)`,
          impactPoints: 8,
          technicalDetail: `H1=${llms.hasH1}, SummaryBlockquote=${llms.hasBlockquote}, H2Sections=${llms.h2Count}, ValidLinks=${llms.validLinksCount}.`,
          plainEnglishDetail: 'You started an /llms.txt file, but it lacks key headings or structured links AI models expect.',
          fixAction: 'Replace /llms.txt with the compliant version from your Fix Kit.',
        });
      } else {
        findings.push({
          severity: 'pass',
          pillar: 'discovery_manifests',
          code: 'LLMS_TXT_VALID',
          title: 'Spec-Compliant /llms.txt Detected',
          impactPoints: 0,
          technicalDetail: `${llms.h2Count} sections, ${llms.validLinksCount} curated markdown links (~${llms.tokenEstimate} tokens).`,
          plainEnglishDetail: 'Your site publishes a clean, machine-friendly summary at /llms.txt.',
          fixAction: 'Keep /llms.txt synced whenever pricing or core product URLs change.',
        });
      }
      if (!llms.agentJsonValid) {
        findings.push({
          severity: 'medium',
          pillar: 'discovery_manifests',
          code: 'AGENT_JSON_MISSING',
          title: 'Missing /.well-known/agent.json Discovery Manifest',
          impactPoints: 4,
          technicalDetail: 'No valid JSON manifest found at /.well-known/agent.json for autonomous agent capability discovery.',
          plainEnglishDetail: 'Autonomous AI assistants cannot discover structured actions or docs endpoints automatically.',
          fixAction: 'Publish the generated agent.json file under /.well-known/agent.json.',
        });
      }
    } else {
      findings.push({
        severity: 'high',
        pillar: 'discovery_manifests',
        code: 'LLMS_TXT_MISSING',
        title: 'Missing /llms.txt AI Discovery Manifest',
        impactPoints: 16,
        technicalDetail: 'GET /llms.txt did not return a valid Markdown index following the llmstxt.org specification.',
        plainEnglishDetail: 'You have no /llms.txt file, forcing AI crawlers to guess which pages matter most.',
        fixAction: 'Publish the tailored /llms.txt and /llms-full.txt generated in your Fix Kit.',
      });
    }
  }

  // --- Pillar 3: Entity & Offer Knowledge Graph (JSON-LD) (Weight 20%) ---
  let p3 = 0;
  const p3Checks = [];
  if (schema.parseErrors.length > 0) {
    findings.push({
      severity: 'critical',
      pillar: 'entity_schema',
      code: 'JSONLD_SYNTAX_ERROR',
      title: `${schema.parseErrors.length} Broken JSON-LD Block(s) Failing Validation`,
      impactPoints: 14,
      technicalDetail: `Block #${schema.parseErrors[0].blockIndex}: ${schema.parseErrors[0].message}`,
      plainEnglishDetail: 'Your structured data code contains a syntax typo, so AI engines ignore the entire block.',
      fixAction: 'Replace broken <script type="application/ld+json"> tags with the validated graph in your Fix Kit.',
    });
  }

  const orgPts = schema.validBlocksCount > 0 && schema.hasOrganization ? 22 : 0;
  const wsPts = schema.validBlocksCount > 0 && schema.hasWebSite ? 15 : 0;
  const commPts = schema.validBlocksCount > 0 && (schema.hasCommercialEntity || schema.hasContentEntity) ? 20 : 0;
  const linkPts = schema.validBlocksCount > 0 && schema.hasGraphLinking ? 18 : 0;
  const offerFaqPts = schema.validBlocksCount > 0 && (schema.hasOfferPrice || schema.hasFaqItems) ? 15 : 0;
  const sameAsPts = schema.validBlocksCount > 0 && schema.hasSameAs ? 10 : 0;
  p3 = orgPts + wsPts + commPts + linkPts + offerFaqPts + sameAsPts;

  p3Checks.push({ label: 'Organization / LocalBusiness schema', passed: orgPts > 0, points: orgPts, maxPoints: 22 });
  p3Checks.push({ label: 'WebSite schema', passed: wsPts > 0, points: wsPts, maxPoints: 15 });
  p3Checks.push({ label: 'Product / SoftwareApplication / Article entity', passed: commPts > 0, points: commPts, maxPoints: 20 });
  p3Checks.push({ label: '@id cross-linked @graph', passed: linkPts > 0, points: linkPts, maxPoints: 18 });
  p3Checks.push({ label: 'Offer pricing or FAQPage schema', passed: offerFaqPts > 0, points: offerFaqPts, maxPoints: 15 });
  p3Checks.push({ label: 'External sameAs authority links', passed: sameAsPts > 0, points: sameAsPts, maxPoints: 10 });

  if (schema.validBlocksCount > 0) {
    if (!schema.hasGraphLinking || !schema.hasOrganization) {
      findings.push({
        severity: 'high',
        pillar: 'entity_schema',
        code: 'SCHEMA_GRAPH_INCOMPLETE',
        title: 'JSON-LD Entities Are Missing or Disconnected (@id Graph Incomplete)',
        impactPoints: 10,
        technicalDetail: `Found types [${schema.detectedTypes.join(', ') || 'none'}], @id links=${schema.linkedReferences}, sameAs=${schema.hasSameAs}.`,
        plainEnglishDetail: 'AI engines see scattered data snippets instead of one verified identity linking your brand, pricing, and FAQs.',
        fixAction: 'Embed the unified @graph JSON-LD block linking Organization, WebSite, Offer, and FAQPage via @id.',
      });
    } else {
      findings.push({
        severity: 'pass',
        pillar: 'entity_schema',
        code: 'SCHEMA_GRAPH_LINKED',
        title: `Linked Schema.org Knowledge Graph (${schema.detectedTypes.slice(0, 4).join(', ')})`,
        impactPoints: 0,
        technicalDetail: `${schema.nodeCount} nodes, ${schema.idCount} @id anchors, ${schema.linkedReferences} cross-links.`,
        plainEnglishDetail: 'Your brand, products, and answers are clearly structured for AI knowledge graphs.',
        fixAction: 'Ensure Offer prices and FAQ items remain identical to visible copy.',
      });
    }
  } else if (schema.parseErrors.length === 0) {
    findings.push({
      severity: 'high',
      pillar: 'entity_schema',
      code: 'JSONLD_MISSING',
      title: 'Zero Schema.org JSON-LD Structured Data Found',
      impactPoints: 20,
      technicalDetail: 'No <script type="application/ld+json"> blocks present in HTML.',
      plainEnglishDetail: 'Your page has no machine-readable business card telling AI what you sell, what it costs, or who runs it.',
      fixAction: 'Paste the Fix Kit schema-graph.jsonld into your site <head>.',
    });
  }

  // --- Pillar 4: Zero-JS / SSR Machine Readability (Weight 15%) ---
  let p4 = 0;
  const p4Checks = [];
  const landmarkCount = Object.values(htmlDoc.landmarks).filter(Boolean).length;
  if (htmlDoc.isEmptySpaShell) {
    p4 = 10;
    p4Checks.push({ label: 'Initial HTTP HTML contains rendered content (non-SPA)', passed: false, points: 10, maxPoints: 100 });
    findings.push({
      severity: 'critical',
      pillar: 'ssr_readability',
      code: 'EMPTY_SPA_SHELL',
      title: `JavaScript-Only Empty Shell (${htmlDoc.wordCount} Words Visible Without JS)`,
      impactPoints: 14,
      technicalDetail: `Detected SPA mount container with only ${htmlDoc.wordCount} words in initial HTTP HTML response. Most AI retrieval crawlers do not execute full client hydration.`,
      plainEnglishDetail:
        'Without running browser JavaScript, your homepage looks almost completely blank to AI search crawlers.',
      fixAction: 'Enable SSR/SSG pre-rendering (Next.js/Astro/Nuxt) or serve edge-rendered HTML to AI search crawlers.',
    });
  } else {
    const wordPts = htmlDoc.wordCount >= 250 ? 35 : htmlDoc.wordCount >= 100 ? 20 : 8;
    const lmPts = Math.min(25, landmarkCount * 6);
    const titlePts = htmlDoc.title.length >= 10 ? 15 : 0;
    const descPts = htmlDoc.description.length >= 40 ? 15 : 0;
    const canonPts = htmlDoc.canonical ? 10 : 0;
    p4 = wordPts + lmPts + titlePts + descPts + canonPts;

    p4Checks.push({ label: '>= 250 SSR words visible without JS', passed: htmlDoc.wordCount >= 250, points: wordPts, maxPoints: 35 });
    p4Checks.push({ label: 'Semantic HTML landmarks (main/header/nav/footer)', passed: landmarkCount >= 4, points: lmPts, maxPoints: 25 });
    p4Checks.push({ label: 'Descriptive <title> tag', passed: titlePts > 0, points: titlePts, maxPoints: 15 });
    p4Checks.push({ label: 'Meta description (>= 40 chars)', passed: descPts > 0, points: descPts, maxPoints: 15 });
    p4Checks.push({ label: 'Canonical URL link tag', passed: canonPts > 0, points: canonPts, maxPoints: 10 });

    if (p4 < 75) {
      findings.push({
        severity: 'medium',
        pillar: 'ssr_readability',
        code: 'THIN_SEMANTIC_SSR_HTML',
        title: `Thin SSR Markup or Missing Semantic Landmarks (${htmlDoc.wordCount} words, ${landmarkCount}/5 landmarks)`,
        impactPoints: 7,
        technicalDetail: `Title=${Boolean(htmlDoc.title)}, MetaDesc=${Boolean(htmlDoc.description)}, Canonical=${Boolean(htmlDoc.canonical)}, Landmarks=${landmarkCount}/5.`,
        plainEnglishDetail: 'Key structural HTML tags (<main>, canonical, or meta description) are missing, reducing machine clarity.',
        fixAction: 'Wrap core copy in <main>/<article>, add a canonical link, and ensure >=300 words render in initial HTML.',
      });
    } else {
      findings.push({
        severity: 'pass',
        pillar: 'ssr_readability',
        code: 'SSR_READABLE',
        title: `Clean Server-Rendered HTML (${htmlDoc.wordCount} Words, ${landmarkCount}/5 Landmarks)`,
        impactPoints: 0,
        technicalDetail: `Text-to-HTML ratio ${(htmlDoc.textToHtmlRatio * 100).toFixed(1)}% with semantic landmarks and metadata.`,
        plainEnglishDetail: 'AI crawlers can read your full page content immediately without needing JavaScript.',
        fixAction: 'Maintain clean semantic landmarks across template updates.',
      });
    }
  }

  // --- Pillar 5: Citation & Answer-Extractability Density (Weight 15%) ---
  const h1Pts = htmlDoc.headingCounts.h1 === 1 ? 20 : htmlDoc.headingCounts.h1 > 1 ? 10 : 0;
  const h2Pts = htmlDoc.headingCounts.h2 >= 2 ? 20 : 0;
  const listPts = htmlDoc.listCount >= 2 ? 18 : 0;
  const tablePts = htmlDoc.tableCount >= 1 ? 15 : 0;
  const faqPts = htmlDoc.faqSignals >= 1 || schema.hasFaqItems ? 15 : 0;
  const factPts = htmlDoc.numericFactsCount >= 4 ? 12 : 0;
  const p5 = h1Pts + h2Pts + listPts + tablePts + faqPts + factPts;

  const p5Checks = [
    { label: 'Single clear H1 heading', passed: h1Pts === 20, points: h1Pts, maxPoints: 20 },
    { label: '>= 2 descriptive H2 sections', passed: h2Pts > 0, points: h2Pts, maxPoints: 20 },
    { label: '>= 2 structured lists', passed: listPts > 0, points: listPts, maxPoints: 18 },
    { label: 'HTML comparison/data table', passed: tablePts > 0, points: tablePts, maxPoints: 15 },
    { label: 'FAQ / <details> Q&A signals', passed: faqPts > 0, points: faqPts, maxPoints: 15 },
    { label: '>= 4 concrete numeric facts/prices', passed: factPts > 0, points: factPts, maxPoints: 12 },
  ];

  if (p5 < 65) {
    findings.push({
      severity: 'medium',
      pillar: 'answer_extractability',
      code: 'LOW_CITATION_STRUCTURE',
      title: 'Low Answer-Extractability (Needs Direct Headings, Tables & FAQ Blocks)',
      impactPoints: 8,
      technicalDetail: `H1=${htmlDoc.headingCounts.h1}, H2=${htmlDoc.headingCounts.h2}, Lists=${htmlDoc.listCount}, Tables=${htmlDoc.tableCount}, NumericFacts=${htmlDoc.numericFactsCount}.`,
      plainEnglishDetail: 'Your copy reads like generic prose instead of clear facts, comparison tables, and direct Q&A blocks that AI likes to quote.',
      fixAction: 'Add a single H1, 3+ descriptive H2 question headings, a comparison table, and an FAQ section backed by FAQPage JSON-LD.',
    });
  } else {
    findings.push({
      severity: 'pass',
      pillar: 'answer_extractability',
      code: 'HIGH_EXTRACTABILITY',
      title: 'Strong Citation-Ready Formatting & Fact Density',
      impactPoints: 0,
      technicalDetail: `Clear heading hierarchy, ${htmlDoc.listCount} lists, ${htmlDoc.tableCount} tables, ${htmlDoc.numericFactsCount} concrete facts.`,
      plainEnglishDetail: 'Your page uses structured headings, facts, and lists that AI answer engines easily quote.',
      fixAction: 'Keep concrete numbers and pricing claims prominent above the fold.',
    });
  }

  // --- Pillar 6: Trust, Freshness & Provenance Signals (Weight 10%) ---
  const legalPts = htmlDoc.hasPrivacyOrLegal ? 25 : 0;
  const contactPts = htmlDoc.hasContactSignal ? 20 : 0;
  const pricingPts = htmlDoc.hasPricingSignal ? 20 : 0;
  const freshPts =
    htmlDoc.author || schema.hasAuthorOrDate || htmlDoc.modifiedTime || htmlDoc.hasExplicitYear || sitemap.latestLastmod
      ? 20
      : 0;
  const ogPts = Object.keys(htmlDoc.openGraph).length >= 2 ? 15 : 0;
  const p6 = legalPts + contactPts + pricingPts + freshPts + ogPts;

  const p6Checks = [
    { label: 'Privacy / Terms / Security links visible', passed: legalPts > 0, points: legalPts, maxPoints: 25 },
    { label: 'Contact / Support signal', passed: contactPts > 0, points: contactPts, maxPoints: 20 },
    { label: 'Transparent pricing or free tier signal', passed: pricingPts > 0, points: pricingPts, maxPoints: 20 },
    { label: 'Freshness date / author / sitemap lastmod', passed: freshPts > 0, points: freshPts, maxPoints: 20 },
    { label: 'OpenGraph metadata (>= 2 tags)', passed: ogPts > 0, points: ogPts, maxPoints: 15 },
  ];

  if (p6 < 60) {
    findings.push({
      severity: 'medium',
      pillar: 'trust_provenance',
      code: 'WEAK_PROVENANCE_SIGNALS',
      title: 'Weak Provenance, Freshness, or Commercial Transparency Signals',
      impactPoints: 5,
      technicalDetail: `LegalLinks=${htmlDoc.hasPrivacyOrLegal}, Contact=${htmlDoc.hasContactSignal}, Pricing=${htmlDoc.hasPricingSignal}, FreshnessDate=${Boolean(freshPts)}.`,
      plainEnglishDetail: 'AI engines prefer citing brands that visibly show contact details, pricing, dates, and legal policies.',
      fixAction: 'Expose clear pricing/contact links, Privacy/Terms links, OpenGraph tags, and a visible last-updated date.',
    });
  }

  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const pillars = {
    crawler_governance: { key: 'crawler_governance', label: 'AI Crawler Governance', weight: 20, score: clamp(p1), checks: p1Checks },
    discovery_manifests: { key: 'discovery_manifests', label: 'AI Discovery Manifests', weight: 20, score: clamp(p2), checks: p2Checks },
    entity_schema: { key: 'entity_schema', label: 'Entity Knowledge Graph', weight: 20, score: clamp(p3), checks: p3Checks },
    ssr_readability: { key: 'ssr_readability', label: 'Zero-JS SSR Readability', weight: 15, score: clamp(p4), checks: p4Checks },
    answer_extractability: { key: 'answer_extractability', label: 'Answer Extractability', weight: 15, score: clamp(p5), checks: p5Checks },
    trust_provenance: { key: 'trust_provenance', label: 'Trust & Provenance', weight: 10, score: clamp(p6), checks: p6Checks },
  };

  const overallScore = Math.round(
    (pillars.crawler_governance.score * 20 +
      pillars.discovery_manifests.score * 20 +
      pillars.entity_schema.score * 20 +
      pillars.ssr_readability.score * 15 +
      pillars.answer_extractability.score * 15 +
      pillars.trust_provenance.score * 10) /
      100
  );

  const severityOrder = { critical: 0, high: 1, medium: 2, pass: 3 };
  findings.sort((a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9));

  return {
    overallScore,
    grade: scoreToGrade(overallScore),
    pillars,
    findings,
  };
}

/**
 * Deterministically projects the new score if the generated 6-file Fix Kit is deployed.
 */
export function computeProjectedScoreAfterFixKit({
  currentScore,
  htmlDoc,
  fixKit,
  sitemap,
}) {
  const simRobots = analyzeRobotsTxt({
    ok: true,
    status: 200,
    body: fixKit.files['robots.txt'],
  });
  const simLlms = analyzeLlmsManifests(
    { ok: true, body: fixKit.files['llms.txt'] },
    { ok: true, body: fixKit.files['llms-full.txt'] },
    { ok: true, body: fixKit.files['agent.json'] }
  );
  const rawJsonLd = fixKit.files['schema-graph.jsonld']
    .replace(/<script[^>]*>/i, '')
    .replace(/<\/script>/i, '')
    .trim();
  const simSchema = analyzeSchemaGraph([...(htmlDoc.jsonLdBlocks || []), rawJsonLd]);

  const projected = computeVisibilityScore({
    htmlDoc,
    robots: simRobots,
    llms: simLlms,
    schema: simSchema,
    sitemap,
    xRobotsTag: '',
    wafBlocked: false,
    inputMode: 'url',
  });

  const projectedScore = Math.max(currentScore, projected.overallScore);
  return {
    currentScore,
    projectedScore,
    projectedGain: Math.max(0, projectedScore - currentScore),
    projectedGrade: scoreToGrade(projectedScore),
  };
}

export function compareAudits(primary, competitor) {
  const pillarDeltas = Object.keys(primary.pillars).map((key) => {
    const p1 = primary.pillars[key];
    const p2 = competitor.pillars[key];
    return {
      key,
      label: p1.label,
      primaryScore: p1.score,
      competitorScore: p2.score,
      delta: p1.score - p2.score,
      winner: p1.score > p2.score ? 'primary' : p1.score < p2.score ? 'competitor' : 'tie',
    };
  });

  const actionGaps = pillarDeltas
    .filter((d) => d.delta < 0)
    .sort((a, b) => a.delta - b.delta)
    .map((d) => `Close ${Math.abs(d.delta)}-point deficit in ${d.label} (${d.primaryScore} vs ${d.competitorScore}).`);

  return {
    primaryDomain: primary.domain,
    competitorDomain: competitor.domain,
    primaryScore: primary.overallScore,
    competitorScore: competitor.overallScore,
    overallDelta: primary.overallScore - competitor.overallScore,
    winner:
      primary.overallScore > competitor.overallScore
        ? primary.domain
        : primary.overallScore < competitor.overallScore
          ? competitor.domain
          : 'tie',
    pillarDeltas,
    actionGaps,
  };
}
