import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createApp } from '../src/server.js';

function startHttpMock(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Full end-to-end integration: Dogfood >=95, Quota, Webhook, ZIP, Monitors, CLI', async () => {
  let receivedWebhookAlerts = [];
  const webhookReceiver = await startHttpMock(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    receivedWebhookAlerts.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"received":true}');
  });

  let targetBlocksBot = false;
  const targetSite = await startHttpMock((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(targetBlocksBot ? 'User-agent: OAI-SearchBot\nDisallow: /' : 'User-agent: OAI-SearchBot\nAllow: /\nUser-agent: Claude-SearchBot\nAllow: /\nUser-agent: PerplexityBot\nAllow: /');
      return;
    }
    if (req.url === '/llms.txt') {
      res.writeHead(200, { 'Content-Type': 'text/markdown' });
      res.end('# MockTarget\n> Great SaaS.\n## Links\n- [Home](https://mock.test/): Home\n- [Docs](https://mock.test/docs): Docs\n- [Pricing](https://mock.test/pricing): Pricing\n## Legal\n- [Privacy](https://mock.test/privacy): Privacy');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><html><head><title>MockTarget Platform</title><meta name="description" content="MockTarget helps teams automate monitoring and reporting with $49 pricing."></head><body><main><h1>MockTarget</h1><p>${'Structured enterprise automation workflows and transparent pricing starting at $49/mo. '.repeat(25)}</p></main></body></html>`);
  });

  const app = await createApp({
    dbPath: ':memory:',
    port: 0,
    host: '127.0.0.1',
    sandboxMode: true,
    allowLocalTestTargets: true,
    startScheduler: false,
    webhookSecret: 'integ_secret_xyz',
    sessionSecret: 'sess_secret_xyz',
  });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const port = app.server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  app.config.appUrl = baseUrl;

  try {
    // 1. Health check
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.dbOk, true);
    assert.ok(health.auditsTotal >= 3); // seeded demos

    // 2. Dogfood self-audit: CiteGrid auditing its own live endpoints MUST score >= 95
    const selfAudit = await fetch(`${baseUrl}/api/audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'url', url: baseUrl }),
    }).then((r) => r.json());
    assert.equal(selfAudit.ok, true);
    assert.ok(selfAudit.audit.overallScore >= 95, `Expected CiteGrid self-score >=95, got ${selfAudit.audit.overallScore}`);

    // 3. XSS escaping verification
    const xssAudit = await fetch(`${baseUrl}/api/audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'html',
        domain: 'xss-test.example',
        html: '<html><head><title><script>alert(1)</script></title></head><body><h1>Hi</h1></body></html>',
      }),
    }).then((r) => r.json());
    const xssHtml = await fetch(`${baseUrl}/report/${xssAudit.audit.slug}`).then((r) => r.text());
    assert.equal(xssHtml.includes('<script>alert(1)</script>'), false);

    // 4. SSRF rejection when allowLocalTestTargets is disabled dynamically? Check malformed & file://
    const badUrlRes = await fetch(`${baseUrl}/api/audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'url', url: 'file:///etc/passwd' }),
    });
    assert.equal(badUrlRes.status, 400);

    // 5. Free tools + Guides + Sitemap + SVG Badges
    const llmsTool = await fetch(`${baseUrl}/api/tools/llms-txt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'TestCo', origin: 'https://testco.io' }),
    }).then((r) => r.json());
    assert.equal(llmsTool.ok, true);
    assert.ok(llmsTool.output.includes('# TestCo'));

    const sitemap = await fetch(`${baseUrl}/sitemap.xml`).then((r) => r.text());
    assert.ok(sitemap.includes('/guides/nextjs-ai-visibility'));

    const badgeRes = await fetch(`${baseUrl}/badge/novapulse-demo.io.svg`);
    assert.equal(badgeRes.headers.get('content-type').includes('image/svg+xml'), true);
    assert.ok((await badgeRes.text()).includes('<svg'));

    // 6. Register user + Free daily quota check (used 2 above for ip; let's test new registered user hits 5 limit on 6th)
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Tester', email: 'tester@example.com', password: 'password123' }),
    });
    assert.equal(regRes.status, 201);
    const cookie = regRes.headers.get('set-cookie').split(';')[0];

    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ mode: 'html', domain: `q${i}.test`, html: '<html><body><main><h1>Test</h1><p>Content here for quota test.</p></main></body></html>' }),
      });
      assert.equal(r.status, 200);
    }
    const overQuota = await fetch(`${baseUrl}/api/audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ mode: 'html', domain: 'q6.test', html: '<html><body><p>Over quota</p></body></html>' }),
    });
    assert.equal(overQuota.status, 429);

    // 7. Signed LemonSqueezy Webhook upgrades user to Agency + Idempotency
    const regData = await regRes.json();
    const whPayload = {
      meta: {
        event_name: 'order_created',
        webhook_id: 'wh_unique_999',
        custom_data: { email: 'tester@example.com', workspace_id: regData.workspace.id, plan: 'agency', billing_cycle: 'monthly' },
      },
      data: { id: 'ord_1', attributes: { user_email: 'tester@example.com' } },
    };
    const rawWh = Buffer.from(JSON.stringify(whPayload), 'utf8');
    const whSig = crypto.createHmac('sha256', 'integ_secret_xyz').update(rawWh).digest('hex');

    const whRes = await fetch(`${baseUrl}/api/webhooks/lemonsqueezy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-signature': whSig },
      body: rawWh,
    }).then((r) => r.json());
    assert.equal(whRes.ok, true);
    assert.equal(whRes.plan, 'agency');
    assert.ok(whRes.licenseKey.startsWith('CG-AGY-'));

    // Idempotent duplicate replay must be safely ignored
    const whReplay = await fetch(`${baseUrl}/api/webhooks/lemonsqueezy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-signature': whSig },
      body: rawWh,
    }).then((r) => r.json());
    assert.equal(whReplay.idempotentDuplicate, true);

    // 8. Unlocked ZIP download + Monitor creation + Drift Alert Webhook
    const zipRes = await fetch(`${baseUrl}/api/audit/${xssAudit.audit.slug}/fix-kit.zip`, {
      headers: { Cookie: cookie },
    });
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    const zipBytes = Buffer.from(await zipRes.arrayBuffer());
    assert.equal(zipBytes.readUInt32LE(0), 0x04034b50);

    const monCreate = await fetch(`${baseUrl}/api/monitors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        url: targetSite.baseUrl,
        webhookUrl: `${webhookReceiver.baseUrl}/hook`,
        minScoreThreshold: 70,
      }),
    }).then((r) => r.json());
    assert.equal(monCreate.ok, true);

    // Trigger target regression: block OAI-SearchBot
    targetBlocksBot = true;
    const monCheck = await fetch(`${baseUrl}/api/monitors/${monCreate.monitor.id}/check`, {
      method: 'POST',
      headers: { Cookie: cookie },
    }).then((r) => r.json());
    assert.equal(monCheck.ok, true);
    assert.equal(monCheck.alertSent, true);
    assert.equal(receivedWebhookAlerts.length, 1);
    assert.ok(receivedWebhookAlerts[0].reason.includes('OAI-SearchBot'));

    // 9. CLI Gate test (pass exit 0, fail exit 1)
    const cliOut = execFileSync('node', ['cli/citegrid-check.mjs', '--preset', 'devtools-partial', '--min-score', '40', '--json'], {
      cwd: app.config.rootDir,
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(cliOut).passed, true);

    let failedExit = false;
    try {
      execFileSync('node', ['cli/citegrid-check.mjs', '--preset', 'saas-spa', '--min-score', '95'], {
        cwd: app.config.rootDir,
        encoding: 'utf8',
      });
    } catch (err) {
      failedExit = err.status === 1;
    }
    assert.equal(failedExit, true);
  } finally {
    app.close();
    targetSite.server.close();
    webhookReceiver.server.close();
  }
});
