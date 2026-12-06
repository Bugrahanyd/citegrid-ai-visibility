import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { validatePublicUrl, isPrivateOrReservedIp } from '../src/engine/ssrf.js';
import { analyzeRobotsTxt } from '../src/engine/robotsAnalyzer.js';
import { analyzeLlmsManifests } from '../src/engine/llmsAnalyzer.js';
import { analyzeSchemaGraph } from '../src/engine/schemaAnalyzer.js';
import { computeVisibilityScore, computeProjectedScoreAfterFixKit, estimateRevenueAtRisk } from '../src/engine/scoringEngine.js';
import { parseHtmlDocument, decodeHtmlEntities, detectTechStack } from '../src/engine/htmlParser.js';
import { buildZipBuffer } from '../src/engine/zipBuilder.js';
import { verifyWebhookSignature } from '../src/billing/webhooks.js';
import { buildHostedCheckoutUrl } from '../src/billing/checkoutUrl.js';
import { generateFixKit } from '../src/engine/fixGenerator.js';

test('SSRF blocks loopback, metadata, private IPs, file://, and credentials', async () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.1'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  await assert.rejects(() => validatePublicUrl('http://127.0.0.1:8080'), /blocked/i);
  await assert.rejects(() => validatePublicUrl('http://169.254.169.254/latest/meta-data/'), /blocked/i);
  await assert.rejects(() => validatePublicUrl('http://localhost:3000'), /blocked/i);
  await assert.rejects(() => validatePublicUrl('file:///etc/passwd'), /only http/i);
  await assert.rejects(() => validatePublicUrl('https://user:pass@example.com'), /credentials/i);
});

test('robotsAnalyzer evaluates 8 AI bots with longest-match precedence', () => {
  const txt = `
    User-agent: OAI-SearchBot
    Allow: /

    User-agent: GPTBot
    Disallow: /

    User-agent: *
    Disallow: /private
    Allow: /
    Sitemap: https://example.com/sitemap.xml
  `;
  const out = analyzeRobotsTxt({ ok: true, status: 200, body: txt });
  assert.equal(out.matrix.length, 8);
  const oai = out.matrix.find((b) => b.bot === 'OAI-SearchBot');
  const gpt = out.matrix.find((b) => b.bot === 'GPTBot');
  const perp = out.matrix.find((b) => b.bot === 'PerplexityBot');
  assert.equal(oai.allowed, true);
  assert.equal(gpt.allowed, false);
  assert.equal(perp.allowed, true);
  assert.equal(out.blockedSearchBots.length, 0);
  assert.equal(out.sitemaps[0], 'https://example.com/sitemap.xml');
});

test('llmsAnalyzer scores spec elements and flags bloat > 4000 tokens', () => {
  const goodLlms = `# Acme\n> Summary line.\n\n## Docs\n- [Guide](https://acme.test/docs): Intro\n- [API](https://acme.test/api): Ref\n- [Pricing](https://acme.test/pricing): Plans\n\n## Legal\n- [Terms](https://acme.test/terms): Terms`;
  const res = analyzeLlmsManifests(
    { ok: true, body: goodLlms },
    { ok: true, body: 'Full text' },
    { ok: true, body: '{"name":"Acme","url":"https://acme.test"}' }
  );
  assert.equal(res.llmsSpecScore, 100);
  assert.equal(res.bloatWarning, false);
  assert.equal(res.agentJsonValid, true);

  const huge = `# Acme\n` + 'token '.repeat(5000);
  const resBloat = analyzeLlmsManifests({ ok: true, body: huge }, { ok: false, body: '' }, { ok: false, body: '' });
  assert.equal(resBloat.bloatWarning, true);
});

test('schemaAnalyzer catches JSON-LD syntax errors and evaluates @id linking', () => {
  const bad = '{ "@context": "https://schema.org", "@type": "Organization", }';
  const good = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': 'https://x.test/#org', name: 'X', sameAs: ['https://x.com/x'] },
      {
        '@type': 'WebSite',
        '@id': 'https://x.test/#site',
        publisher: { '@id': 'https://x.test/#org' },
      },
      {
        '@type': 'FAQPage',
        mainEntity: [{ '@type': 'Question', name: 'Q', acceptedAnswer: { '@type': 'Answer', text: 'A' } }],
      },
    ],
  });
  const parsed = analyzeSchemaGraph([bad, good]);
  assert.equal(parsed.parseErrors.length, 1);
  assert.equal(parsed.validBlocksCount, 1);
  assert.equal(parsed.hasOrganization, true);
  assert.equal(parsed.hasGraphLinking, true);
  assert.equal(parsed.hasFaqItems, true);
  assert.equal(parsed.hasSameAs, true);
});

test('zipBuilder produces valid PKZIP headers and round-trips compressed payload', () => {
  const files = {
    'llms.txt': '# Demo\n> Works great\n',
    'robots.txt': 'User-agent: *\nAllow: /\n',
  };
  const zip = buildZipBuffer(files);
  assert.equal(zip.readUInt32LE(0), 0x04034b50); // Local header signature
  // Extract first entry and inflate
  const fnameLen = zip.readUInt16LE(26);
  const extraLen = zip.readUInt16LE(28);
  const compSize = zip.readUInt32LE(18);
  const dataStart = 30 + fnameLen + extraLen;
  const inflated = zlib.inflateRawSync(zip.subarray(dataStart, dataStart + compSize)).toString('utf8');
  assert.equal(inflated, files['llms.txt']);
});

test('verifyWebhookSignature validates HMAC-SHA256 for LemonSqueezy, Stripe, and Sandbox', () => {
  const secret = 'test_secret_123';
  const raw = Buffer.from(JSON.stringify({ event_id: 'evt_1', plan: 'pro' }), 'utf8');
  const hexSig = crypto.createHmac('sha256', secret).update(raw).digest('hex');

  assert.equal(
    verifyWebhookSignature({
      provider: 'lemonsqueezy',
      rawBody: raw,
      headers: { 'x-signature': hexSig },
      secret,
      sandboxMode: false,
    }).ok,
    true
  );

  assert.equal(
    verifyWebhookSignature({
      provider: 'lemonsqueezy',
      rawBody: raw,
      headers: { 'x-signature': 'deadbeef' },
      secret,
      sandboxMode: false,
    }).ok,
    false
  );

  const ts = '1700000000';
  const stripeSig = crypto.createHmac('sha256', secret).update(`${ts}.${raw.toString('utf8')}`).digest('hex');
  assert.equal(
    verifyWebhookSignature({
      provider: 'stripe',
      rawBody: raw,
      headers: { 'stripe-signature': `t=${ts},v1=${stripeSig}` },
      secret,
      sandboxMode: false,
    }).ok,
    true
  );

  assert.equal(
    verifyWebhookSignature({
      provider: 'sandbox',
      rawBody: raw,
      headers: { 'x-citegrid-sandbox-signature': hexSig },
      secret,
      sandboxMode: false,
    }).ok,
    false
  );
});

test('scoringEngine + revenue calculator produce deterministic math', () => {
  const doc = parseHtmlDocument('<html><body><div id="root"></div></body></html>', 'https://spa.test/');
  const robots = analyzeRobotsTxt({ ok: true, status: 200, body: 'User-agent: *\nDisallow: /' });
  const llms = analyzeLlmsManifests({ ok: false }, { ok: false }, { ok: false });
  const schema = analyzeSchemaGraph([]);
  const res = computeVisibilityScore({ htmlDoc: doc, robots, llms, schema });
  assert.ok(res.overallScore < 20);
  assert.equal(res.grade, 'F');

  const rev = estimateRevenueAtRisk({ monthlyTraffic: 10000, conversionRate: 2, avgValue: 100, score: 50, scenario: 'base' });
  assert.equal(rev.baselineMonthlyRevenue, 20000);
  assert.equal(rev.monthlyAtRisk, 2200); // 20000 * 0.22 * 0.50
});

test('v4.0 decoders, stack detection, X-Robots-Tag, projection, and checkout URL metadata', () => {
  assert.equal(decodeHtmlEntities('This week&#x27;s deals &mdash; 50% off'), "This week's deals — 50% off");
  assert.equal(detectTechStack('<script id="__NEXT_DATA__"></script>', {}), 'Next.js');
  assert.equal(detectTechStack('<script>window.Shopify={}</script>', {}), 'Shopify');

  const html = '<html><head><title>Acme Cloud</title><meta name="description" content="Cloud monitoring for engineering teams."></head><body><main><h1>Acme</h1><p>' + 'Fast telemetry '.repeat(30) + '</p></main></body></html>';
  const doc = parseHtmlDocument(html, 'https://acme.test/', { 'x-powered-by': 'Next.js' });
  const robots = analyzeRobotsTxt({ ok: true, status: 200, body: 'User-agent: *\nAllow: /' });
  const llms = analyzeLlmsManifests({ ok: false }, { ok: false }, { ok: false });
  const schema = analyzeSchemaGraph([]);

  const blocked = computeVisibilityScore({ htmlDoc: doc, robots, llms, schema, xRobotsTag: 'noindex, noai' });
  assert.ok(blocked.findings.some((f) => f.code === 'X_ROBOTS_TAG_NOINDEX'));

  const fixKit = generateFixKit({ domain: 'acme.test', targetUrl: 'https://acme.test/', htmlDoc: doc, robots, schema });
  const proj = computeProjectedScoreAfterFixKit({ currentScore: blocked.overallScore, htmlDoc: doc, fixKit, sitemap: { exists: true, urlCount: 5, latestLastmod: '2026-12-01' } });
  assert.ok(proj.projectedScore > blocked.overallScore);

  const lsUrl = buildHostedCheckoutUrl({
    provider: 'lemonsqueezy',
    baseUrl: 'https://store.lemonsqueezy.com/checkout/buy/abc',
    workspaceId: 'ws_123',
    email: 'a@b.com',
    plan: 'pro',
    billingCycle: 'yearly',
    appUrl: 'https://citegrid.dev',
  });
  assert.ok(lsUrl.includes('ws_123'));
  assert.ok(lsUrl.includes('https%3A%2F%2Fcitegrid.dev%2Factivate'));
});
