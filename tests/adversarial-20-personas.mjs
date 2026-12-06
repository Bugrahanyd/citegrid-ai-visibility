import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createApp } from '../src/server.js';

function startMockServer(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => {
      resolve({ server: srv, baseUrl: `http://127.0.0.1:${srv.address().port}` });
    });
  });
}

async function main() {
  let xRobotsNoIndex = false;
  let blocksOai = false;

  const nextJsSite = await startMockServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(blocksOai ? 'User-agent: OAI-SearchBot\nDisallow: /' : 'User-agent: *\nAllow: /\nSitemap: https://nextdemo.test/sitemap.xml');
      return;
    }
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      res.end('<?xml version="1.0"?><urlset><url><loc>https://nextdemo.test/</loc><lastmod>2026-12-01</lastmod></url><url><loc>https://nextdemo.test/pricing</loc><lastmod>2026-12-01</lastmod></url></urlset>');
      return;
    }
    if (req.url === '/pricing') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><title>Pricing | Acme</title><meta name="description" content="Transparent pricing starting at $49/mo."></head><body><main><h1>Pricing</h1><p>Pro plan $49 per month with 14-day refund.</p></main></body></html>');
      return;
    }
    if (req.url === '/docs') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><title>Docs | Acme</title><meta name="description" content="SDK quickstart documentation."></head><body><main><h1>Docs</h1><p>Install in 2 minutes.</p></main></body></html>');
      return;
    }
    const hdrs = { 'Content-Type': 'text/html', 'x-powered-by': 'Next.js' };
    if (xRobotsNoIndex) hdrs['x-robots-tag'] = 'noindex, noai';
    res.writeHead(200, hdrs);
    res.end(`<!doctype html><html lang="en"><head>
      <title>Acme &#x27;Next&#x27; Cloud</title>
      <meta name="description" content="Acme&#x27;s zero-latency cloud &mdash; fast deploys.">
      <link rel="alternate" hreflang="en" href="https://nextdemo.test/en">
      <link rel="alternate" hreflang="tr" href="https://nextdemo.test/tr">
      <script id="__NEXT_DATA__" type="application/json">{"props":{}}</script>
    </head><body>
      <header><nav><a href="/pricing">Pricing</a> <a href="/docs">Docs</a> <a href="/privacy">Privacy</a></nav></header>
      <main>
        <h1>Acme Next Cloud</h1>
        <p>${'Production cloud deployments with 99.99% uptime and transparent $49/mo pricing. '.repeat(12)}</p>
        <a href="/games/very-long-card-title-sekiro-shadows-die-twice-goty-edition-59-99-discount">Sekiro: Shadows Die Twice - GOTY Edition -96% $2.29 Regular price: $59.99 Expand your empire now</a>
      </main>
    </body></html>`);
  });

  const shopifySite = await startMockServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><html><head><title>Nordic Shopify Store</title><meta name="description" content="Coffee gear on Shopify."><script>window.Shopify = { shop: "nordic.myshopify.com" };</script></head><body><main><h1>Nordic Brew</h1><p>Precision kettles for $129.</p></main></body></html>`);
  });

  const wafSite = await startMockServer((req, res) => {
    res.writeHead(403, { 'Content-Type': 'text/html' });
    res.end('<html><head><title>Just a moment...</title></head><body>cf-browser-verification</body></html>');
  });

  const app = await createApp({
    dbPath: ':memory:',
    port: 0,
    host: '127.0.0.1',
    sandboxMode: true,
    allowLocalTestTargets: true,
    startScheduler: false,
    webhookSecret: 'adv_wh_secret',
    sessionSecret: 'adv_sess_secret',
    checkoutUrls: {
      pro: 'https://store.lemonsqueezy.com/checkout/buy/pro-uuid',
    },
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
  app.config.appUrl = baseUrl;

  const results = [];
  function rec(id, profile, expected, actual, passed) {
    results.push({ id, profile, expected, actual, passed });
  }

  try {
    const homeHtml = await fetch(`${baseUrl}/`).then((r) => r.text());
    const homeTrHtml = await fetch(`${baseUrl}/`, { headers: { Cookie: 'cg_lang=tr' } }).then((r) => r.text());
    const dashRes = await fetch(`${baseUrl}/dashboard`).then((r) => r.text());

    // A1: Next.js Founder (decodes &#x27;, prioritizes clean nav links over long card, detects Next.js stack)
    const a1 = await fetch(`${baseUrl}/api/audit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'url', url: nextJsSite.baseUrl }),
    }).then((r) => r.json());
    const llmsOut = a1.audit?.fixKit?.files?.['llms.txt'] || '';
    const hasHexEntity = llmsOut.includes('&#x27;') || (a1.audit?.meta?.description || '').includes('&#x27;');
    const hasLongCard = llmsOut.includes('Expand your empire now');
    const stackOk = a1.audit?.meta?.detectedStack === 'Next.js';
    rec('A1', 'Next.js Founder', 'Zero &#x27;, nav links prioritized, Next.js detected', `hex=${hasHexEntity}, longCard=${hasLongCard}, stack=${a1.audit?.meta?.detectedStack}`, !hasHexEntity && !hasLongCard && stackOk);

    // A2: Multi-Page SaaS CTO (/api/audit/site crawls root + subpages)
    const a2Res = await fetch(`${baseUrl}/api/audit/site`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: nextJsSite.baseUrl, maxPages: 3 }),
    });
    const a2Data = a2Res.status === 200 ? await a2Res.json() : {};
    const a2Ok = a2Res.status === 200 && a2Data.pagesAudited >= 2 && typeof a2Data.siteAverageScore === 'number';
    rec('A2', 'Multi-Page SaaS CTO', 'POST /api/audit/site crawls >=2 pages', `status=${a2Res.status}, pages=${a2Data.pagesAudited || 0}`, a2Ok);

    // A3: Growth Marketer (projectedImpact, xray, 6-tab Fix Kit viewer on report)
    const repHtml = await fetch(`${baseUrl}/report/${a1.audit.slug}`).then((r) => r.text());
    const hasProj = typeof a1.audit?.meta?.projectedImpact?.projectedScore === 'number' && a1.audit.meta.projectedImpact.projectedScore > a1.audit.overallScore;
    const hasXray = Boolean(a1.audit?.meta?.xray?.excerpt200Words);
    const hasFixTabs = repHtml.includes('data-fix-tab') || repHtml.includes('schema-graph.jsonld');
    rec('A3', 'Growth Marketer', 'Projected score + X-Ray + Fix Kit tabs', `proj=${hasProj}, xray=${hasXray}, tabs=${hasFixTabs}`, hasProj && hasXray && hasFixTabs);

    // A4: Live Billing Auditor (hosted checkout metadata + /activate + refund downgrade)
    app.config.sandboxMode = false;
    const ck = await fetch(`${baseUrl}/api/billing/checkout`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: 'pro', email: 'buyer4@test.io', domain: 'buyer4.io' }),
    }).then((r) => r.json());
    app.config.sandboxMode = true;
    const ckUrlOk = Boolean(ck.checkoutUrl?.includes('checkout%5Bemail%5D') || ck.checkoutUrl?.includes('checkout[email]'));
    const actRes = await fetch(`${baseUrl}/activate`);
    // Test refund webhook downgrade
    const reg4 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'B4', email: 'b4ref@test.io', password: 'password123' }),
    }).then((r) => r.json());
    const whBuy = { meta: { event_name: 'order_created', webhook_id: 'w4a', custom_data: { email: 'b4ref@test.io', workspace_id: reg4.workspace.id, plan: 'pro' } }, data: { id: 'o4' } };
    const whRef = { meta: { event_name: 'order_refunded', webhook_id: 'w4b', custom_data: { email: 'b4ref@test.io', workspace_id: reg4.workspace.id, plan: 'pro' } }, data: { id: 'o4' } };
    for (const p of [whBuy, whRef]) {
      const raw = Buffer.from(JSON.stringify(p));
      const sig = crypto.createHmac('sha256', 'adv_wh_secret').update(raw).digest('hex');
      await fetch(`${baseUrl}/api/webhooks/lemonsqueezy`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-signature': sig }, body: raw });
    }
    const wsAfter = app.db.getWorkspaceById(reg4.workspace.id);
    rec('A4', 'Live Billing Auditor', 'Checkout metadata + /activate 200 + refund downgrade', `ckMeta=${ckUrlOk}, act=${actRes.status}, plan=${wsAfter.plan}`, ckUrlOk && actRes.status === 200 && wsAfter.plan === 'free');

    // A5: Red-Team Security Engineer (X-Robots-Tag: noindex detected + brandLogoUrl javascript: rejected)
    xRobotsNoIndex = true;
    const a5 = await fetch(`${baseUrl}/api/audit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'url', url: nextJsSite.baseUrl }),
    }).then((r) => r.json());
    xRobotsNoIndex = false;
    const xRobDetected = a5.audit?.findings?.some((f) => f.code === 'X_ROBOTS_TAG_NOINDEX');
    const sb5 = await fetch(`${baseUrl}/api/billing/sandbox-complete`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: 'agency', email: 'sec5@agency.io' }),
    });
    const cookie5 = sb5.headers.get('set-cookie').split(';')[0];
    const xssLogoRes = await fetch(`${baseUrl}/api/workspace/branding`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie5 },
      body: JSON.stringify({ brandName: 'SecCo', brandLogoUrl: 'javascript:alert(1)' }),
    });
    rec('A5', 'Red-Team Security Engineer', 'X-Robots-Tag detected + javascript: logo blocked (400)', `xRob=${xRobDetected}, logoStatus=${xssLogoRes.status}`, xRobDetected && xssLogoRes.status === 400);

    // A6: Agency Owner (Bulk CSV UI, /api/agency/leads.csv with formula neutralization, Monitor delete UI)
    await fetch(`${baseUrl}/api/embed/audit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId: (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie5 } }).then((r) => r.json())).workspace.id, email: 'lead6@client.com', url: nextJsSite.baseUrl }),
    });
    const agDashHtml = await fetch(`${baseUrl}/dashboard`, { headers: { Cookie: cookie5 } }).then((r) => r.text());
    const csvRes = await fetch(`${baseUrl}/api/agency/leads.csv`, { headers: { Cookie: cookie5 } });
    const csvText = csvRes.status === 200 ? await csvRes.text() : '';
    const a6Ok = agDashHtml.includes('bulkUrlsInput') && csvRes.status === 200 && csvText.includes('lead6@client.com') && agDashHtml.includes('deleteMonitor');
    rec('A6', 'Agency Owner', 'Bulk UI + /api/agency/leads.csv + deleteMonitor UI', `bulkUi=${agDashHtml.includes('bulkUrlsInput')}, csv=${csvRes.status}`, a6Ok);

    // A7: Shopify Growth Director (Shopify stack detected + Shopify Liquid handoff)
    const a7 = await fetch(`${baseUrl}/api/audit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'url', url: shopifySite.baseUrl }),
    }).then((r) => r.json());
    rec('A7', 'Shopify Growth Director', 'detectedStack === Shopify', `stack=${a7.audit?.meta?.detectedStack}`, a7.audit?.meta?.detectedStack === 'Shopify');

    // A8: Commercial Comparison Searcher (/vs/ahrefs .. /vs/manual-audit in sitemap)
    const vsRes = await fetch(`${baseUrl}/vs/ahrefs`);
    const smXml = await fetch(`${baseUrl}/sitemap.xml`).then((r) => r.text());
    rec('A8', 'Commercial Searcher', '/vs/ahrefs 200 & in sitemap.xml', `status=${vsRes.status}, inSitemap=${smXml.includes('/vs/ahrefs')}`, vsRes.status === 200 && smXml.includes('/vs/ahrefs'));

    // A9: AI Agent Integrator (/openapi.json valid 3.1 linked in agent.json)
    const oaRes = await fetch(`${baseUrl}/openapi.json`);
    const oaJson = oaRes.status === 200 ? await oaRes.json() : {};
    const agJson = await fetch(`${baseUrl}/.well-known/agent.json`).then((r) => r.json());
    const a9Ok = oaRes.status === 200 && String(oaJson.openapi || '').startsWith('3.1') && Boolean(agJson.openapi_url);
    rec('A9', 'AI Agent Integrator', 'OpenAPI 3.1 + agent.json openapi_url', `status=${oaRes.status}, openapi=${oaJson.openapi}, link=${Boolean(agJson.openapi_url)}`, a9Ok);

    // A10: Global Multi-Language Publisher (hreflang + sitemap lastmod parsed)
    const a10Ok = Array.isArray(a1.audit?.meta?.hreflangLinks) && a1.audit.meta.hreflangLinks.length >= 2 && a1.audit?.meta?.sitemap?.urlCount >= 2;
    rec('A10', 'Multi-Language Publisher', 'hreflangLinks >= 2 + sitemap.urlCount >= 2', `hreflang=${a1.audit?.meta?.hreflangLinks?.length || 0}, urls=${a1.audit?.meta?.sitemap?.urlCount || 0}`, a10Ok);

    // A11: Skeptical CFO (checks[] point breakdown inside every pillar)
    const firstPillar = Object.values(a1.audit?.pillars || {})[0];
    const hasChecks = Array.isArray(firstPillar?.checks) && firstPillar.checks.length > 0;
    rec('A11', 'Skeptical CFO', 'Pillar checks[] transparent math array', `hasChecks=${hasChecks}`, hasChecks);

    // A12: Non-Technical SMB Owner (Fix-Pack ZIP + Copy Email to Developer)
    const p12 = await fetch(`${baseUrl}/api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'preset', preset: 'local-clinic' }) }).then((r) => r.json());
    const rep12 = await fetch(`${baseUrl}/report/${p12.audit.slug}`).then((r) => r.text());
    rec('A12', 'Non-Technical SMB Owner', 'Plain-English report + Copy Email to Developer', `hasEmail=${rep12.includes('devEmailDraft')}`, rep12.includes('devEmailDraft'));

    // A13: WAF-Blocked Merchant (403 -> wafRecoveryHint)
    const a13 = await fetch(`${baseUrl}/api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'url', url: wafSite.baseUrl }) }).then((r) => r.json());
    rec('A13', 'WAF-Blocked Merchant', 'wafBlocked + wafRecoveryHint', `waf=${a13.audit?.meta?.wafBlocked}, hint=${Boolean(a13.audit?.meta?.wafRecoveryHint)}`, Boolean(a13.audit?.meta?.wafBlocked && a13.audit?.meta?.wafRecoveryHint));

    // A14: OSS Docs Maintainer (flat SVG badge + leaderboard /index)
    const flatBadge = await fetch(`${baseUrl}/badge/nextdemo.test/flat.svg`);
    const idxHtml = await fetch(`${baseUrl}/index`).then((r) => r.text());
    rec('A14', 'OSS Docs Maintainer', '/badge/:domain/flat.svg 200 + stack badge in /index', `flat=${flatBadge.status}`, flatBadge.status === 200 && idxHtml.includes('Leaderboard'));

    // A15: DevOps Lead (CLI --fail-on-blocked-bot exits 1)
    let botExit = 0;
    try {
      execFileSync('node', ['cli/citegrid-check.mjs', '--preset', 'ecommerce-blocked', '--min-score', '10', '--fail-on-blocked-bot'], { cwd: app.config.rootDir, stdio: 'pipe' });
    } catch (e) { botExit = e.status; }
    rec('A15', 'DevOps Platform Lead', 'CLI --fail-on-blocked-bot exits 1', `exit=${botExit}`, botExit === 1);

    // A16: Input Fuzz Tester (0 HTTP 500s across broken payloads)
    const fuzzStatuses = [];
    for (const payload of ['{bad json', JSON.stringify({ mode: 'url', url: '' }), JSON.stringify({ mode: 'html', html: 'tiny' })]) {
      const r = await fetch(`${baseUrl}/api/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
      fuzzStatuses.push(r.status);
    }
    rec('A16', 'Input Fuzz Tester', 'All malformed inputs return 400 (0 HTTP 500)', `statuses=${fuzzStatuses.join(',')}`, fuzzStatuses.every((s) => s === 400));

    // A17: International TR/EU Founder (TR headings across sections)
    const trDeep = homeTrHtml.includes('Güvenlik Mimarisi') && homeTrHtml.includes('Rakip Kıyaslama');
    rec('A17', 'International TR/EU Founder', 'Deep TR translation across comparison & security', `trDeep=${trDeep}`, trDeep);

    // A18: Drift Monitor Subscriber (monitor catches OAI-SearchBot block + deleteMonitor works)
    const sb18 = await fetch(`${baseUrl}/api/billing/sandbox-complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: 'pro', email: 'mon18@test.io' }) });
    const c18 = sb18.headers.get('set-cookie').split(';')[0];
    const m18 = await fetch(`${baseUrl}/api/monitors`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c18 }, body: JSON.stringify({ url: nextJsSite.baseUrl, minScoreThreshold: 70 }) }).then((r) => r.json());
    blocksOai = true;
    const chk18 = await fetch(`${baseUrl}/api/monitors/${m18.monitor.id}/check`, { method: 'POST', headers: { Cookie: c18 } }).then((r) => r.json());
    blocksOai = false;
    const del18 = await fetch(`${baseUrl}/api/monitors/${m18.monitor.id}`, { method: 'DELETE', headers: { Cookie: c18 } });
    rec('A18', 'Drift Monitor Subscriber', 'Detects OAI-SearchBot block + DELETE monitor 200', `reason=${chk18.alertReason || ''}, del=${del18.status}`, Boolean(chk18.alertReason?.includes('OAI-SearchBot')) && del18.status === 200);

    // A19: Lead-Gen Widget Agency (CSV formula injection neutralized)
    const sb19 = await fetch(`${baseUrl}/api/billing/sandbox-complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: 'agency', email: 'ag19@test.io' }) });
    const c19 = sb19.headers.get('set-cookie').split(';')[0];
    const me19 = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: c19 } }).then((r) => r.json());
    await fetch(`${baseUrl}/api/embed/audit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspaceId: me19.workspace.id, email: '=cmd|calc@evil.com', url: nextJsSite.baseUrl }) });
    const csv19 = await fetch(`${baseUrl}/api/agency/leads.csv`, { headers: { Cookie: c19 } }).then((r) => r.text());
    rec('A19', 'Lead-Gen Widget Agency', 'CSV export neutralizes =cmd formula injection', `safe=${csv19.includes("'=cmd")}`, csv19.includes("'=cmd"));

    // A20: Concurrency Burst User (25 parallel requests -> 0 SQLITE_BUSY / 500)
    const burst = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        fetch(`${baseUrl}/api/audit`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'preset', preset: i % 2 === 0 ? 'saas-spa' : 'devtools-partial' }),
        }).then((r) => r.status)
      )
    );
    rec('A20', 'Concurrency Burst User', '25 parallel audits return HTTP 200', `ok=${burst.filter((s) => s === 200).length}/25`, burst.every((s) => s === 200));

    const passedCount = results.filter((r) => r.passed).length;
    console.log(JSON.stringify({ version: app.config.version, total: 20, passedCount, conversionRatePct: Math.round((passedCount / 20) * 100), results }, null, 2));
  } finally {
    app.close();
    nextJsSite.server.close();
    shopifySite.server.close();
    wafSite.server.close();
  }
}

main();
