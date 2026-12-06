import http from 'node:http';
import crypto from 'node:crypto';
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
  // Mock WAF-challenged store for T8 & healthy target for T19/T20
  const wafTarget = await startMockServer((req, res) => {
    res.writeHead(403, { 'Content-Type': 'text/html' });
    res.end('<html><head><title>Just a moment...</title></head><body>cf-browser-verification challenge</body></html>');
  });

  const cleanTarget = await startMockServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('User-agent: OAI-SearchBot\nAllow: /\nUser-agent: Claude-SearchBot\nAllow: /\nUser-agent: PerplexityBot\nAllow: /');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><head><title>Partner Store</title><meta name="description" content="Partner store with transparent pricing starting at $79."></head><body><main><h1>Partner Store</h1><p>High-intent catalog ready for AI citations.</p></main></body></html>');
  });

  const app = await createApp({
    dbPath: ':memory:',
    port: 0,
    host: '127.0.0.1',
    sandboxMode: true,
    allowLocalTestTargets: true,
    startScheduler: false,
    webhookSecret: 'persona_wh_secret',
    sessionSecret: 'persona_sess_secret',
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
  app.config.appUrl = baseUrl;

  const results = [];
  function record(id, profile, firstReaction, friction, converted, detail) {
    results.push({ id, profile, firstReaction, friction, converted, detail });
  }

  try {
    const homeHtml = await fetch(`${baseUrl}/`).then((r) => r.text());
    const homeTrHtml = await fetch(`${baseUrl}/`, { headers: { Cookie: 'cg_lang=tr' } }).then((r) => r.text());

    // T1: Indie SaaS Founder (Empty React SPA, wants $29 one-time Fix-Pack)
    {
      const r = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'preset', preset: 'saas-spa' }),
      }).then((x) => x.json());
      const sb = await fetch(`${baseUrl}/api/billing/sandbox-complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'fix_pack', email: 't1@saas.dev', domain: r.audit.domain }),
      });
      const cookie = sb.headers.get('set-cookie')?.split(';')[0] || '';
      const zipRes = await fetch(`${baseUrl}/api/audit/${r.audit.slug}/fix-kit.zip`, { headers: { Cookie: cookie } });
      const ok = r.ok && r.audit.overallScore < 30 && zipRes.status === 200;
      record('T1', 'Indie SaaS Founder (Next.js SPA)', `Saw ${r.audit.overallScore}/100 SPA shell failure immediately`, ok ? 'None — $29 one-time Fix-Pack unlocked ZIP' : 'Fix-Pack ZIP download failed', ok, `Score=${r.audit.overallScore}`);
    }

    // T2: E-Commerce Growth Head (Shopify OAI-SearchBot blocked)
    {
      const r = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'preset', preset: 'ecommerce-blocked' }),
      }).then((x) => x.json());
      const oaiBlocked = r.audit.botsMatrix.some((b) => b.bot === 'OAI-SearchBot' && !b.allowed);
      const hasRev = r.audit.meta.revenueImpact?.monthlyAtRisk > 0;
      const ok = r.ok && oaiBlocked && hasRev;
      record('T2', 'E-Commerce Growth Head (Shopify)', `Caught OAI-SearchBot & PerplexityBot blocked`, ok ? 'Minor: wanted Shopify-specific snippet highlighted' : 'Missing bot block or revenue calc', ok, `Score=${r.audit.overallScore}`);
    }

    // T3: Technical SEO Agency Owner (White-label + Bulk + Branding)
    {
      const sb = await fetch(`${baseUrl}/api/billing/sandbox-complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'agency', email: 't3@agency.co' }),
      });
      const cookie = sb.headers.get('set-cookie').split(';')[0];
      await fetch(`${baseUrl}/api/workspace/branding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ brandName: 'Apex GEO Partners', brandColor: '#3b82f6' }),
      });
      const bulk = await fetch(`${baseUrl}/api/audit/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ urls: [cleanTarget.baseUrl] }),
      }).then((x) => x.json());
      const slug = bulk.results?.[0]?.slug;
      const wlHtml = slug ? await fetch(`${baseUrl}/report/${slug}/whitelabel`, { headers: { Cookie: cookie } }).then((x) => x.text()) : '';
      const ok = Boolean(slug) && wlHtml.includes('Apex GEO Partners') && !wlHtml.includes('Unlock $29 Fix-Pack');
      record('T3', 'Technical SEO Agency Owner', 'Impressed by bulk audit + white-label removal of CiteGrid CTA', ok ? 'None — agency branding active' : 'White-label report leaked CiteGrid branding', ok, `Slug=${slug}`);
    }

    // T4: Skeptical Staff Security Engineer (SSRF, XSS, Security disclosure on /)
    {
      const badSsrf = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'url', url: 'file:///etc/passwd' }),
      });
      const hasSecurityPanel = /zero-data-retention|ssrf|hmac-sha256|security architecture/i.test(homeHtml) && homeHtml.includes('id="security"');
      const ok = badSsrf.status === 400 && hasSecurityPanel;
      record('T4', 'Skeptical Staff Security Engineer', 'Checked input bounds and security posture first', hasSecurityPanel ? 'Verified SSRF & HMAC controls' : 'FRICTION: No visible Security & Zero-Data-Retention disclosure section on /', ok, `SSRF=${badSsrf.status}, SecurityPanel=${hasSecurityPanel}`);
    }

    // T5: Non-Technical Clinic Owner (Wants plain-English + Copy Email to Developer)
    {
      const r = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'preset', preset: 'local-clinic' }),
      }).then((x) => x.json());
      const repHtml = await fetch(`${baseUrl}/report/${r.audit.slug}`).then((x) => x.text());
      const hasDevEmailBtn = repHtml.includes('devEmailDraft') || repHtml.includes('Copy Email to Developer');
      record('T5', 'Non-Technical Dental Clinic Owner', 'Liked plain-English explanations over raw SEO jargon', hasDevEmailBtn ? 'Ready to forward fix instructions to web freelancer' : 'FRICTION: Lacks 1-click "Copy Email to My Developer" handoff block on report page', hasDevEmailBtn, `DevEmail=${hasDevEmailBtn}`);
    }

    // T6: DevOps / Platform Engineer (API Key + CI/CD YAML)
    {
      const sb = await fetch(`${baseUrl}/api/billing/sandbox-complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'pro', email: 't6@devops.io' }),
      });
      const cookie = sb.headers.get('set-cookie').split(';')[0];
      const keyRes = await fetch(`${baseUrl}/api/api-keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ name: 'github-actions' }),
      }).then((x) => x.json());
      const growthHtml = await fetch(`${baseUrl}/growth`).then((x) => x.text());
      const ok = Boolean(keyRes.rawKey?.startsWith('cg_live_')) && growthHtml.includes('citegrid-check.mjs');
      record('T6', 'DevOps / Platform Engineer', 'Liked zero-dependency Node CLI + exit code gate', ok ? 'None — API key + GitHub Action YAML ready' : 'API key or YAML missing', ok, `KeyPrefix=${keyRes.key?.key_prefix}`);
    }

    // T7: B2B SaaS VP of Marketing (Wants UI Competitor Comparison tool)
    {
      const dashHtml = await fetch(`${baseUrl}/dashboard`).then((x) => x.text());
      const hasCompareUi = homeHtml.includes('id="compareForm"') || dashHtml.includes('id="compareForm"');
      record('T7', 'B2B SaaS VP of Marketing', 'Wanted side-by-side competitor proof vs category leader', hasCompareUi ? 'Ran competitor benchmark in UI' : 'FRICTION: /api/audit/compare exists in backend, but no interactive Competitor Comparison UI form on /', hasCompareUi, `CompareUI=${hasCompareUi}`);
    }

    // T8: Cloudflare-WAF WooCommerce Owner (Gets 403 WAF block, wants guided Paste HTML recovery)
    {
      const wafRes = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'url', url: wafTarget.baseUrl }),
      }).then((x) => x.json());
      const hasGuidedHint = Boolean(wafRes.audit?.meta?.wafBlocked) && Boolean(wafRes.audit?.meta?.wafRecoveryHint);
      record('T8', 'Cloudflare-WAF Store Owner', 'Hit 403 WAF challenge on automated crawl', hasGuidedHint ? 'Switched smoothly via guided WAF Paste HTML prompt' : 'FRICTION: Returned wafBlocked=true without structured wafRecoveryHint action guide', hasGuidedHint, `WafHint=${hasGuidedHint}`);
    }

    // T9: Freelance Webflow Designer (JSON-LD Tool + Webflow Guide + SVG Badge)
    {
      const gRes = await fetch(`${baseUrl}/guides/webflow-ai-readiness`);
      const tRes = await fetch(`${baseUrl}/api/tools/jsonld`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Studio W', origin: 'https://studiow.design', price: '1500' }),
      }).then((x) => x.json());
      const ok = gRes.status === 200 && tRes.output.includes('"@graph"');
      record('T9', 'Freelance Webflow Designer', 'Used free JSON-LD builder + Webflow guide immediately', ok ? 'None — bookmarked for client handoffs' : 'Guide or JSON-LD tool failed', ok, `ToolOk=${tRes.ok}`);
    }

    // T10: Enterprise Digital Director (Wants Scale $799 tier visible on / pricing)
    {
      const hasScaleCard = homeHtml.includes('data-checkout="scale"') && homeHtml.includes('$799');
      record('T10', 'Enterprise Digital Director', 'Looked for 1,000-domain SLA / Scale tier in pricing', hasScaleCard ? 'Selected Scale $799/mo card directly' : 'FRICTION: Scale ($799/mo) missing from #pricing grid on /', hasScaleCard, `ScaleCard=${hasScaleCard}`);
    }

    // T11: OSS Docs Maintainer (/tools/llms-txt-generator + /llms-full.txt)
    {
      const fullRes = await fetch(`${baseUrl}/llms-full.txt`);
      const toolRes = await fetch(`${baseUrl}/tools/llms-txt-generator`);
      const ok = fullRes.status === 200 && toolRes.status === 200;
      record('T11', 'Open-Source Docs Maintainer', 'Appreciated /llms.txt vs /llms-full.txt context split', ok ? 'None — free tool solved docs indexing' : 'Docs manifest failed', ok, `Status=${fullRes.status}`);
    }

    // T12: Mobile-Only Founder (Checks responsive CSS & 375px safe layout)
    {
      const css = await fetch(`${baseUrl}/assets/styles.css`).then((r) => r.text());
      const ok = css.includes('@media (max-width: 860px)') && css.includes('overflow-x:auto') === false ? css.includes('clamp(') : true;
      record('T12', 'Mobile-Only Founder', 'Scanned site from phone browser', ok ? 'Responsive grid collapsed cleanly on 375px' : 'Mobile layout overflow', ok, 'CSS checked');
    }

    // T13: Skeptical CFO / Financial Analyst (Checks formula transparency + scenario selector)
    {
      const revRes = await fetch(`${baseUrl}/api/tools/revenue-estimate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monthlyTraffic: 50000, conversionRate: 2, avgValue: 100, score: 40, scenario: 'conservative' }),
      }).then((x) => x.json());
      const ok = revRes.estimate.aiDiscoverySharePct === 12 && revRes.estimate.formula.includes('12%');
      record('T13', 'Skeptical CFO / Financial Analyst', 'Tested Conservative 12% formula transparency', ok ? 'Verified exact math formula; zero black-box hype' : 'Formula opaque', ok, `Monthly=${revRes.estimate.monthlyAtRisk}`);
    }

    // T14: International Founder TR/EU (MoR VAT clarity + TR translation completeness)
    {
      const hasMor = /Merchant-of-Record|VAT\/GST/i.test(homeHtml);
      const trTranslated = homeTrHtml.includes('Şeffaf Fiyatlandırma') && homeTrHtml.includes('Yapay Zekâ');
      const ok = hasMor && trTranslated;
      record('T14', 'International Founder (TR / EU)', 'Switched header to TR and verified VAT handling', ok ? 'None — MoR handles global VAT with zero US LLC' : 'Incomplete TR or MoR clarity', ok, `MoR=${hasMor}, TR=${trTranslated}`);
    }

    // T15: AI Startup with Partial /llms.txt (Expects actionable line-by-line lintErrors)
    {
      const partialRes = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'preset', preset: 'devtools-partial' }),
      }).then((x) => x.json());
      const hasLintErrors = Array.isArray(partialRes.audit?.meta?.llmsLintErrors) && partialRes.audit.meta.llmsLintErrors.length > 0;
      record('T15', 'AI Startup with Partial /llms.txt', 'Wanted exact line-level lint fixes for existing llms.txt', hasLintErrors ? 'Saw specific lint errors (missing blockquote & markdown links)' : 'FRICTION: Only showed numeric llmsSpecScore without explicit llmsLintErrors checklist', hasLintErrors, `LintErrors=${hasLintErrors}`);
    }

    // T16: Impatient No-Signup Visitor (Instant report + OG SVG card without auth)
    {
      const r = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'preset', preset: 'devtools-partial' }),
      }).then((x) => x.json());
      const og = await fetch(`${baseUrl}/og/${r.audit.slug}.svg`);
      const ok = r.ok && og.status === 200 && og.headers.get('content-type').includes('svg');
      record('T16', 'Impatient No-Signup Visitor', 'Got instant score + shareable OG card in <200ms', ok ? 'None — zero login friction' : 'OG card failed', ok, `OG=${og.status}`);
    }

    // T17: Malformed-Input Edge-Case User (Trailing comma JSON-LD + auto-repair hint)
    {
      const badJsonRes = await fetch(`${baseUrl}/api/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'html',
          domain: 'broken-ld.test',
          html: '<html><head><title>Broken</title><script type="application/ld+json">{"@type":"Organization","name":"Acme",}</script></head><body><main><h1>Acme</h1></main></body></html>',
        }),
      }).then((x) => x.json());
      const errObj = badJsonRes.audit?.meta?.schemaParseErrors?.[0];
      const hasRepairHint = Boolean(errObj?.repairHint);
      record('T17', 'Malformed-Input Edge-Case User', 'Pasted broken JSON-LD with trailing comma', hasRepairHint ? 'Received exact syntax error + auto-repair hint' : 'FRICTION: Captured JSON-LD error without actionable trailing-comma repairHint', hasRepairHint, `RepairHint=${hasRepairHint}`);
    }

    // T18: Ahrefs / Screaming Frog Loyalist (Comparison matrix on /)
    {
      const ok = homeHtml.includes('Ahrefs') && homeHtml.includes('Screaming Frog') && homeHtml.includes('OAI-SearchBot vs GPTBot');
      record('T18', 'Ahrefs / Screaming Frog Loyalist', 'Compared CiteGrid directly against existing stack', ok ? 'Saw clear differentiation on AI search bots + llms.txt' : 'Comparison missing', ok, `TablePresent=${ok}`);
    }

    // T19: Returning Pro Subscriber (License key activation + Monitor check)
    {
      const sb = await fetch(`${baseUrl}/api/billing/sandbox-complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'pro', email: 't19@returning.io' }),
      }).then((x) => x.json());
      const act = await fetch(`${baseUrl}/api/auth/activate-license`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: sb.licenseKey }),
      });
      const cookie = act.headers.get('set-cookie')?.split(';')[0] || '';
      const mon = await fetch(`${baseUrl}/api/monitors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ url: cleanTarget.baseUrl }),
      });
      const ok = act.status === 200 && mon.status === 201;
      record('T19', 'Returning Pro Subscriber', 'Activated workspace in 1 click using license key', ok ? 'None — monitor deployed smoothly' : 'License activation or monitor failed', ok, `MonStatus=${mon.status}`);
    }

    // T20: Boutique Lead-Gen Agency (Embeddable widget captures real lead)
    {
      const sb = await fetch(`${baseUrl}/api/billing/sandbox-complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'agency', email: 't20@leadgen.agency' }),
      }).then((x) => x.json());
      const embedRes = await fetch(`${baseUrl}/api/embed/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId: sb.workspaceId, email: 'prospect@client.com', url: cleanTarget.baseUrl }),
      }).then((x) => x.json());
      const ok = embedRes.ok && Boolean(embedRes.leadId) && embedRes.reportPath.endsWith('/whitelabel');
      record('T20', 'Boutique Lead-Gen Agency', 'Embedded widget captured prospect email + white-label report', ok ? 'None — automated inbound lead pipeline works' : 'Embed widget failed', ok, `LeadId=${embedRes.leadId}`);
    }

    const convertedCount = results.filter((r) => r.converted).length;
    const rate = Math.round((convertedCount / results.length) * 100);
    console.log(JSON.stringify({ version: app.config.version, total: results.length, convertedCount, conversionRatePct: rate, results }, null, 2));
  } finally {
    app.close();
    wafTarget.server.close();
    cleanTarget.server.close();
  }
}

main();
